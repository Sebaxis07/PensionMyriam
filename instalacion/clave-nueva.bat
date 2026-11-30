@echo off
chcp 65001 >nul
rem Pone una contrasena nueva a una cuenta, cuando alguien la olvido.
rem No recupera la anterior (esta guardada como hash, no se puede leer).
rem Este archivo es solo un lanzador: la logica vive en scripts\clave-nueva.ps1.
setlocal
set "AQUI=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%scripts\clave-nueva.ps1" %*
set "CODIGO=%ERRORLEVEL%"
if not "%CODIGO%"=="0" (
  echo.
  echo No se pudo cambiar la contrasena ^(codigo %CODIGO%^). Revisa los mensajes de arriba
  echo y el archivo de registro en instalacion\logs\.
  pause
)
exit /b %CODIGO%
