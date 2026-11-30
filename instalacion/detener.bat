@echo off
chcp 65001 >nul
rem Apaga el sistema sin borrar nada.
rem Este archivo es solo un lanzador: la logica vive en scripts\detener.ps1.
rem -ExecutionPolicy Bypass aplica solo a este proceso; no cambia nada
rem permanente en la configuracion de Windows.
setlocal
set "AQUI=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%scripts\detener.ps1" %*
set "CODIGO=%ERRORLEVEL%"
if not "%CODIGO%"=="0" (
  echo.
  echo No se pudo detener el sistema ^(codigo %CODIGO%^). Revisa los mensajes de arriba
  echo y el archivo de registro en instalacion\logs\.
  pause
)
exit /b %CODIGO%
