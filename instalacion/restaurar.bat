@echo off
chcp 65001 >nul
rem Restaura una copia de seguridad (reemplaza los datos actuales).
rem Este archivo es solo un lanzador: la logica vive en scripts\restaurar.ps1.
rem -ExecutionPolicy Bypass aplica solo a este proceso; no cambia nada
rem permanente en la configuracion de Windows.
setlocal
set "AQUI=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%scripts\restaurar.ps1" %*
set "CODIGO=%ERRORLEVEL%"
if not "%CODIGO%"=="0" (
  echo.
  echo No se pudo restaurar el respaldo ^(codigo %CODIGO%^). Revisa los mensajes de arriba
  echo y el archivo de registro en instalacion\logs\.
  pause
)
exit /b %CODIGO%
