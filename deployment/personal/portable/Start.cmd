@echo off
setlocal
cd /d "%~dp0"
docker info >nul 2>nul || goto failed
docker compose version >nul 2>nul || goto failed
if exist .overdot.env goto launch
echo Preparing Overdot Community...
powershell -NoProfile -Command "if ((Get-FileHash images.tar.gz -Algorithm SHA256).Hash -ne (Get-Content SHA256SUMS -First 1).Substring(0,64)) {exit 1}" || goto failed
docker load -i images.tar.gz || goto failed
powershell -NoProfile -Command "$rng=[Security.Cryptography.RandomNumberGenerator]::Create();function token($n){$buf=New-Object byte[] $n;$rng.GetBytes($buf);[BitConverter]::ToString($buf).Replace('-','').ToLowerInvariant()};$ErrorActionPreference='Stop';$lines=@(('COMPOSE_PROJECT_NAME=overdot-'+(token 8)),('ADMIN_PASSWORD='+(token 32)),('DB_PASSWORD='+(token 32)),('AUTH_SECRET='+(token 32)),('OWNER_CODE='+(token 32)));$lines|Out-File -Encoding ascii -NoClobber .overdot.env" || goto failed
:launch
docker compose --env-file .overdot.env up -d --wait --wait-timeout 210 || goto failed
docker compose --env-file .overdot.env exec -T database psql -U postgres -d overdot -Atqc "SELECT count(*) FROM local_operator" | findstr /X "0" >nul
if not errorlevel 1 (
  powershell -NoProfile -Command "$code=(Get-Content .overdot.env|Where-Object { $_ -like 'OWNER_CODE=*' }).Substring(11);Set-Clipboard -Value $code" || goto failed
  echo Activation code copied. Paste with Ctrl+V.
)
start "" "http://127.0.0.1:32871"
exit /b 0
:failed
echo Start Docker Desktop, check port 32871 and try again. Your data is kept.
pause
exit /b 1
