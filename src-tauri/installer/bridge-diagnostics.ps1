# Bounded read-only report. Never registers, repairs, deletes, or runs an old host.
param([Parameter(Mandatory=$true)][string]$AppDirectory)
$ErrorActionPreference='Stop'
function Display-Path([string]$Value){
 if(-not $Value){return $null}
 if(-not [IO.Path]::IsPathRooted($Value) -or $Value.Length -gt 32768){return '[invalid path omitted]'}
 if($Value.StartsWith($env:USERPROFILE,[StringComparison]::OrdinalIgnoreCase)){return '%USERPROFILE%'+$Value.Substring($env:USERPROFILE.Length)}
 return $Value
}
function Identity([string]$Value){
 $Value=$Value.Replace('/','\')
 if($Value.StartsWith('\\?\UNC\')){$Value='\\'+$Value.Substring(8)}
 elseif($Value.StartsWith('\\?\')){$Value=$Value.Substring(4)}
 return [IO.Path]::GetFullPath($Value).TrimEnd('\').ToLowerInvariant()
}
function No-Reparse([string]$Value){
 $cursor=[IO.Path]::GetFullPath($Value)
 while($cursor){
  if(Test-Path -LiteralPath $cursor){if((Get-Item -LiteralPath $cursor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){return $false}}
  $cursor=[IO.Path]::GetDirectoryName($cursor)
 }
 return $true
}
function Read-Record([string]$File){
 if(-not(No-Reparse $File)){throw 'Reparse point: record was not followed.'}
 $info=Get-Item -LiteralPath $File -Force
 if($info.PSIsContainer -or $info.Length -gt 131072){throw 'Record is not a bounded regular file.'}
 return [IO.File]::ReadAllText($info.FullName) | ConvertFrom-Json
}
$app=Join-Path ([IO.Path]::GetFullPath($AppDirectory)) 'clip-clip-go.exe'
$hostFile=Join-Path $AppDirectory 'runtime/clipclipgo-native-host.exe'
$base=Join-Path $env:LOCALAPPDATA 'ClipClipGO/BrowserBridge'
$key='HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.clipclipgo.companion'
$value=$null
if(Test-Path -LiteralPath $key){$value=(Get-ItemProperty -LiteralPath $key -Name '(default)' -ErrorAction Stop).'(default)'}
$report=[ordered]@{readOnly=$true;currentDesktop=(Display-Path $app);currentDesktopExists=(Test-Path -LiteralPath $app -PathType Leaf);currentBundledHost=(Display-Path $hostFile);currentHostExists=(Test-Path -LiteralPath $hostFile -PathType Leaf);registryTarget=(Display-Path $value);legacyDirectory=(Display-Path (Join-Path $base 'chrome'));permittedLocation=$false}
try{
 if($value){
  $manifest=[IO.Path]::GetFullPath($value.Replace('\\?\',''))
  $root=[IO.Path]::GetDirectoryName($manifest)
  $parent=[IO.Path]::GetDirectoryName($root)
  $legacy=(Identity $root) -eq (Identity (Join-Path $base 'chrome'))
  $scoped=(Identity $parent) -eq (Identity (Join-Path $base 'installations')) -and [IO.Path]::GetFileName($root) -match '^[a-fA-F0-9]{64}$'
  $dev=[IO.Path]::GetFileName($root) -eq 'chrome' -and [IO.Path]::GetFileName($parent) -eq '.browser-companion'
  $report.permittedLocation=$manifest -match '^[a-zA-Z]:[\\/]' -and ($legacy -or $scoped -or $dev) -and [IO.Path]::GetFileName($manifest) -eq 'com.clipclipgo.companion.json'
  if(-not $report.permittedLocation){throw 'registryTarget is outside expected bridge locations. Target files were not read.'}
  $c=Read-Record (Join-Path $root 'host-config.json')
  $m=Read-Record $manifest
  $report.ownerMatches=$c.owner -ceq 'com.clipclipgo.companion';$report.schemaVersionMatches=$c.version -eq 1
  $report.recordedDesktop=(Display-Path $c.desktopPath)
  $recordedLocal=(Identity $c.desktopPath) -match '^[a-z]:\\'
  $report.recordedDesktopExists=$null
  if($recordedLocal){$report.recordedDesktopExists=Test-Path -LiteralPath $c.desktopPath -PathType Leaf}
  $report.desktopPathMatches=(Identity $c.desktopPath) -eq (Identity $app)
  $report.manifestHost=(Display-Path $m.path)
  $report.manifestHostMatches=(Identity $m.path) -eq (Identity (Join-Path $root 'clipclipgo-native-host.exe'))
  $report.extensionIdValid=[string]$c.extensionId -cmatch '^[a-p]{32}$'
  $report.allowedOriginsExact=@($m.allowed_origins).Count -eq 1 -and $m.allowed_origins[0] -ceq ('chrome-extension://'+$c.extensionId+'/')
  $oldHost=Join-Path $root 'clipclipgo-native-host.exe'
  $report.oldHostExists=Test-Path -LiteralPath $oldHost -PathType Leaf
  if($report.oldHostExists -and (No-Reparse $oldHost) -and (Get-Item -LiteralPath $oldHost).Length -le 67108864){$report.hostDigestMatches=(Get-FileHash -LiteralPath $oldHost -Algorithm SHA256).Hash -ieq $c.hostSha256}
  $report.unexpectedEntryCount=@(Get-ChildItem -LiteralPath $root -Force | Select-Object -First 65 | Where-Object {$_.Name -notin @('host-config.json','com.clipclipgo.companion.json','clipclipgo-native-host.exe')}).Count
 }
}catch{$report.diagnostic='Read-only inspection stopped: missing, malformed, unsafe or external record. No changes made.';$report.errorType=$_.Exception.GetType().Name}
$report | ConvertTo-Json -Depth 4
