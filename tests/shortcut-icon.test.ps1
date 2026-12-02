# Decode the actual packaged ICO frames without creating a shortcut or using UI.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$bytes=[IO.File]::ReadAllBytes((Join-Path $PSScriptRoot '../src-tauri/icons/desktop-shortcut.ico'))
$expected=@(16,24,32,48,64,128,256)
if([BitConverter]::ToUInt16($bytes,4) -ne $expected.Count){throw 'ICO frame count changed.'}
for($i=0;$i -lt $expected.Count;$i++){
 $entry=6+16*$i
 $length=[BitConverter]::ToUInt32($bytes,$entry+8)
 $offset=[BitConverter]::ToUInt32($bytes,$entry+12)
 $stream=[IO.MemoryStream]::new($bytes,$offset,$length)
 $image=[Drawing.Bitmap]::new($stream)
 try{
  if($image.Width -ne $expected[$i] -or $image.Height -ne $expected[$i]){throw 'ICO resolution changed.'}
  $color=$image.GetPixel([int]($image.Width/2),[int]($image.Height/8))
  if($color.A -ne 255 -or $color.R -ne 24 -or $color.G -ne 24 -or $color.B -ne 24){throw 'Shortcut background is not #181818.'}
 }finally{$image.Dispose();$stream.Dispose()}
}
Write-Output 'All seven ICO frames retain their resolution and #181818 background.'
