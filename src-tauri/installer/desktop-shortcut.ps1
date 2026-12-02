param([Parameter(Mandatory=$true)][string]$AppDirectory,[Parameter(Mandatory=$true)][string]$ShortcutName)
$ErrorActionPreference='Stop'
$shortcut=Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) ($ShortcutName+'.lnk')
$icon=Join-Path $AppDirectory 'icons/desktop-shortcut.ico'
if(-not(Test-Path -LiteralPath $shortcut) -or -not(Test-Path -LiteralPath $icon)){exit 0}
$shell=New-Object -ComObject WScript.Shell
$link=$shell.CreateShortcut($shortcut)
if([IO.Path]::GetFullPath($link.TargetPath) -ine [IO.Path]::GetFullPath((Join-Path $AppDirectory 'clip-clip-go.exe'))){exit 0}
$link.IconLocation=$icon+',0'
$link.Save()
