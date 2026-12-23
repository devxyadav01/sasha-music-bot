@echo off
title Sasha — Register Slash Commands
cd /d "%~dp0"
call npm run deploy-commands
pause
