# ClipClipGO project handoff

## REVice Editor launch contract

The Windows executable is `clip-clip-go.exe`. Launch it from its installed or built location with `--convert` followed by one absolute path. Supported inputs are JPEG, PNG, WebP, BMP, TIFF, HEIC and ICO still images, and MP4, MKV, WebM and MOV videos. The working directory can be anywhere. When the process API takes an argument list, pass the flag and path as two separate arguments. In a command-line string, quote the path to keep spaces in the same argument.

```powershell
.\src-tauri\target\release\clip-clip-go.exe --convert "C:\Videos\REVice テスト clip.mp4"
.\src-tauri\target\release\clip-clip-go.exe --convert "C:\Pictures\Photo café.png"
```

ClipClipGO opens on Converter, imports and inspects the selected file, and leaves the appropriate output settings and **Convert file** button ready for the user. This uses the same format recognition and inspection as normal file selection. The existing still-image decoder limits apply. An invalid, missing, or unreadable input shows feedback in Converter. With no arguments, the app opens on History.

The desktop app permits multiple instances. Launching with `--convert` while it is open creates another window with the requested input. The browser companion's named pipe allows one bridge listener per executable and has no role in this launch contract.

## Image and video handoff verification

The unbundled Windows x64 Release build succeeded and produced `src-tauri/target/release/clip-clip-go.exe` from the updated 2.2.1 source. The build reused the prepared project-local runtimes. TypeScript checking, 39 focused frontend tests and seven Rust media tests passed.

```powershell
$env:CARGO_HOME = Join-Path $PWD '.cargo-cache'
$env:CARGO_NET_OFFLINE = 'true'
$env:TEMP = Join-Path $PWD '.engine-cache/tmp'
$env:TMP = $env:TEMP
npm.cmd run tauri -- build --config src-tauri/tauri.release.conf.json --no-bundle --ci --no-sign
node --experimental-strip-types --test tests/selection.test.mjs tests/conversion.test.mjs tests/image-conversion.test.mjs tests/startup.test.mjs
cargo test --manifest-path .\src-tauri\Cargo.toml --locked --bin clip-clip-go media::
```

From the REVice project root, `dotnet build .\REViceEditor.csproj -c Release` and `dotnet build .\obj\ClipClipGOHandoffVerification\LaunchCheck.csproj -c Release -o .\obj\ClipClipGOHandoffVerification\bin` both passed with zero warnings or errors. The harness invoked the real REVice menu command and redirected executable lookup to an isolated ClipClipGO Release build. The test build used `.engine-cache/converter-launch/image-handoff-tauri.json` to keep app data local. The standard Release executable was restored after staging that test executable with the same companion resources. No installer was run.

`node .\.engine-cache\converter-launch\image-handoff-smoke.mjs` inspected the real child process command line and the running Converter view. The JPEG `Photo café 日本語.JPEG` showed its thumbnail, 320 × 240 dimensions and image output choices. The MP4 `Vidéo テスト clip.mp4` showed its thumbnail and video and audio output choices. The exact original path appeared in each file card, **Convert file** was enabled, and no conversion started. Both originals were byte-identical after the test. Direct launches with unsupported text, a missing image, a relative path and no `--convert` operand showed the matching Converter error with an empty input. A launch without arguments opened History. This was automated Windows verification. The manual acceptance checklist below was not run. The build, native, frontend and launch logs are under `.engine-cache/converter-launch/`.

## Earlier video-only Release verification

The Windows x64 Release build succeeded and produced `src-tauri/target/release/clip-clip-go.exe` (version `2.2.0`). Keep the executable and its companion resources together. This build used the project's prepared runtimes and produced a loose executable with `--no-bundle`.

```powershell
$env:CARGO_HOME = Join-Path $PWD '.cargo-cache'
$env:CARGO_NET_OFFLINE = 'true'
$env:TEMP = Join-Path $PWD '.engine-cache/tmp'
$env:TMP = $env:TEMP
npm run tauri -- build --config src-tauri/tauri.release.conf.json --no-bundle --ci --no-sign
```

The production build passed TypeScript checking. All 50 focused frontend checks passed for selection, formats, startup, and command capabilities. All seven focused Rust media tests passed, including launch argument validation, native input authorization, unreadable files, and drag-and-drop regression checks.

The automated launch check used the same Release code with a temporary Tauri configuration that redirected app data into the project. It read the live WebView state without desktop interaction. The standard Release executable was restored to `src-tauri/target/release/clip-clip-go.exe` after the checks. Its SHA-256 is `7FDA70C91B55B5095F0FC5E79F56B90FD43FF23AB33DBB9E2911C08B60661DC7`.

| Launch check | Result |
| --- | --- |
| `--convert` with `REVice テスト vidéos\Clip 日本語 café.mp4` | Converter was selected. The input card showed the exact filename and full path. Output settings and **Convert file** became enabled after inspection. There was no conversion job. |
| No arguments | History opened. |
| `--convert` while the first instance was on History | A separate process opened Converter with the video. The first instance stayed on History. |
| Missing file, missing argument, relative path, or video held with an exclusive Windows file lock | Converter displayed the matching error with an empty input. There was no conversion job. |

## Manual acceptance

1. With an updated ClipClipGO build registered for REVice, open a JPEG or PNG whose path contains spaces or Unicode. Choose **Convert File Using ClipClipGo** in REVice. Confirm the Converter tab shows the original photo, its preview, and the image output choices.
2. Repeat with an MP4. Confirm its original path and video output choices. Confirm both handoffs wait for **Convert file** before starting any conversion.
