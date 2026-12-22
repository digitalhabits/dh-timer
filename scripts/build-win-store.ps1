# Build Digital Habits: Timer as an MSIX, for the Microsoft Store.
#
# This is the same as Mail's Store build (dh-mail,
# apps/mail/scripts/build-win-store.ps1), without what is Mail's own:
#
#   - Nothing is signed here. Microsoft re-signs the MSIX on ingest, so the
#     compile skips the bundler (`--no-bundle`).
#   - There is no WebView2 bootstrapper. The Store handles the dependency.
#   - The package carries the identity Partner Center gave the product. It has
#     to match the reserved product exactly, or the upload is refused.
#
# Run it on Windows, with the Windows SDK installed:
#
#   pnpm app:build:win-store
#
# What comes out: for-distribution\*.msix, one for x64 and one for ARM64.
# Upload them by hand under Packages in Partner Center. This script never
# submits anything.

param(
    [switch]$x64Only,
    [switch]$arm64Only,
    # Package what is already compiled. Useful when only the manifest changed.
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'

$AppRoot = Split-Path $PSScriptRoot -Parent
Push-Location $AppRoot

try {
    Write-Host '=== Digital Habits: Timer - Microsoft Store package ===' -ForegroundColor Cyan
    Write-Host ''

    # The identity, from Partner Center -> Digital Habits: Timer (Store ID
    # 9NGX1562WK92) -> Product identity. None of it is a secret: it is in the
    # manifest of every package that ships. The publisher is the seller
    # account, the same as Mail's and Blocker's. The identity name is this
    # product's alone.
    $identityName = if ($env:WINDOWS_IDENTITY_NAME) { $env:WINDOWS_IDENTITY_NAME }
                    else { 'ReduceDigitalDistraction.DigitalHabitsTimer' }
    $publisher = if ($env:WINDOWS_PUBLISHER) { $env:WINDOWS_PUBLISHER }
                 else { 'CN=EC16037E-D0B5-446F-9912-F41B3DCCBFB3' }
    $publisherDisplayName = if ($env:WINDOWS_PUBLISHER_DISPLAY_NAME) { $env:WINDOWS_PUBLISHER_DISPLAY_NAME }
                            else { 'Centre for Digital Habits' }

    $version = (Get-Content (Join-Path $AppRoot 'package.json') | ConvertFrom-Json).version
    # The Store wants four parts, and reserves the last for itself.
    $msixVersion = "$version.0"
    Write-Host "  Digital Habits: Timer $msixVersion" -ForegroundColor White
    Write-Host "  Identity  $identityName" -ForegroundColor Gray
    Write-Host "  Publisher $publisher" -ForegroundColor Gray
    Write-Host '  Signing   none - Partner Center re-signs on upload.' -ForegroundColor Gray
    Write-Host ''

    # A store build: only then does the usage count run (src/usage-ping.ts).
    # Tauri passes it on to `pnpm build` (beforeBuildCommand).
    $env:VITE_TIMER_STORE = 'windows'

    $makeappx = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\*\x64\makeappx.exe' -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending |
        Select-Object -First 1
    if (-not $makeappx) {
        Write-Host '  ERROR: makeappx.exe not found. Install the Windows SDK.' -ForegroundColor Red
        exit 1
    }

    $targets = @()
    if (-not $arm64Only) { $targets += 'x86_64-pc-windows-msvc' }
    if (-not $x64Only) { $targets += 'aarch64-pc-windows-msvc' }

    $distDir = Join-Path $AppRoot 'for-distribution'
    if (-not (Test-Path $distDir)) { New-Item -ItemType Directory -Path $distDir | Out-Null }

    foreach ($target in $targets) {
        $arch = if ($target -like 'aarch64*') { 'arm64' } else { 'x64' }
        Write-Host ''
        Write-Host "Packaging $arch..." -ForegroundColor Yellow

        if (-not $SkipBuild) {
            rustup target add $target | Out-Null
            # --no-bundle: the compiled exe is all this needs, and nothing is
            # signed. The page is built first by beforeBuildCommand.
            pnpm tauri build --target $target --no-bundle
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        }

        $exe = Join-Path $AppRoot "src-tauri\target\$target\release\digital-habits-timer.exe"
        if (-not (Test-Path $exe)) {
            Write-Host "  ERROR: nothing compiled at $exe" -ForegroundColor Red
            Write-Host '  Run without -SkipBuild.' -ForegroundColor Yellow
            exit 1
        }

        $staging = Join-Path $AppRoot "msix-build\$arch"
        if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
        New-Item -ItemType Directory -Path $staging -Force | Out-Null
        $assets = Join-Path $staging 'Assets'
        New-Item -ItemType Directory -Path $assets | Out-Null

        # `tauri icon` made every logo the manifest names at the right size,
        # so this renames rather than resizes. Only scale-100: Windows scales
        # the tile itself on a high-DPI display.
        Write-Host '  [1/4] Icon assets...' -ForegroundColor Gray
        $iconDir = Join-Path $AppRoot 'src-tauri\icons'
        $logos = @{
            'StoreLogo.png'          = 'StoreLogo.scale-100.png'
            'Square44x44Logo.png'    = 'Square44x44Logo.scale-100.png'
            'Square150x150Logo.png'  = 'Square150x150Logo.scale-100.png'
            'Square71x71Logo.png'    = 'SmallTile.scale-100.png'
        }
        foreach ($from in $logos.Keys) {
            $source = Join-Path $iconDir $from
            if (-not (Test-Path $source)) {
                Write-Host "  ERROR: missing icon $source" -ForegroundColor Red
                Write-Host '  Regenerate with: pnpm tauri icon src-tauri/app-icon.svg' -ForegroundColor Yellow
                exit 1
            }
            Copy-Item $source (Join-Path $assets $logos[$from])
        }

        Write-Host '  [2/4] AppxManifest.xml...' -ForegroundColor Gray
        $manifest = @"
<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">

  <Identity
    Name="$identityName"
    Publisher="$publisher"
    Version="$msixVersion"
    ProcessorArchitecture="$arch" />

  <Properties>
    <DisplayName>Digital Habits: Timer</DisplayName>
    <PublisherDisplayName>$publisherDisplayName</PublisherDisplayName>
    <Logo>Assets\StoreLogo.scale-100.png</Logo>
  </Properties>

  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.22621.0" />
  </Dependencies>

  <Resources>
    <Resource Language="en-us" />
  </Resources>

  <Applications>
    <Application Id="App" Executable="digital-habits-timer.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements
        DisplayName="Digital Habits: Timer"
        Description="A small timer that floats above your other windows."
        BackgroundColor="transparent"
        Square150x150Logo="Assets\Square150x150Logo.scale-100.png"
        Square44x44Logo="Assets\Square44x44Logo.scale-100.png">
        <!-- No large tile: makeappx refuses Square310x310Logo without a
             Wide310x150Logo beside it, and there is no wide picture. -->
        <uap:DefaultTile Square71x71Logo="Assets\SmallTile.scale-100.png" />
        <uap:SplashScreen Image="Assets\Square150x150Logo.scale-100.png" />
      </uap:VisualElements>
    </Application>
  </Applications>

  <!-- runFullTrust and nothing else: the timer keeps only its last time and
       its usage-count setting, in the webview's own storage. -->
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
"@
        # No BOM: makeappx rejects one.
        [System.IO.File]::WriteAllText(
            (Join-Path $staging 'AppxManifest.xml'),
            $manifest,
            (New-Object System.Text.UTF8Encoding $false))

        Write-Host '  [3/4] Staging...' -ForegroundColor Gray
        Copy-Item $exe $staging
        # The GPL text, and the font's and the icons' licences. --no-bundle
        # skips the `resources` in tauri.conf.json, so they are copied here.
        $licences = Join-Path $staging 'licences'
        New-Item -ItemType Directory -Force -Path $licences | Out-Null
        Copy-Item (Join-Path $AppRoot 'LICENSE') $licences
        Copy-Item (Join-Path $AppRoot 'src\fonts\OFL.txt') (Join-Path $licences 'SchibstedGrotesk-OFL.txt')
        Copy-Item (Join-Path $AppRoot 'src\lucide-LICENSE.txt') $licences
        # Present only when WebView2 is linked dynamically. Harmless either way.
        $loader = Join-Path $AppRoot "src-tauri\target\$target\release\WebView2Loader.dll"
        if (Test-Path $loader) { Copy-Item $loader $staging }

        Write-Host '  [4/4] makeappx...' -ForegroundColor Gray
        $msix = Join-Path $distDir "Digital-Habits-Timer_${msixVersion}_${arch}.msix"
        & $makeappx.FullName pack /d $staging /p $msix /o
        if ($LASTEXITCODE -ne 0) {
            Write-Host '  ERROR: makeappx failed.' -ForegroundColor Red
            exit $LASTEXITCODE
        }
        Write-Host "  $msix" -ForegroundColor Green
    }

    Write-Host ''
    Write-Host 'Upload these under Packages in Partner Center. Microsoft signs them there.' -ForegroundColor Yellow
    Write-Host 'The identity must match Product identity exactly, or the upload is refused.' -ForegroundColor Yellow
    Write-Host ''
}
finally {
    Pop-Location
}
