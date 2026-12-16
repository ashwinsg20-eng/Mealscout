# Asks for the Gmail address and its app password (hidden), tests and saves them, restarts MealScout, sends a test email.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + $env:ProgramFiles + '\nodejs'
Write-Host "`nMealScout email setup" -ForegroundColor Green
Write-Host "Create an app password at https://myaccount.google.com/apppasswords (2-Step Verification must be on).`n"
$user = (Read-Host 'Gmail address').Trim()
$secure = Read-Host 'App password (hidden while you type or paste)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $json = @{ user = $user; pass = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } | ConvertTo-Json -Compress
  $json | & node (Join-Path $root 'scripts\setup-email.mjs')
  $ok = $LASTEXITCODE -eq 0
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  $json = $null
}
if ($ok) {
  & node (Join-Path $root 'scripts\send-test-email.mjs') --to $user
  & (Join-Path $root 'start-mealscout.ps1') -Stop
  & (Join-Path $root 'start-mealscout.ps1') -NoBrowser
}
Read-Host "`nPress Enter to close"
