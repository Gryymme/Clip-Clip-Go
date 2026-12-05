use crate::pdf::sign::signature::{self, Original};
use crate::process::Result;
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    Foundation::LocalFree,
    Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    },
    Storage::FileSystem::{FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT},
};

const CAPACITY: u8 = 24;
const MAGIC_V1: &[u8; 6] = b"CCGS\x01\0";
const MAGIC: &[u8; 6] = b"CCGS\x02\0";
const MAX_RECORD: usize = 5 * 1024 * 1024;
const BROKEN: &str = "This saved signature could not be opened. Its protected file was kept.";
const READ: &str = "Could not access saved signatures. Check access to ClipClipGO's app data.";
const WRITE: &str = "Could not save the signature to the library. Your work is still open.";
const STALE: &str = "This saved signature has changed. Reload the library.";
const PROTECTION: &str = "Windows could not protect the signature for this user.";

pub struct Library(PathBuf);

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Key {
    slot: u8,
    token: String,
}

#[derive(Serialize)]
pub struct Card {
    key: Key,
    preview: String,
}

#[derive(Serialize)]
pub struct Listing {
    cards: Vec<Card>,
    skipped: u8,
}

impl Library {
    pub fn new(path: PathBuf) -> Self {
        Self(path)
    }

    fn locked(&self) -> Result<File> {
        fs::create_dir_all(&self.0).map_err(|_| READ)?;
        let meta = fs::symlink_metadata(&self.0).map_err(|_| READ)?;
        if !meta.is_dir() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return Err(READ.into());
        }
        let lock = OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(self.0.join("library.lock"))
            .map_err(|_| READ)?;
        let meta = lock.metadata().map_err(|_| READ)?;
        if !plain_file(&meta) {
            return Err(READ.into());
        }
        lock.lock().map_err(|_| READ)?;
        Ok(lock)
    }

    fn slot(&self, slot: u8) -> PathBuf {
        self.0.join(format!("signature-{slot:02}.dpapi"))
    }

    pub fn insert(&self, original: &Original, weight: i8) -> Result<()> {
        signature::validate_weight(weight)?;
        let _lock = self.locked()?;
        let slot = (1..=CAPACITY).find(|&slot| matches!(
            fs::symlink_metadata(self.slot(slot)), Err(err) if err.kind() == io::ErrorKind::NotFound
        )).ok_or("The saved-signature library has 24 slots. Delete a saved signature before creating another.")?;
        let mut random = [0_u8; 16];
        getrandom::fill(&mut random).map_err(|_| PROTECTION)?;
        let token: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
        let asset = original.info(0);
        let size = if asset.is_image {
            asset.width as usize * asset.height as usize * 4 + 64
        } else {
            256 * 1024
        };
        let mut payload = Secret(Vec::with_capacity(size));
        payload.0.extend_from_slice(MAGIC);
        payload.0.push(slot);
        payload.0.extend_from_slice(token.as_bytes());
        payload.0.push(weight as u8);
        original.write_record(&mut payload.0)?;
        let encrypted = protect(&payload.0, true)?;
        drop(payload);
        write_record(&self.0, &self.slot(slot), &encrypted.0)
    }

    pub fn list(&self) -> Result<Listing> {
        let _lock = self.locked()?;
        let mut cards = Vec::new();
        let mut skipped = 0;
        for slot in 1..=CAPACITY {
            match fs::symlink_metadata(self.slot(slot)) {
                Err(err) if err.kind() == io::ErrorKind::NotFound => continue,
                _ => {}
            }
            match self.read_slot(slot).and_then(|(key, original, weight)| {
                Ok(Card {
                    key,
                    preview: original.library_preview(weight)?,
                })
            }) {
                Ok(card) => cards.push(card),
                Err(_) => skipped += 1,
            }
        }
        Ok(Listing { cards, skipped })
    }

    pub fn load(&self, key: &Key) -> Result<(Original, i8)> {
        let _lock = self.locked()?;
        self.match_key(key)
    }

    pub fn remove(&self, key: &Key) -> Result<()> {
        let _lock = self.locked()?;
        drop(self.match_key(key)?);
        fs::remove_file(self.slot(key.slot))
            .map_err(|_| "Could not delete the saved signature.".into())
    }

    fn match_key(&self, key: &Key) -> Result<(Original, i8)> {
        if !(1..=CAPACITY).contains(&key.slot) || !valid_token(key.token.as_bytes()) {
            return Err(STALE.into());
        }
        let (current, original, weight) = self.read_slot(key.slot)?;
        if current.token != key.token {
            return Err(STALE.into());
        }
        Ok((original, weight))
    }

    fn read_slot(&self, slot: u8) -> Result<(Key, Original, i8)> {
        let file = OpenOptions::new()
            .read(true)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(self.slot(slot))
            .map_err(|_| BROKEN)?;
        let meta = file.metadata().map_err(|_| BROKEN)?;
        if !plain_file(&meta) || meta.len() > MAX_RECORD as u64 {
            return Err(BROKEN.into());
        }
        let mut encrypted = Vec::new();
        file.take(MAX_RECORD as u64 + 1)
            .read_to_end(&mut encrypted)
            .map_err(|_| BROKEN)?;
        let plain = protect(&encrypted, false).map_err(|_| BROKEN)?;
        let header = MAGIC.len() + 1;
        let token = plain
            .0
            .get(header..header + 32)
            .filter(|token| valid_token(token))
            .ok_or(BROKEN)?;
        let legacy = plain.0.starts_with(MAGIC_V1);
        if (!legacy && !plain.0.starts_with(MAGIC)) || plain.0[MAGIC.len()] != slot {
            return Err(BROKEN.into());
        }
        let key = Key {
            slot,
            token: std::str::from_utf8(token).map_err(|_| BROKEN)?.to_owned(),
        };
        let record = &plain.0[header + 32..];
        let (weight, record) = if legacy {
            (0, record)
        } else {
            let (&weight, data) = record.split_first().ok_or(BROKEN)?;
            (weight as i8, data)
        };
        signature::validate_weight(weight).map_err(|_| BROKEN)?;
        let original = Original::read_record(record).map_err(|_| BROKEN)?;
        Ok((key, original, weight))
    }
}

fn valid_token(token: &[u8]) -> bool {
    token.len() == 32
        && token
            .iter()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(b))
}

fn plain_file(meta: &fs::Metadata) -> bool {
    meta.is_file() && meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0
}

fn write_record(root: &Path, path: &Path, encrypted: &[u8]) -> Result<()> {
    // The only staging file ever created contains ciphertext.
    let mut temporary = tempfile::Builder::new()
        .prefix("protected-write-")
        .tempfile_in(root)
        .map_err(|_| WRITE)?;
    temporary
        .write_all(encrypted)
        .and_then(|_| temporary.as_file().sync_all())
        .map_err(|_| WRITE)?;
    temporary.persist_noclobber(path).map_err(|_| WRITE)?;
    Ok(())
}

struct Secret(Vec<u8>);
impl Drop for Secret {
    fn drop(&mut self) {
        signature::wipe(&mut self.0);
    }
}

struct ProtectedBuffer(CRYPT_INTEGER_BLOB);
impl Drop for ProtectedBuffer {
    fn drop(&mut self) {
        if !self.0.pbData.is_null() {
            // DPAPI allocated this buffer and transfers ownership to us.
            unsafe {
                if self.0.cbData as usize <= MAX_RECORD {
                    signature::wipe(std::slice::from_raw_parts_mut(
                        self.0.pbData,
                        self.0.cbData as usize,
                    ));
                }
                LocalFree(self.0.pbData.cast());
            }
        }
    }
}

fn protect(bytes: &[u8], encrypt: bool) -> Result<Secret> {
    if bytes.is_empty() || bytes.len() > MAX_RECORD {
        return Err(PROTECTION.into());
    }
    let input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr().cast_mut(),
    };
    let mut result = ProtectedBuffer(CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    });
    // Default DPAPI scope is the current user. No local-machine, UI or audit flags.
    let ok = unsafe {
        if encrypt {
            CryptProtectData(
                &input,
                null(),
                null(),
                null_mut(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut result.0,
            )
        } else {
            CryptUnprotectData(
                &input,
                null_mut(),
                null(),
                null_mut(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut result.0,
            )
        }
    };
    if ok == 0
        || result.0.pbData.is_null()
        || result.0.cbData == 0
        || result.0.cbData as usize > MAX_RECORD
    {
        return Err(PROTECTION.into());
    }
    Ok(Secret(
        unsafe { std::slice::from_raw_parts(result.0.pbData, result.0.cbData as usize) }.to_vec(),
    ))
}

#[cfg(test)]
mod tests;
