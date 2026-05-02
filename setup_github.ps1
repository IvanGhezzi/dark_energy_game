# ============================================================
# Dark Energy Game -- initial push to GitHub
# Run from PowerShell in C:\Gamedev\DarkEnergy
# ============================================================

$ErrorActionPreference = "Stop"
$RepoUrl = "https://github.com/IvanGhezzi/dark_energy_game.git"

Write-Host "==> Switching to project folder..." -ForegroundColor Cyan
Set-Location -Path "C:\Gamedev\DarkEnergy"

# 1. Remove broken .git from a previous attempt, if any
if (Test-Path ".git") {
    Write-Host "==> Found old .git folder, removing..." -ForegroundColor Yellow
    Remove-Item -Recurse -Force ".git"
}

# 2. Verify git is installed
Write-Host "==> Checking git..." -ForegroundColor Cyan
git --version
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: git not found. Install from https://git-scm.com/download/win and reopen PowerShell." -ForegroundColor Red
    exit 1
}

# 3. Initialize repository on branch main
Write-Host "==> git init (branch main)..." -ForegroundColor Cyan
git init -b main

# 4. Local author config (only for this repo)
Write-Host "==> Setting local user.name / user.email..." -ForegroundColor Cyan
git config user.name "Ivan Ghezzi"
git config user.email "i.stepanovghezzi@gmail.com"

# 5. Stage files (Concept Art is excluded via .gitignore)
Write-Host "==> git add . (Concept Art is excluded via .gitignore)..." -ForegroundColor Cyan
git add .

Write-Host "==> Files to be committed:" -ForegroundColor Cyan
git status --short

# 6. First commit
Write-Host "==> Creating initial commit..." -ForegroundColor Cyan
git commit -m "Initial commit: GDD, prototype v1.1, lab files"

# 7. Connect remote
Write-Host "==> Adding remote origin -> $RepoUrl ..." -ForegroundColor Cyan
git remote add origin $RepoUrl

# 8. Push
Write-Host "==> git push -u origin main ..." -ForegroundColor Cyan
Write-Host "    (a browser window may open for GitHub auth)" -ForegroundColor DarkGray
git push -u origin main

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "OK! Repository is live at:" -ForegroundColor Green
    Write-Host "  https://github.com/IvanGhezzi/dark_energy_game" -ForegroundColor Green
} else {
    Write-Host ""
    Write-Host "Push failed -- most likely a GitHub auth issue." -ForegroundColor Red
    Write-Host "Easiest fix: install GitHub CLI:  winget install --id GitHub.cli" -ForegroundColor Yellow
    Write-Host "Then run:  gh auth login   and re-run this script." -ForegroundColor Yellow
}
