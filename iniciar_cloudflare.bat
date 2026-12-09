@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Pension Senora Myriam - Servidor Cloudflare
cd /d "%~dp0"

echo ============================================================
echo   PENSION SENORA MYRIAM - MODO DESPLEGADO (CLOUDFLARE)
echo ============================================================
echo.

:: 1. Localizar cloudflared
set "CLOUDFLARED="
where cloudflared >nul 2>&1
if !ERRORLEVEL! equ 0 (
    set "CLOUDFLARED=cloudflared"
) else if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" (
    set "CLOUDFLARED=C:\Program Files (x86)\cloudflared\cloudflared.exe"
) else if exist "C:\Program Files\cloudflared\cloudflared.exe" (
    set "CLOUDFLARED=C:\Program Files\cloudflared\cloudflared.exe"
)

if "%CLOUDFLARED%"=="" (
    echo [ERROR] No se encontro el ejecutable 'cloudflared'.
    echo Por favor instala Cloudflare Tunnel o colocalo en el PATH.
    echo.
    pause
    exit /b 1
)

:: 2. Verificar Docker
where docker >nul 2>&1
if !ERRORLEVEL! neq 0 (
    echo [ERROR] Docker no esta instalado o no se encuentra en el PATH.
    echo.
    pause
    exit /b 1
)

:: 3. Verificar si el motor de Docker esta activo
echo [*] Verificando Docker Desktop...
docker info >nul 2>&1
if !ERRORLEVEL! equ 0 goto docker_listo

echo [!] Docker Desktop no esta iniciado.
echo [*] Intentando iniciar Docker Desktop automaticamente...
if exist "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe" (
    start "" "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
) else if exist "C:\Program Files\Docker\Docker\Docker Desktop.exe" (
    start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
) else (
    start "" docker
)

echo [*] Esperando que Docker termine de iniciar...
set intentos=0

:esperar_docker
ping 127.0.0.1 -n 4 >nul
set /a intentos=intentos+1
docker info >nul 2>&1
if !ERRORLEVEL! equ 0 goto docker_listo
if !intentos! geq 30 (
    echo [ERROR] Docker no respondio a tiempo.
    echo Por favor abre Docker Desktop manualmente y vuelve a ejecutar este archivo.
    echo.
    pause
    exit /b 1
)
echo Intentando conectar con Docker: intento !intentos! de 30...
goto esperar_docker

:docker_listo
echo [OK] Docker esta activo.
echo.

:: 4. Archivos .env
if not exist "infra\.env" (
    if exist "infra\.env.example" (
        echo [*] Creando infra\.env...
        copy /y "infra\.env.example" "infra\.env" >nul
    )
)

if not exist "app\.env" (
    if exist "app\.env.example" (
        echo [*] Creando app\.env...
        copy /y "app\.env.example" "app\.env" >nul
    )
)

:: 5. Levantar Backend en Docker
echo [*] Levantando contenedores (PostgreSQL, GoTrue, PostgREST, PowerSync, Caddy)...
docker compose -f infra\docker-compose.yml up -d
if !ERRORLEVEL! neq 0 (
    echo [ERROR] Fallo al iniciar los contenedores de Docker.
    echo.
    pause
    exit /b 1
)
echo [OK] Backend activo en puerto local 8080.
echo.

:: 6. Compilar PWA para produccion (servida por Caddy en 8080)
echo [*] Compilando version para produccion de la PWA...
call npm.cmd --prefix app run build
if !ERRORLEVEL! neq 0 (
    echo [AVISO] Fallo la compilacion. Se intentara usar el build existente en app\dist.
) else (
    echo [OK] Build de la PWA completado.
)
echo.

:: 7. Iniciar tunel Cloudflare
echo ============================================================
echo   INICIANDO TUNEL PUBLICO HTTPS CON CLOUDFLARE
echo.
echo   * Caddy unifica en el puerto 8080:
echo     - PWA (Frontend con persistencia local)
echo     - Autenticacion (/auth/v1)
echo     - Base de datos PostgREST (/rest/v1)
echo     - Sincronizacion PowerSync (/sync)
echo.
echo   * Copia la direccion que termine en .trycloudflare.com
echo     y abrela en tu celular o navegador.
echo.
echo   * Para apagar el tunel presiona Ctrl + C en esta ventana.
echo ============================================================
echo.

"%CLOUDFLARED%" tunnel --url http://localhost:8080

echo.
echo El tunel se ha cerrado.
pause