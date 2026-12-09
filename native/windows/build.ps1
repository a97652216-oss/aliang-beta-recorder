$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$binDir = Join-Path $dir "bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null

$csc = Get-ChildItem "C:\Windows\Microsoft.NET\Framework64\v4*" -Filter "csc.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if ($csc) {
    & $csc.FullName /optimize+ /nologo /out:(Join-Path $binDir "aliang-win-hook.exe") (Join-Path $dir "AliangWinCapture.cs")
    Write-Host "Built aliang-win-hook.exe"
} else {
    Write-Host "csc.exe not found; runtime will automatically use win_capture_fallback.py"
}
