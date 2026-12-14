param(
    [string]$Python = 'python',
    [string]$OutputDirectory = (Join-Path $PSScriptRoot 'dist')
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$OutputDirectory = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'web/vendor/three.module.js'))) {
    & $Python tools/vendor_three.py
    if ($LASTEXITCODE -ne 0) { throw 'Cannot fetch pinned Three.js assets.' }
}
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'web/vendor/fuse.min.js'))) {
    throw 'Pinned Fuse.js asset is missing.'
}
& (Join-Path $PSScriptRoot 'tools/build_desktop.ps1')
& $Python -m PyInstaller --noconfirm --clean --distpath $OutputDirectory --workpath (Join-Path $OutputDirectory 'build') NetSpace.spec
if ($LASTEXITCODE -ne 0) { throw 'The Windows application build failed.' }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.md') -Destination (Join-Path $OutputDirectory 'README.md') -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'THIRD_PARTY_NOTICES.md') -Destination (Join-Path $OutputDirectory 'THIRD_PARTY_NOTICES.md') -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'web/vendor/THREE-LICENSE.txt') -Destination (Join-Path $OutputDirectory 'THREE-LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'web/vendor/FUSE-LICENSE.txt') -Destination (Join-Path $OutputDirectory 'FUSE-LICENSE.txt') -Force
$pythonFolder = & $Python -c "import sys; print(sys.base_prefix)"
$pythonLicense = Join-Path $pythonFolder 'LICENSE.txt'
Copy-Item -LiteralPath $pythonLicense -Destination (Join-Path $OutputDirectory 'PYTHON-LICENSE.txt') -Force
foreach ($file in @('WEBVIEW2-LICENSE.txt', 'WEBVIEW2-NOTICE.txt')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "build/desktop/$file") -Destination $OutputDirectory -Force
}
$site = Join-Path $OutputDirectory 'static-site'
& $Python tools/build_static_demo.py --output $site
if ($LASTEXITCODE) { throw 'Failed to build the offline preview.' }
Copy-Item -LiteralPath (Join-Path $site 'NetSpace-Demo.html') -Destination $OutputDirectory -Force
$version = & $Python -c "from app import VERSION; print(VERSION)"
if ($LASTEXITCODE) { throw 'Failed to read the application version.' }
& (Join-Path $PSScriptRoot 'tools/build_installer.ps1') -OutputDirectory $OutputDirectory -Version $version
& (Join-Path $PSScriptRoot 'tools/installer_smoke.ps1') -OutputDirectory $OutputDirectory -Version $version
$bundleFiles = @(
    (Join-Path $OutputDirectory 'PYTHON-LICENSE.txt'),
    (Join-Path $OutputDirectory 'NetSpace-Demo.html'),
    (Join-Path $OutputDirectory 'WEBVIEW2-LICENSE.txt'),
    (Join-Path $OutputDirectory 'WEBVIEW2-NOTICE.txt'),
    (Join-Path $OutputDirectory 'NetSpace.exe'),
    (Join-Path $OutputDirectory 'README.md'),
    (Join-Path $OutputDirectory 'THIRD_PARTY_NOTICES.md'),
    (Join-Path $OutputDirectory 'THREE-LICENSE.txt'),
    (Join-Path $OutputDirectory 'FUSE-LICENSE.txt')
)
Compress-Archive -LiteralPath $bundleFiles -DestinationPath (Join-Path $OutputDirectory 'NetSpace-Windows-x64.zip') -Force
# Include the illustrated manual so the relative image links also work offline.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$bundle = [IO.Compression.ZipFile]::Open((Join-Path $OutputDirectory 'NetSpace-Windows-x64.zip'), 'Update')
try {
    Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'docs') -File -Recurse | ForEach-Object {
        $relative = $_.FullName.Substring($PSScriptRoot.Length + 1).Replace('\', '/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($bundle, $_.FullName, $relative) | Out-Null
    }
} finally { $bundle.Dispose() }
& $Python tools/package_source.py --destination (Join-Path $OutputDirectory 'NetSpace-Source.zip')
if ($LASTEXITCODE -ne 0) { throw 'The source archive build failed.' }
$assets = @('NetSpace.exe', 'NetSpace-Setup-x64.msi', 'NetSpace-Windows-x64.zip', 'NetSpace-Source.zip', 'NetSpace-Demo.html')
$assets | ForEach-Object {
    $hash = (Get-FileHash -LiteralPath (Join-Path $OutputDirectory $_) -Algorithm SHA256).Hash
    '{0}  {1}' -f $hash.ToLowerInvariant(), $_
} | Set-Content -LiteralPath (Join-Path $OutputDirectory 'NetSpace-SHA256.txt') -Encoding ascii
Write-Output ('Created NetSpace {0} at {1}' -f $version, $OutputDirectory)
