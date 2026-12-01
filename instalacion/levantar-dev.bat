@echo off
chcp 65001 >nul
rem Levanta el sistema en MODO DESARROLLO: backend en Docker + servidor
rem de Vite con recarga en caliente en http://localhost:5173.
rem Para el uso normal del sistema usa levantar.bat, no este archivo.
rem Este archivo es solo un lanzador: la logica vive en scripts\levantar.ps1.
setlocal
set "AQUI=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%scripts\levantar.ps1" -Dev %*
set "CODIGO=%ERRORLEVEL%"
if not "%CODIGO%"=="0" (
  echo.
  echo No se pudo levantar el sistema en modo desarrollo ^(codigo %CODIGO%^).
  echo Revisa los mensajes de arriba y el registro en instalacion\logs\.
  pause
)
exit /b %CODIGO%
