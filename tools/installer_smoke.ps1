param(
    [Parameter(Mandatory)][string]$OutputDirectory,
    [string]$Version = '2.1.1',
    [switch]$ExerciseInstall
)
# Inspect the MSI without registering anything. Real install/upgrade/remove runs only on a disposable runner.
$ErrorActionPreference = 'Stop'
$folder = (Resolve-Path -LiteralPath $OutputDirectory).Path
$msiFile = Join-Path $folder 'NetSpace-Setup-x64.msi'
if (!(Test-Path -LiteralPath $msiFile -PathType Leaf)) { throw 'Windows setup package is missing.' }
$installer = New-Object -ComObject WindowsInstaller.Installer
$database = $installer.OpenDatabase($msiFile, 0)
function Read-InstallerColumn([string]$Query) {
    $view = $database.OpenView($Query)
    [void]$view.Execute()
    try { while ($record = $view.Fetch()) { $record.StringData(1) } } finally { [void]$view.Close() }
}
if ((Read-InstallerColumn "SELECT ``Value`` FROM ``Property`` WHERE ``Property``='ProductVersion'") -ne $Version) { throw 'Wrong MSI version.' }
if (Read-InstallerColumn "SELECT ``Value`` FROM ``Property`` WHERE ``Property``='ALLUSERS'") { throw 'Expected per-user installation.' }
if (!(Read-InstallerColumn 'SELECT `Shortcut` FROM `Shortcut`')) { throw 'Start menu entry is missing.' }
if (!(Read-InstallerColumn 'SELECT `UpgradeCode` FROM `Upgrade`')) { throw 'Upgrade table is missing.' }
$files = @(Read-InstallerColumn 'SELECT `FileName` FROM `File`' | ForEach-Object { ($_ -split '\|')[-1] })
$expected = @('NetSpace.exe','NetSpace-Demo.html','THIRD_PARTY_NOTICES.md','THREE-LICENSE.txt','FUSE-LICENSE.txt','PYTHON-LICENSE.txt','WEBVIEW2-LICENSE.txt','WEBVIEW2-NOTICE.txt','WIX-LICENSE.txt')
if (Compare-Object $expected $files) { throw "Unexpected MSI files: $files" }
Write-Output "Verified $Version MSI metadata, per-user scope, upgrade rules, shortcut and $($files.Count) files."
[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($database)
if (!$ExerciseInstall) { return }
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:NETSPACE_RUNNER -ne 'github-hosted') { throw 'Install tests require a disposable GitHub-hosted runner.' }
$installDir = Join-Path $env:LOCALAPPDATA 'NetSpace Desktop'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'NetSpace.lnk'
$data = Join-Path $env:LOCALAPPDATA 'NetSpace'
foreach ($location in @($installDir, $shortcut, $data)) {
    if (Test-Path -LiteralPath $location) { throw "Test requires a fresh runner: $location" }
}
function Invoke-SetupTest([string]$Operation, [string]$Package, [string]$LogName, [int]$ExpectedCode = 0) {
    $log = Join-Path $folder "$LogName.log"
    $arguments = @($Operation, ('"' + $Package + '"'), '/qn', '/norestart', '/l*v', ('"' + $log + '"'))
    $p = Start-Process -FilePath msiexec.exe -ArgumentList $arguments -Wait -PassThru -WindowStyle Hidden
    if ($p.ExitCode -ne $ExpectedCode) {
        Get-Content -LiteralPath $log -Tail 45
        throw "$LogName failed with $($p.ExitCode)"
    }
}
$oldFolder = Join-Path $folder 'build\upgrade-test'
New-Item -ItemType Directory -Force -Path $oldFolder, $data | Out-Null
$sentinel = Join-Path $data 'keep.txt'
Set-Content -LiteralPath $sentinel -Value 'keep'
foreach ($file in $expected) { Copy-Item -LiteralPath (Join-Path $folder $file) -Destination $oldFolder }
[IO.File]::WriteAllText((Join-Path $oldFolder 'NetSpace.exe'), 'older installation fixture')
& (Join-Path $PSScriptRoot 'build_installer.ps1') -OutputDirectory $oldFolder -Version '1.99.0'
$oldMsi = Join-Path $oldFolder 'NetSpace-Setup-x64.msi'
Invoke-SetupTest '/i' $oldMsi 'install-baseline'
if (![IO.File]::Exists((Join-Path $installDir 'NetSpace.exe'))) { throw 'Baseline install failed.' }
Invoke-SetupTest '/i' $msiFile 'upgrade'
foreach ($file in $expected) {
    if ((Get-FileHash -LiteralPath (Join-Path $installDir $file)).Hash -ne (Get-FileHash -LiteralPath (Join-Path $folder $file)).Hash) { throw "Installer payload mismatch for $file" }
}
if (!(Test-Path -LiteralPath $shortcut)) { throw 'Start menu shortcut missing after upgrade.' }
Invoke-SetupTest '/i' $oldMsi 'downgrade-blocked' 1603
if ((Get-FileHash -LiteralPath (Join-Path $installDir 'NetSpace.exe')).Hash -ne (Get-FileHash -LiteralPath (Join-Path $folder 'NetSpace.exe')).Hash) { throw 'Downgrade changed the installed version.' }
Invoke-SetupTest '/x' $msiFile 'uninstall'
if ((Test-Path -LiteralPath $shortcut) -or (Test-Path -LiteralPath (Join-Path $installDir 'NetSpace.exe')) -or (Get-Content -LiteralPath $sentinel) -ne 'keep') { throw 'Uninstall or data preservation failed.' }
Write-Output 'Verified install, upgrade, blocked downgrade, uninstall and data preservation.'
