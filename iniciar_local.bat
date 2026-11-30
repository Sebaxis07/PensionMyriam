@echo off
rem Atajo del equipo de desarrollo: levanta el sistema en modo desarrollo
rem (backend en Docker + Vite con recarga en caliente en el puerto 5173).
rem
rem La logica vive en instalacion\scripts\levantar.ps1 para no tener dos
rem copias que se desincronicen. Este archivo NO va en el ZIP de entrega.
setlocal
set "AQUI=%~dp0"
call "%AQUI%instalacion\levantar-dev.bat" %*
exit /b %ERRORLEVEL%
