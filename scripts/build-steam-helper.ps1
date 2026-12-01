param(
  [Parameter(Mandatory)][string]$SteamworksSdk,
  [Parameter(Mandatory)][string]$Destination
)
$ErrorActionPreference = 'Stop'
$sdk = (Resolve-Path -LiteralPath $SteamworksSdk).Path
$destination = (Resolve-Path -LiteralPath $Destination).Path
$includes = Join-Path $sdk 'public'
$library = Join-Path $sdk 'redistributable_bin/win64/steam_api64.lib'
$dll = Join-Path $sdk 'redistributable_bin/win64/steam_api64.dll'
if (-not (Test-Path -LiteralPath $dll)) { $dll = Join-Path $sdk 'redistributable_bin/steam_api64.dll' }
foreach ($file in @((Join-Path $includes 'steam/steam_api.h'), $library, $dll)) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Steamworks SDK file missing: $file" }
}

if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) {
  $vswhere = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft Visual Studio/Installer/vswhere.exe'
  $vsPath = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
  if (-not $vsPath) { throw 'Visual Studio C++ build tools are required' }
  $vcvars = Join-Path $vsPath 'VC/Auxiliary/Build/vcvars64.bat'
  $buildEnvironment = & $env:ComSpec /d /c ('call "' + $vcvars + '" >nul && set')
  if ($LASTEXITCODE -ne 0) { throw 'Could not initialize Visual Studio C++ build tools' }
  foreach ($line in $buildEnvironment) {
    $index = $line.IndexOf('=')
    if ($index -gt 0) { [Environment]::SetEnvironmentVariable($line.Substring(0,$index), $line.Substring($index+1), 'Process') }
  }
}
$source = Join-Path $PSScriptRoot '../desktop/steam-helper.cpp'
$executable = Join-Path $destination 'SigilwrightSteam.exe'
$object = Join-Path $destination 'steam-helper.obj'
& cl.exe /nologo /utf-8 /std:c++17 /O2 /MT /EHsc "/I$includes" "/Fo$object" "/Fe$executable" $source $library
if ($LASTEXITCODE -ne 0) { throw 'Steam helper build failed' }
Remove-Item -LiteralPath $object
Copy-Item -LiteralPath $dll -Destination (Join-Path $destination 'steam_api64.dll')