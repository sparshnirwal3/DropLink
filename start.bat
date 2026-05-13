@echo off
title DropLink Server
color 0A
cd /d "%~dp0"
echo.
echo Starting DropLink Server...
echo.
node server/server.js
pause
