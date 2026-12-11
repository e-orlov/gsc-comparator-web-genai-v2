@echo off
rem Starts the dashboard on http://localhost:5173 (the address allowed for Google sign-in).
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist dist\index.html call npm run build
start "" http://localhost:5173
call npm run preview
