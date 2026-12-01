@echo off
chcp 65001 >nul
rem Borra el sistema y TODOS los datos de este computador.
rem Este archivo es solo un lanzador: la logica vive en scripts\desinstalar.ps1.
rem -ExecutionPolicy Bypass aplica solo a este proceso; no cambia nada
rem permanente en la configuracion de Windows.
setlocal
set "AQUI=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%scripts\desinstalar.ps1" %*
set "CODIGO=%ERRORLEVEL%"
if not "%CODIGO%"=="0" (
  echo.
  echo La desinstalacion termino con errores ^(codigo %CODIGO%^). Revisa los mensajes de arriba
  echo y el archivo de registro en instalacion\logs\.
  pause
)
exit /b %CODIGO%
