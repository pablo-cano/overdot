@echo off
cd /d "%~dp0"
docker compose --env-file .overdot.env stop || pause
