@echo off
chcp 65001 >nul
rem Levanta el sistema y abre la pagina en el navegador.
rem Este archivo es solo un lanzador: la logica vive en scripts\levantar.ps1.
rem -ExecutionPolicy Bypass aplica solo a este proceso; no cambia nada
rem permanente en la configuracion de Windows.
setlocal
set "AQUI=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%scripts\levantar.ps1" %*
set "CODIGO=%ERRORLEVEL%"
if not "%CODIGO%"=="0" (
  echo.
  echo No se pudo levantar el sistema ^(codigo %CODIGO%^). Revisa los mensajes de arriba
  echo y el archivo de registro en instalacion\logs\.
  pause
)
exit /b %CODIGO%
