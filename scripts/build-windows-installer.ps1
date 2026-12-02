# Reproducible local Windows x64 setup build. Does not run/install the result.
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $project
$env:CARGO_HOME=Join-Path $project '.cargo-cache'
$env:CARGO_NET_OFFLINE='true'
$env:CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$project=."
$env:TEMP=Join-Path $project '.engine-cache/tmp'
$env:TMP=$env:TEMP
& npm run tauri -- build --config src-tauri/tauri.release.conf.json --bundles nsis --ci --no-sign
if($LASTEXITCODE -ne 0){throw 'Installer build failed.'}
