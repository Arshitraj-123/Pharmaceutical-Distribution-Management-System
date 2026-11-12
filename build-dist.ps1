# ==============================================================================
# Production Build & Package Script for Hostinger Deployment
# Project: Aadya Medicine Agencies (Pharmaceutical Distribution Management System)
# Packages:
#   1. dist.zip    -> Frontend (Retailer Portal + Admin Dashboard + .htaccess for public_html)
#   2. backend.zip -> Backend (Node.js API with all models, routes, middleware, and config)
# ==============================================================================

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
if (-not $root) { $root = (Get-Location).Path }

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " Starting Production Build for Hostinger Deployment" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

# 1. Build Admin Portal (pharma-app)
Write-Host "`n[1/6] Building Admin Dashboard (pharma-app)..." -ForegroundColor Yellow
$appDir = Join-Path $root "pharma-app"
Push-Location $appDir
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "pharma-app build failed with exit code $LASTEXITCODE" }
} finally {
    Pop-Location
}
Write-Host "[OK] Admin build completed successfully." -ForegroundColor Green

# 2. Sync Admin build to pharma-retailer/public/admin
Write-Host "`n[2/6] Syncing Admin build into pharma-retailer/public/admin..." -ForegroundColor Yellow
$retailerPublicAdmin = Join-Path $root "pharma-retailer\public\admin"
$appDist = Join-Path $root "pharma-app\dist"

if (Test-Path $retailerPublicAdmin) {
    Remove-Item -Recurse -Force $retailerPublicAdmin
}
Copy-Item -Recurse $appDist $retailerPublicAdmin
Write-Host "[OK] Admin assets synced to pharma-retailer public folder." -ForegroundColor Green

# 3. Build Retailer Web App (pharma-retailer)
Write-Host "`n[3/6] Building Retailer Web Application (pharma-retailer)..." -ForegroundColor Yellow
$retailerDir = Join-Path $root "pharma-retailer"
Push-Location $retailerDir
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "pharma-retailer build failed with exit code $LASTEXITCODE" }
} finally {
    Pop-Location
}
Write-Host "[OK] Retailer build completed successfully." -ForegroundColor Green

# 4. Ensure .htaccess and api_proxy.php are in pharma-retailer/dist for Hostinger SPA rewrite rules
Write-Host "`n[4/6] Configuring Hostinger-optimized .htaccess routing..." -ForegroundColor Yellow
$retailerDist = Join-Path $root "pharma-retailer\dist"
$htaccessFile = Join-Path $retailerDist ".htaccess"
$htaccessContent = @'
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /

  # 1. Forward /api/ requests to the native PHP proxy bridge (bypasses LiteSpeed [P] 503 error)
  RewriteRule ^api/(.*)$ /api_proxy.php?__api_path=$1 [QSA,L]
  RewriteRule ^socket.io/(.*)$ http://127.0.0.1:3000/socket.io/$1 [P,L]

  # 2. Allow direct access to existing files and directories
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]

  # 3. Route /admin/ requests to the Admin SPA index
  RewriteRule ^admin(/.*)?$ /admin/index.html [L]

  # 4. Route all other frontend requests to the Retailer SPA index
  # CRITICAL: Never rewrite /api, /socket.io, /admin, or asset files to index.html
  RewriteCond %{REQUEST_URI} !^/api/
  RewriteCond %{REQUEST_URI} !^/socket.io/
  RewriteCond %{REQUEST_URI} !^/admin/
  RewriteCond %{REQUEST_URI} !\.(js|mjs|css|png|jpg|jpeg|gif|svg|webp|avif|ico|woff|woff2|ttf|eot|json|map|php)$ [NC]
  RewriteRule ^ index.html [L]
</IfModule>

<IfModule mod_headers.c>
  Header unset Cross-Origin-Opener-Policy
</IfModule>
'@
Set-Content -Path $htaccessFile -Value $htaccessContent -Encoding UTF8

# Sync api_proxy.php into dist for Hostinger LiteSpeed proxy
$apiProxySrc = Join-Path $root "api_proxy.php"
if (Test-Path $apiProxySrc) {
    Copy-Item -Path $apiProxySrc -Destination (Join-Path $retailerDist "api_proxy.php") -Force
}
Write-Host "[OK] .htaccess and api_proxy.php configured for Hostinger." -ForegroundColor Green

# 5. Sync build to root directory for version control consistency
Write-Host "`n[5/6] Syncing built frontend assets to root workspace..." -ForegroundColor Yellow
Copy-Item -Path (Join-Path $retailerDist "index.html") -Destination (Join-Path $root "index.html") -Force
Copy-Item -Path $htaccessFile -Destination (Join-Path $root ".htaccess") -Force

$rootAdmin = Join-Path $root "admin"
if (Test-Path $rootAdmin) { Remove-Item -Recurse -Force $rootAdmin }
if (Test-Path (Join-Path $retailerDist "admin")) {
    Copy-Item -Recurse (Join-Path $retailerDist "admin") $rootAdmin
}

$rootAssets = Join-Path $root "assets"
if (Test-Path $rootAssets) { Remove-Item -Recurse -Force $rootAssets }
if (Test-Path (Join-Path $retailerDist "assets")) {
    Copy-Item -Recurse (Join-Path $retailerDist "assets") $rootAssets
}
Write-Host "[OK] Root static files synced." -ForegroundColor Green

# 6. Package dist.zip, dist-optimized.zip (Frontend for public_html) and backend.zip
Write-Host "`n[6/6] Creating production packages (dist-optimized.zip, dist.zip and backend.zip)..." -ForegroundColor Yellow

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

# Packaging dist.zip & dist-optimized.zip (Frontend)
$zipPath = Join-Path $root "dist.zip"
$backupPath = Join-Path $root "dist.zip.bak"
if (Test-Path $zipPath) {
    Copy-Item $zipPath $backupPath -Force
    Remove-Item $zipPath -Force
}

$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    $files = Get-ChildItem -Path $retailerDist -Recurse -Force | Where-Object { -not $_.PSIsContainer }
    foreach ($file in $files) {
        $relativePath = $file.FullName.Substring($retailerDist.Length + 1).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $relativePath, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
} finally {
    $zip.Dispose()
}

$zipItem = Get-Item $zipPath
$zipSizeMB = [math]::Round($zipItem.Length / 1MB, 2)

# Also create/update dist-optimized.zip identically for direct Hostinger deployment
$optZipPath = Join-Path $root "dist-optimized.zip"
$optBackupPath = Join-Path $root "dist-optimized.zip.bak"
if (Test-Path $optZipPath) {
    Copy-Item $optZipPath $optBackupPath -Force
    Remove-Item $optZipPath -Force
}
Copy-Item -Path $zipPath -Destination $optZipPath -Force
$optZipItem = Get-Item $optZipPath
$optZipSizeMB = [math]::Round($optZipItem.Length / 1MB, 2)
Write-Host "[OK] dist-optimized.zip created ($optZipSizeMB MB)." -ForegroundColor Green

# Sync built frontend into pharma-api/dist for unified Hostinger Web App deployment
$backendDir = Join-Path $root "pharma-api"
$backendDistDir = Join-Path $backendDir "dist"
if (Test-Path $backendDistDir) { Remove-Item -Recurse -Force $backendDistDir }
Copy-Item -Path $retailerDist -Destination $backendDistDir -Recurse -Force
Write-Host "[OK] Frontend dist synced into pharma-api/dist." -ForegroundColor Green

# Packaging backend.zip (Complete All-in-One Hostinger Web App deployment archive)
$backendZipPath = Join-Path $root "backend.zip"
if (Test-Path $backendZipPath) {
    Remove-Item $backendZipPath -Force
}

$backendZip = [System.IO.Compression.ZipFile]::Open($backendZipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    # Include all production files (backend + compiled dist), exclude node_modules, logs, scratch/test files, and local .env
    $backendFiles = Get-ChildItem -Path $backendDir -Recurse -Force | Where-Object {
        -not $_.PSIsContainer -and
        $_.FullName -notmatch '\\node_modules(\\|$)' -and
        $_.FullName -notmatch '\\scratch(\\|$)' -and
        $_.Name -notmatch '^test_.*\.js$' -and
        $_.Name -ne 'test.js' -and
        $_.Name -ne '.env' -and
        $_.Name -notmatch '^\.env\.(local|dev|development)$'
    }

    foreach ($file in $backendFiles) {
        $relativePath = $file.FullName.Substring($backendDir.Length + 1).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($backendZip, $file.FullName, $relativePath, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
} finally {
    $backendZip.Dispose()
}

$backendZipItem = Get-Item $backendZipPath
$backendZipSizeMB = [math]::Round($backendZipItem.Length / 1MB, 2)

Write-Host "`n========================================================" -ForegroundColor Cyan
Write-Host " BUILD AND PACKAGING COMPLETE!" -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " [1] FRONTEND ZIP (Hostinger Optimized):  $optZipPath" -ForegroundColor White
Write-Host "     Size:    $optZipSizeMB MB" -ForegroundColor Gray
Write-Host "     Target:  Hostinger -> File Manager -> public_html (Upload this file)" -ForegroundColor Yellow
Write-Host ""
Write-Host " [2] FRONTEND ZIP (Standard):            $zipPath" -ForegroundColor White
Write-Host "     Size:    $zipSizeMB MB" -ForegroundColor Gray
Write-Host ""
Write-Host " [3] ALL-IN-ONE WEB APP ZIP:             $backendZipPath" -ForegroundColor White
Write-Host "     Size:    $backendZipSizeMB MB" -ForegroundColor Gray
Write-Host "     Target:  Hostinger -> Websites -> Deployments (Web App)" -ForegroundColor Yellow
Write-Host "     Content: server.js, API routes, models, cron + complete built frontend (dist/)" -ForegroundColor Gray
Write-Host "========================================================`n" -ForegroundColor Cyan
