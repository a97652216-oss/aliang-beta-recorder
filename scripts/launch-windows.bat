@echo off
cd /d "%~dp0\.."
if not exist "dist\index.html" call npm run build
set NODE_ENV=production
call npx electron .
