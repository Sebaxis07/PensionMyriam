@echo off
chcp 65001 >nul
rem Instala el certificado de Caddy como de confianza en este computador.
rem Hace falta para que la aplicacion funcione SIN CONEXION: el navegador
rem no registra el Service Worker si el certificado no es de confianza,
rem aunque se haya aceptado la advertencia a mano.
rem Este archivo es solo un lanzador: la logica vive en
rem scripts\confiar-certificado.ps1.
setlocal
set "AQUI=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%scripts\confiar-certificado.ps1" %*
set "CODIGO=%ERRORLEVEL%"
if not "%CODIGO%"=="0" (
  echo.
  echo No se pudo instalar el certificado ^(codigo %CODIGO%^). Revisa los mensajes
  echo de arriba y el archivo de registro en instalacion\logs\.
  pause
)
exit /b %CODIGO%
