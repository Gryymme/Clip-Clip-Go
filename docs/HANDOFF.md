# ClipClipGO project handoff

## REVice Editor launch contract

The Windows executable is `clip-clip-go.exe`. Launch it from its installed or built location with `--convert` followed by one absolute path to an MP4, MKV, WebM, or MOV video. The working directory can be anywhere. When the process API takes an argument list, pass the flag and path as two separate arguments. When passing a command-line string, quote the path so spaces stay in the same argument.

```powershell
.\src-tauri\target\release\clip-clip-go.exe --convert "C:\Videos\REVice テスト clip.mp4"
```

ClipClipGO opens on Converter, imports and inspects the selected video, and leaves output settings and the **Convert file** button ready for the user. An invalid, missing, or unreadable input shows feedback in Converter. With no arguments, the app opens on History.

The desktop app permits multiple instances. Launching with `--convert` while it is open creates another window with the requested input. The browser companion's named pipe allows one bridge listener per executable and has no role in this launch contract.

## Release build and verification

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

1. Close ClipClipGO and launch it from REVice Editor with a real video whose path contains spaces and Unicode. Confirm Converter shows the filename and lets you choose an output format. Check that conversion starts only when you choose **Convert file** and confirm a destination.
2. Leave one ClipClipGO window open and launch another video from REVice Editor. Confirm it appears in Converter in the new window.
3. Launch with a missing video path and confirm Converter shows an error and an empty input card. Launch without arguments and confirm History opens.
