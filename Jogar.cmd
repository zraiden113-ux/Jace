@echo off
cd /d "%~dp0"
title Jace - Servidor local
where node >nul 2>nul
if errorlevel 1 (
 echo Instale o Node.js 22 ou superior para jogar.
 pause
 exit /b 1
)
echo Mantenha esta janela aberta durante a corrida. Para encerrar, pressione Ctrl+C.
node iniciar.mjs
if errorlevel 1 pause
