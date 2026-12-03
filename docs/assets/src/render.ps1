# Re-render this repo's README banners and social preview on Windows (headless Chrome or Edge). Usage: pwsh docs\assets\src\render.ps1
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$out = if ($env:OUT) { $env:OUT } else { Split-Path -Parent $src }
$platform = 'win'
$browser = @($env:CHROME,
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $browser) { throw 'Chrome / Edge not found (set CHROME to its path)' }
$base = 'file:///' + ($src -replace '\\', '/')
$profile = Join-Path ([IO.Path]::GetTempPath()) ('horosa-render-' + [guid]::NewGuid())
function Shot([string]$page, [string]$hash, [string]$file, [string]$size, [string]$scale, [bool]$transparent) {
  $args = @('--headless=new', '--disable-gpu', '--hide-scrollbars', "--force-device-scale-factor=$scale", "--window-size=$size",
    '--allow-file-access-from-files', '--virtual-time-budget=2000', "--user-data-dir=$profile", "--screenshot=$(Join-Path $out $file)")
  if ($transparent) { $args += '--default-background-color=00000000' }
  $args += "$base/$page#$hash"
  & $browser @args 2>$null | Out-Null
}
foreach ($lang in 'zh', 'en') {
  foreach ($theme in 'light', 'dark') {
    Shot 'banner.html' "theme=$theme&lang=$lang&platform=$platform" "banner-$lang-$theme.png" '1280,330' '2' $true
  }
}
Shot 'social.html' "platform=$platform" 'social-preview.png' '1280,640' '1' $false
Remove-Item -Recurse -Force $profile -ErrorAction SilentlyContinue
"rendered to $out"
