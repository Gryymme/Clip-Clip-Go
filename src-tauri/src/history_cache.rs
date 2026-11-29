//! Bounded app-owned PNG cache. References are record IDs, never frontend paths.
use base64::{prelude::BASE64_STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::{io::Write, path::Path, sync::Mutex};

type Result<T> = std::result::Result<T, String>;
pub(crate) static LOCK: Mutex<()> = Mutex::new(());
#[derive(Serialize, Deserialize)]
pub struct Image { #[serde(rename="dataUrl")] pub data_url:String, pub width:u32, pub height:u32 }
#[derive(Serialize, Deserialize)]
pub struct Row { pub key:String, pub image:Image, pub hash:u32, pub bytes:u64, pub at:u64 }
#[derive(Serialize, Deserialize)]
struct Meta { key:String, width:u32, height:u32, hash:u32, bytes:u64, at:u64 }
#[derive(Deserialize)]
#[serde(tag="action", rename_all="camelCase", deny_unknown_fields)]
pub enum Change { Get{key:String}, Put{row:Row}, List, Remove{key:String} }
fn valid(key:&str)->bool { !key.is_empty() && key.len()<=100 && key.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-') }
pub(crate) fn safe(root:&Path)->Result<()> {
    for p in root.ancestors() { if let Ok(m)=std::fs::symlink_metadata(p) { use std::os::windows::fs::MetadataExt; if m.file_attributes()&0x400!=0 {return Err("Reparse cache location".into());} } }
    Ok(())
}
fn read(root:&Path,key:&str)->Result<Option<Row>> {
    if !valid(key) {return Err("Invalid thumbnail ID".into());}
    let meta=root.join(format!("{key}.json"));let png=root.join(format!("{key}.png"));safe(&meta)?;safe(&png)?;
    if !meta.exists()||!png.exists(){return Ok(None);}
    if std::fs::metadata(&meta).map_err(|e|e.to_string())?.len()>2048 || std::fs::metadata(&png).map_err(|e|e.to_string())?.len()>262144 {return Ok(None);}
    let m:Meta=serde_json::from_slice(&std::fs::read(meta).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;
    let bytes=std::fs::read(png).map_err(|e|e.to_string())?;
    let image=decode(&bytes)?;if m.key!=key||image.width()!=m.width||image.height()!=m.height{return Ok(None);}
    Ok(Some(Row{key:key.into(),image:Image{data_url:format!("data:image/png;base64,{}",BASE64_STANDARD.encode(bytes)),width:m.width,height:m.height},hash:m.hash,bytes:m.bytes,at:m.at}))
}
pub(crate) fn decode(bytes:&[u8])->Result<image::DynamicImage> {
    if bytes.is_empty() || bytes.len()>384*1024 {return Err("Thumbnail byte budget exceeded".into());}
    let mut reader=image::ImageReader::with_format(std::io::Cursor::new(bytes),image::ImageFormat::Png);
    let mut limits=image::Limits::default();
    limits.max_image_width=Some(320);limits.max_image_height=Some(240);limits.max_alloc=Some(2*1024*1024);
    reader.limits(limits);
    reader.decode().map_err(|_|"Thumbnail could not be decoded within its limits".into())
}
fn atomic(root:&Path,path:&Path,bytes:&[u8])->Result<()> {
    safe(path)?;let mut file=tempfile::Builder::new().prefix("thumbnail-write-").tempfile_in(root).map_err(|e|e.to_string())?;
    file.write_all(bytes).and_then(|_|file.as_file().sync_all()).map_err(|e|e.to_string())?;
    file.persist(path).map_err(|e|e.to_string())?;Ok(())
}
pub(crate) fn change(root:&Path,op:Change)->Result<serde_json::Value> {
    safe(root)?;std::fs::create_dir_all(root).map_err(|e|e.to_string())?;
    match op {
        Change::Get{key}=>Ok(serde_json::to_value(read(root,&key).ok().flatten()).unwrap()),
        Change::List=>{
            let mut rows=vec![];
            for entry in std::fs::read_dir(root).map_err(|e|e.to_string())?.take(1024).flatten() {
                let p=entry.path();if p.extension().is_some_and(|e|e=="json") {if let Some(key)=p.file_stem().and_then(|s|s.to_str()){if let Ok(Some(r))=read(root,key){rows.push(serde_json::json!({"key":r.key,"bytes":r.bytes,"at":r.at}));}}}
            }Ok(rows.into())
        },
        Change::Remove{key}=>{if !valid(&key){return Err("Invalid thumbnail ID".into());}for ext in ["json","png"]{let p=root.join(format!("{key}.{ext}"));safe(&p)?;match std::fs::remove_file(p){Ok(())=>{},Err(e) if e.kind()==std::io::ErrorKind::NotFound=>{},Err(e)=>return Err(e.to_string())}}Ok(serde_json::Value::Null)},
        Change::Put{row}=>{
            if !valid(&row.key)||row.image.data_url.len()>524310{return Err("Invalid thumbnail".into());}
            let raw=row.image.data_url.strip_prefix("data:image/png;base64,").ok_or("PNG required")?;
            let bytes=BASE64_STANDARD.decode(raw).map_err(|e|e.to_string())?;if bytes.len()>262144{return Err("PNG cache budget exceeded".into());}let image=decode(&bytes)?;
            if image.width()!=row.image.width||image.height()!=row.image.height{return Err("Invalid dimensions".into());}
            // Enforce bounds natively as well as in the serialized frontend cache.
            let rows=change(root,Change::List)?;let mut rows=rows.as_array().unwrap().clone();rows.retain(|r|r["key"]!=row.key);rows.sort_by_key(|r|r["at"].as_u64().unwrap_or(0));
            let mut total=rows.iter().map(|r|r["bytes"].as_u64().unwrap_or(0)).sum::<u64>()+row.image.data_url.len() as u64*2;
            while rows.len()>=500||total>350*1024*1024 {if rows.is_empty(){return Err("Cache full".into());}let old=rows.remove(0);total=total.saturating_sub(old["bytes"].as_u64().unwrap_or(0));change(root,Change::Remove{key:old["key"].as_str().unwrap().into()})?;}
            let meta=Meta{key:row.key.clone(),width:image.width(),height:image.height(),hash:row.hash,bytes:row.image.data_url.len() as u64*2,at:row.at};
            atomic(root,&root.join(format!("{}.png",row.key)),&bytes)?;
            atomic(root,&root.join(format!("{}.json",row.key)),&serde_json::to_vec(&meta).map_err(|e|e.to_string())?)?;Ok(serde_json::Value::Null)
        }
    }
}
#[tauri::command]
pub async fn history_thumbnail_cache(app:tauri::AppHandle,change:Change)->Result<serde_json::Value>{
    tauri::async_runtime::spawn_blocking(move||crate::history::preview_cache_request(&app,change)).await.map_err(|e|e.to_string())?
}
