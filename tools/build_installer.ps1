param(
    [Parameter(Mandatory)][string]$OutputDirectory,
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$bundle = (Resolve-Path -LiteralPath $OutputDirectory).Path
$cache = Join-Path $root '.tools'
$work = Join-Path $bundle 'build\setup'
New-Item -ItemType Directory -Path $cache, $work -Force | Out-Null
$package = Join-Path $cache 'wix314-binaries.zip'
if (!(Test-Path -LiteralPath $package)) {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip' -OutFile $package
}
if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne '6AC824E1642D6F7277D0ED7EA09411A508F6116BA6FAE0AA5F2C7DAA2FF43D31') {
    throw 'WiX 3.14.1 package hash mismatch.'
}
$wix = Join-Path $work 'wix'
Expand-Archive -LiteralPath $package -DestinationPath $wix -Force
Copy-Item -LiteralPath (Join-Path $wix 'LICENSE.TXT') -Destination (Join-Path $bundle 'WIX-LICENSE.txt') -Force
$object = Join-Path $work 'NetSpace.wixobj'
& (Join-Path $wix 'candle.exe') -nologo -arch x64 "-dVersion=$Version" "-dBundle=$bundle" "-dIconFile=$root\assets\netspace.ico" -out $object (Join-Path $PSScriptRoot 'desktop\NetSpace.wxs')
if ($LASTEXITCODE) { throw 'Cannot compile the Windows installer.' }
# ICE91 warns that files in a user profile do not reach other users, which is intentional.
& (Join-Path $wix 'light.exe') -nologo -sice:ICE91 -ext (Join-Path $wix 'WixUIExtension.dll') '-cultures:zh-cn' -spdb -out (Join-Path $bundle 'NetSpace-Setup-x64.msi') $object
if ($LASTEXITCODE) { throw 'Cannot link the Windows installer.' }
