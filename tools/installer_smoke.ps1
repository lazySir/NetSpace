param(
    [Parameter(Mandatory)][string]$OutputDirectory,
    [string]$Version = '2.2.0',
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
foreach ($id in 'StartMenu','DesktopLink') {
    $target = Read-InstallerColumn "SELECT ``Target`` FROM ``Shortcut`` WHERE ``Shortcut``='$id'"
    if ($target -notin '[#NetSpaceExe]','[INSTALLFOLDER]NetSpace.exe') { throw "Missing or invalid shortcut $id." }
}
foreach ($type in 'PathEdit','CheckBox') {
    if (!(Read-InstallerColumn "SELECT ``Control`` FROM ``Control`` WHERE ``Dialog_``='SetupOptions' AND ``Type``='$type'")) { throw "Setup options missing $type." }
}
if (!(Read-InstallerColumn "SELECT ``Argument`` FROM ``ControlEvent`` WHERE ``Dialog_``='SetupOptions' AND ``Argument``='BrowseDlg'")) { throw 'Folder browser missing.' }
foreach ($page in 'SetupReview','SetupComplete') {
    if ((Read-InstallerColumn "SELECT ``Text`` FROM ``Control`` WHERE ``Dialog_``='$page' AND ``Control``='Location'") -notlike '*`[INSTALLFOLDER`]*') { throw "Missing resolved path in $page." }
}
if ((Read-InstallerColumn "SELECT ``Condition`` FROM ``Component`` WHERE ``Component``='DesktopShortcut'") -ne 'DESKTOPSHORTCUT = "1"') { throw 'Desktop shortcut must be optional.' }
if (!(Read-InstallerColumn 'SELECT `UpgradeCode` FROM `Upgrade`')) { throw 'Upgrade table is missing.' }
$files = @(Read-InstallerColumn 'SELECT `FileName` FROM `File`' | ForEach-Object { ($_ -split '\|')[-1] })
$expected = @('NetSpace.exe','NetSpace-Demo.html','THIRD_PARTY_NOTICES.md','THREE-LICENSE.txt','FUSE-LICENSE.txt','PYTHON-LICENSE.txt','WEBVIEW2-LICENSE.txt','WEBVIEW2-NOTICE.txt','WIX-LICENSE.txt')
if (Compare-Object $expected $files) { throw "Unexpected MSI files: $files" }
Write-Output "Verified $Version MSI metadata, per-user scope, upgrade rules, install path, optional desktop shortcut and $($files.Count) files."
[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($database)
if (!$ExerciseInstall) { return }
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:NETSPACE_RUNNER -ne 'github-hosted') { throw 'Install tests require a disposable GitHub-hosted runner.' }
$installDir = Join-Path $env:LOCALAPPDATA 'NetSpace Desktop'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'NetSpace.lnk'
$desktopLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'NetSpace.lnk'
$customDir = Join-Path $env:LOCALAPPDATA '测试 应用\NetSpace Desktop'
$setupKey = 'HKCU:\Software\lazySir\NetSpace\Setup'
$data = Join-Path $env:LOCALAPPDATA 'NetSpace'
foreach ($location in @($installDir, $customDir, $shortcut, $desktopLink, $data, $setupKey)) {
    if (Test-Path -LiteralPath $location) { throw "Test requires a fresh runner: $location" }
}
function Invoke-SetupTest([string]$Operation, [string]$Package, [string]$LogName, [int]$ExpectedCode = 0, [string[]]$Options = @()) {
    $log = Join-Path $folder "$LogName.log"
    $arguments = @($Operation, ('"' + $Package + '"'), '/qn', '/norestart', '/l*v', ('"' + $log + '"'))
    $arguments += $Options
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
# Read the shortcut using Explorer, keeping Unicode on non-Chinese Windows.
$shell = New-Object -ComObject Shell.Application
function Assert-ProgramInstallation([string]$Directory, [bool]$Desktop, [string]$Source) {
    $program = Join-Path $Directory 'NetSpace.exe'
    foreach ($file in $expected) {
        if ((Get-FileHash -LiteralPath (Join-Path $Directory $file)).Hash -ne (Get-FileHash -LiteralPath (Join-Path $Source $file)).Hash) { throw "Installer payload mismatch for $file" }
    }
    $settings = Get-ItemProperty -LiteralPath $setupKey
    if ($settings.InstallFolder.TrimEnd('\') -ne $Directory -or ($settings.DesktopShortcut -eq '1') -ne $Desktop) { throw 'Saved install settings do not match the selection.' }
    if ((Test-Path -LiteralPath $desktopLink) -ne $Desktop) { throw "Desktop shortcut selection ignored in $Directory" }
    foreach ($link in @($shortcut, $desktopLink)) {
        if ($link -eq $desktopLink -and !$Desktop) { continue }
        if (!(Test-Path -LiteralPath $link)) { throw "Missing $link" }
        $item = $shell.Namespace([IO.Path]::GetDirectoryName($link)).ParseName([IO.Path]::GetFileName($link)).GetLink
        if ($item.Path -ne $program -or $item.WorkingDirectory.TrimEnd('\') -ne $Directory) { throw "Wrong shortcut target for $link, found $($item.Path)" }
    }
}
function Assert-ProgramRemoved {
    foreach ($location in @($shortcut, $desktopLink, $installDir, $customDir)) {
        if (Test-Path -LiteralPath $location) { throw "Installation left behind $location" }
    }
    if (Get-ItemProperty -LiteralPath $setupKey -Name InstallFolder -ErrorAction SilentlyContinue) { throw 'Stale install preferences.' }
    if ((Get-Content -LiteralPath $sentinel) -ne 'keep') { throw 'Uninstall removed user data.' }
}
Invoke-SetupTest '/i' $oldMsi 'install-baseline'
Assert-ProgramInstallation $installDir $false $oldFolder
Invoke-SetupTest '/i' $msiFile 'upgrade'
Assert-ProgramInstallation $installDir $false $folder
Invoke-SetupTest '/i' $oldMsi 'downgrade-blocked' 1603
Assert-ProgramInstallation $installDir $false $folder
Invoke-SetupTest '/x' $msiFile 'uninstall'
Assert-ProgramRemoved
$custom = 'INSTALLFOLDER="' + $customDir + '"'
Invoke-SetupTest '/i' $oldMsi 'install-custom' -Options @($custom, 'DESKTOPSHORTCUT=1')
Assert-ProgramInstallation $customDir $true $oldFolder
Invoke-SetupTest '/i' $msiFile 'upgrade-remember'
Assert-ProgramInstallation $customDir $true $folder
Invoke-SetupTest '/fa' $msiFile 'repair'
Assert-ProgramInstallation $customDir $true $folder
Invoke-SetupTest '/x' $msiFile 'uninstall-custom'
Assert-ProgramRemoved
Invoke-SetupTest '/i' $oldMsi 'install-with-link' -Options @('DESKTOPSHORTCUT=1')
Invoke-SetupTest '/i' $msiFile 'upgrade-move' -Options @($custom, 'DESKTOPSHORTCUT=0')
Assert-ProgramInstallation $customDir $false $folder
if (Test-Path -LiteralPath $installDir) { throw 'Upgrade left the previous program folder behind.' }
Invoke-SetupTest '/x' $msiFile 'uninstall-moved'
Assert-ProgramRemoved
Write-Output 'Verified custom and default paths, shortcuts, remembered preferences, relocation, repair, downgrade block, uninstall and preserved user data.'
