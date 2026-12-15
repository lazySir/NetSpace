param([string]$Output = (Join-Path $PSScriptRoot '../build/desktop'), [switch]$TestMode)
$ErrorActionPreference = 'Stop'
$Output = [IO.Path]::GetFullPath($Output)
$cache = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../.tools'))
New-Item -ItemType Directory -Force -Path $Output, $cache | Out-Null
$version = '1.0.3351.48'
$package = Join-Path $cache "webview2-$version.zip"
if (!(Test-Path -LiteralPath $package)) {
    Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $package
}
if ((Get-FileHash $package -Algorithm SHA256).Hash -ne 'AD98E9D951361E62B6EDC137273EC1787242C5C28539C1A101F98A1E07D060F9') { throw 'Unexpected WebView2 SDK package.' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($package)
try {
    foreach ($entry in @('lib/net462/Microsoft.Web.WebView2.Core.dll', 'lib/net462/Microsoft.Web.WebView2.WinForms.dll', 'runtimes/win-x64/native/WebView2Loader.dll', 'LICENSE.txt', 'NOTICE.txt')) {
        $name = [IO.Path]::GetFileName($entry)
        if ($name.EndsWith('.txt')) { $name = "WEBVIEW2-$name" }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry($entry), (Join-Path $Output $name), $true)
    }
} finally { $zip.Dispose() }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$options = @('/nologo','/target:winexe','/platform:x64','/optimize+', '/codepage:65001',"/win32manifest:$PSScriptRoot\desktop\Window.manifest", "/win32icon:$PSScriptRoot\..\assets\netspace.ico", "/out:$Output\NetSpace.Window.exe", "/reference:$Output\Microsoft.Web.WebView2.Core.dll", "/reference:$Output\Microsoft.Web.WebView2.WinForms.dll", '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll', "$PSScriptRoot\desktop\Window.cs")
if ($TestMode) { $options = @('/define:QA') + $options + @("$PSScriptRoot\desktop\Smoke.cs") }
& $compiler @options
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile NetSpace window.' }
