@echo off
chcp 65001 >nul
setlocal
set "AQUI=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%verificar-paquete.ps1" %*
set "CODIGO=%ERRORLEVEL%"
if not "%CODIGO%"=="0" (
  echo.
  echo Hubo un error ^(codigo %CODIGO%^). Revisa los mensajes arriba.
  pause
)
exit /b %CODIGO%
