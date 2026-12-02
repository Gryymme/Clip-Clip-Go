$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
foreach ($script in @('scripts/verify-installer.ps1','scripts/installer-payload.ps1')) {
    $tokens = $null; $errors = $null
    [Management.Automation.Language.Parser]::ParseFile((Join-Path $root $script), [ref]$tokens, [ref]$errors) | Out-Null
    if ($errors.Count) { throw ('PowerShell syntax errors in ' + $script) }
}
. (Join-Path $root 'scripts/installer-payload.ps1')
# Cache real source hashes. Validate the payload map without an MSI or OS changes.
$sourceHashes = @{}
function FileHash([string]$file) {
    $full = [IO.Path]::GetFullPath($file)
    if (-not $sourceHashes.ContainsKey($full)) {
        $stream = [IO.File]::OpenRead($full); $hash = [Security.Cryptography.SHA256]::Create()
        try { $sourceHashes[$full] = [BitConverter]::ToString($hash.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
        finally { $hash.Dispose(); $stream.Dispose() }
    }
    return $sourceHashes[$full]
}
$config = Get-Content -LiteralPath (Join-Path $root 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json
$records = @{ 'INSTALL\clip-clip-go.exe' = @{ name='clip-clip-go.exe'; directory='INSTALL'; sha256='unused' } }
foreach ($binary in $config.bundle.externalBin) {
    $name = (Split-Path $binary -Leaf) + '.exe'
    $records['INSTALL\' + $name] = @{name=$name; directory='INSTALL'; sha256=(FileHash (Join-Path $root ('src-tauri/' + $binary + '-x86_64-pc-windows-msvc.exe')))}
}
$records['INSTALL\clipclipgo-native-host.exe'] = @{name='clipclipgo-native-host.exe'; directory='INSTALL'; sha256=(FileHash (Join-Path $root 'src-tauri/target/release/clipclipgo-native-host.exe'))}
foreach ($resource in $config.bundle.resources.PSObject.Properties) {
    $source = [IO.Path]::GetFullPath((Join-Path $root ('src-tauri/' + $resource.Name)))
    $destination = $resource.Value.TrimEnd('\','/').Replace('/', '\')
    if (Test-Path -LiteralPath $source -PathType Leaf) {
        $name = Split-Path $destination -Leaf
        $records['INSTALL\' + $destination] = @{name=$name; directory=('INSTALL\' + (Split-Path $destination -Parent)); sha256=(FileHash $source)}
        continue
    }
    foreach ($file in Get-ChildItem -LiteralPath $source -File -Recurse) {
        $relative = $file.FullName.Substring($source.TrimEnd('\','/').Length).TrimStart('\','/')
        $directory = 'INSTALL\' + $destination
        if (Split-Path $relative -Parent) { $directory += '\' + (Split-Path $relative -Parent) }
        $records['INSTALL\' + $destination + '\' + $relative] = @{name=$file.Name; directory=$directory; sha256=(FileHash $file.FullName)}
    }
}
if (@($records.Values | Where-Object { $_.name -eq 'NOTICE.md' }).Count -lt 2) { throw 'Expected repeated notice basenames in fixture.' }
Assert-InstallerPayload $records $root
foreach ($key in @('INSTALL\notices\ffmpeg\NOTICE.md','INSTALL\extension\worker.js','INSTALL\clipclipgo-native-host.exe','INSTALL\pdf\pdfium.dll')) {
    $original = $records[$key]
    if (-not $original) { throw ('Fixture missing ' + $key) }
    $records.Remove($key)
    $rejected = $false
    try { Assert-InstallerPayload $records $root } catch { $rejected = $true }
    if (-not $rejected) { throw ('Missing or misplaced payload accepted: ' + $key) }
    $records[$key] = $original
    $hash = $original.sha256; $original.sha256 = 'changed'
    $rejected = $false
    try { Assert-InstallerPayload $records $root } catch { $rejected = $true }
    if (-not $rejected) { throw ('Changed payload accepted: ' + $key) }
    $original.sha256 = $hash
}
Write-Output 'PASS: duplicate basenames accepted; missing/moved/changed notices, extension, host and PDF assets rejected. No MSI opened or generated.'
