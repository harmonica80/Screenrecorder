$ErrorActionPreference='Stop'
$dest=(New-Item -ItemType Directory -Force vendor/native/portrait).FullName
$tools=(New-Item -ItemType Directory -Force .portrait-build).FullName
function Get-PackageFolder([string]$id,[string]$version){
  $folder="$tools/$id"
  Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/$id/$version/$id.$version.nupkg" -OutFile "$folder.zip" -MaximumRetryCount 3
  Expand-Archive "$folder.zip" -DestinationPath $folder
  return $folder
}
$ort=Get-PackageFolder 'microsoft.ml.onnxruntime.directml' '1.22.0'
$dml=Get-PackageFolder 'microsoft.ai.directml' '1.15.4'
$libs="$ort/runtimes/win-x64/native"
Copy-Item "$libs/onnxruntime.dll" $dest
Copy-Item "$dml/bin/x64-win/DirectML.dll" $dest
foreach($pkg in @($ort,$dml)){
  $prefix=Split-Path $pkg -Leaf
  Get-ChildItem $pkg -File | Where-Object Name -Match 'license|notice|thirdparty' | ForEach-Object {Copy-Item $_.FullName "$dest/$prefix-$($_.Name)"}
}
$base='https://huggingface.co/larsrefs/prism-people-mask/resolve/main'
Invoke-WebRequest "$base/selfie_multiclass_256x256.onnx" -OutFile "$dest/portrait.onnx" -MaximumRetryCount 3
if((Get-FileHash "$dest/portrait.onnx").Hash -ne 'ecf83bbbc53d46aed6d259f5f859dce78f6f457774a57814aa6429a45b6bac74'){throw 'Unexpected model digest'}
Copy-Item assets/person-model/LICENSE.txt "$dest/Apache-2.0.txt"
'Google MediaPipe Selfie Multiclass (Apache 2.0), converted from TFLite to ONNX by larsrefs/prism-people-mask. https://huggingface.co/larsrefs/prism-people-mask' | Set-Content "$dest/NOTICE.txt"
$vs=& "C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
Import-Module "$vs\Common7\Tools\Microsoft.VisualStudio.DevShell.dll"
Enter-VsDevShell -VsInstallPath $vs -SkipAutomaticLocation -DevCmdArguments '-arch=x64 -host_arch=x64'
cl.exe /nologo /std:c++17 /EHsc /O2 /MT /DNOMINMAX "/I$ort/build/native/include" native-recorder/portrait/main.cpp "/Fe:$dest/portrait.exe" /link "$libs/onnxruntime.lib" dxgi.lib
if($LASTEXITCODE -ne 0){throw 'Native portrait build failed'}
