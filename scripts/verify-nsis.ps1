param([Parameter(Mandatory=$true)][string]$Installer,[string]$SevenZip='.engine-cache/release-tools/7z.exe')
$ErrorActionPreference='Stop'
$project=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$setup=[IO.Path]::GetFullPath($Installer)
if(-not $setup.StartsWith($project+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Installer must be inside the project.'}
$out=Join-Path $project ('.engine-cache/nsis inspection/'+[Guid]::NewGuid().ToString('N'))
& $SevenZip x $setup ('-o'+$out) -y -bso0 -bsp0
if($LASTEXITCODE -ne 0){throw 'Read-only NSIS extraction failed.'}
$app=Get-ChildItem -LiteralPath $out -Recurse -Filter clip-clip-go.exe | Select-Object -First 1
if(-not $app){throw 'Application payload is missing.'}
$base=$app.DirectoryName
$config=Get-Content (Join-Path $project 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json
$count=0
function Assert-PayloadFile([string]$Source,[string]$Relative){
 $target=Join-Path $base $Relative
 if(-not(Test-Path -LiteralPath $target)){throw ('Missing payload: '+$Relative)}
 $expectedHash=(Get-FileHash -LiteralPath $Source).Hash
 if($Relative -eq 'clip-clip-go.exe'){
  # Tauri patches UNK to NSS for NSIS, then restores the build-tree binary.
  # Accept only that exact marker change; hash all remaining bytes unchanged.
  $bytes=[IO.File]::ReadAllBytes($Source)
  $text=[Text.Encoding]::ASCII.GetString($bytes)
  $marker='TAURI_BUNDLE_TYPE_VAR_UNK'
  $offset=$text.IndexOf($marker,[StringComparison]::Ordinal)
  if($offset -ge 0){
   if($text.IndexOf($marker,$offset+1,[StringComparison]::Ordinal) -ge 0){throw 'Ambiguous Tauri bundle marker.'}
   [Array]::Copy([Text.Encoding]::ASCII.GetBytes('NSS'),0,$bytes,$offset+$marker.Length-3,3)
   $expectedHash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes))
  }
 }
 if($expectedHash -ne (Get-FileHash -LiteralPath $target).Hash){throw ('Payload hash mismatch: '+$Relative)}
 $script:count++
}
Assert-PayloadFile (Join-Path $project 'src-tauri/target/release/clip-clip-go.exe') 'clip-clip-go.exe'
foreach($binary in $config.bundle.externalBin){Assert-PayloadFile (Join-Path $project ('src-tauri/'+$binary+'-x86_64-pc-windows-msvc.exe')) ((Split-Path $binary -Leaf)+'.exe')}
Assert-PayloadFile (Join-Path $project 'src-tauri/target/release/clipclipgo-native-host.exe') 'clipclipgo-native-host.exe'
foreach($resource in $config.bundle.resources.PSObject.Properties){
 $source=[IO.Path]::GetFullPath((Join-Path $project ('src-tauri/'+$resource.Name)))
 if(Test-Path -LiteralPath $source -PathType Leaf){Assert-PayloadFile $source $resource.Value}
 else{foreach($file in Get-ChildItem -LiteralPath $source -File -Recurse){$relative=$file.FullName.Substring($source.TrimEnd('\','/').Length).TrimStart('\','/');Assert-PayloadFile $file.FullName (Join-Path $resource.Value $relative)}}
}
$embedded=Get-ChildItem $out -Recurse -Filter MicrosoftEdgeWebView2RuntimeInstaller.exe | Select-Object -First 1
if(-not $embedded){throw 'Offline WebView2 installer missing.'}
$embeddedHash=(Get-FileHash -LiteralPath $embedded.FullName).Hash
# Tauri keeps offline installers from multiple builds in GUID-named folders.
$original=Get-ChildItem -LiteralPath (Join-Path $project 'src-tauri/target/.tauri/x64') -Recurse -Filter 'MicrosoftEdgeWebView2RuntimeInstallerX64.exe' -File |
 Where-Object { (Get-FileHash -LiteralPath $_.FullName).Hash -eq $embeddedHash } | Select-Object -First 1
if(-not $original){throw 'Offline WebView2 payload does not match any cached x64 installer.'}
# Materialize the effective post-install layout without executing NSIS/hooks.
# The one Cargo host starts at root in the archive; the hook relocates it.
$layout=Join-Path $project ('.engine-cache/staged app with spaces/'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $layout -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $base 'clip-clip-go.exe') -Destination $layout
foreach($resource in $config.bundle.resources.PSObject.Properties){
 $relative=$resource.Value.TrimEnd('/','\')
 $from=Join-Path $base $relative
 $to=Join-Path $layout $relative
 New-Item -ItemType Directory -Path (Split-Path $to -Parent) -Force | Out-Null
 Copy-Item -LiteralPath $from -Destination $to -Recurse
}
Copy-Item -LiteralPath (Join-Path $base 'clipclipgo-native-host.exe') -Destination (Join-Path $layout 'runtime/clipclipgo-native-host.exe')
if(@(Get-ChildItem -LiteralPath $layout -File -Filter '*.exe').Count -ne 1){throw 'Unexpected root executable in staged runnable bundle.'}
$result=@{filesVerified=$count;payload=$base;stagedLayout=$layout;webview=$embedded.FullName;installer=$setup;sha256=(Get-FileHash $setup).Hash}
$result | ConvertTo-Json | Set-Content (Join-Path $project '.engine-cache/nsis-verification.json')
$result | ConvertTo-Json
