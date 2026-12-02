# Pure payload validation; dot-sourcing this file does not open or install an MSI.
function Assert-InstallerPayload($Records, [string]$ProjectRoot) {
    $apps = @($Records.Values | Where-Object { $_.name -eq 'clip-clip-go.exe' })
    if ($apps.Count -ne 1) { throw 'Expected exactly one application executable.' }
    $appDirectory = $apps[0].directory
    function Assert-File([string]$Relative, [string]$Source, [string]$ExpectedHash = '') {
        $key = $appDirectory + '\' + $Relative.Replace('/', '\')
        $item = $Records[$key]
        if (-not $ExpectedHash) { $ExpectedHash = FileHash $Source }
        if (-not $item -or $item.sha256 -ne $ExpectedHash) {
            throw ('Packaged file missing, changed or incorrectly located: ' + $Relative)
        }
    }
    $config = [IO.File]::ReadAllText((Join-Path $ProjectRoot 'src-tauri/tauri.conf.json')) | ConvertFrom-Json
    $ffmpeg = Get-Content -LiteralPath (Join-Path $ProjectRoot 'scripts/ffmpeg-manifest.json') -Raw | ConvertFrom-Json
    $downloader = Get-Content -LiteralPath (Join-Path $ProjectRoot 'scripts/downloader-manifest.json') -Raw | ConvertFrom-Json
    $pins = @{ffmpeg=$ffmpeg.binaries.ffmpeg.sha256; ffprobe=$ffmpeg.binaries.ffprobe.sha256; 'yt-dlp'=$downloader.ytDlp.sha256; deno=$downloader.deno.sha256}
    foreach ($binary in $config.bundle.externalBin) {
        $source = Join-Path $ProjectRoot ('src-tauri/' + $binary + '-x86_64-pc-windows-msvc.exe')
        $name = Split-Path $binary -Leaf
        Assert-File ($name + '.exe') $source $pins[$name]
    }
    Assert-File 'clipclipgo-native-host.exe' (Join-Path $ProjectRoot 'src-tauri/target/release/clipclipgo-native-host.exe')
    foreach ($resource in $config.bundle.resources.PSObject.Properties) {
        $source = [IO.Path]::GetFullPath((Join-Path $ProjectRoot ('src-tauri/' + $resource.Name)))
        if (-not $source.StartsWith($ProjectRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Resource source must stay within the project.'
        }
        if (Test-Path -LiteralPath $source -PathType Leaf) {
            Assert-File $resource.Value $source
            continue
        }
        foreach ($file in Get-ChildItem -LiteralPath $source -File -Recurse) {
            $relative = $file.FullName.Substring($source.TrimEnd('\','/').Length).TrimStart('\','/')
            Assert-File ($resource.Value.TrimEnd('\','/') + '\' + $relative) $file.FullName
        }
    }
}
