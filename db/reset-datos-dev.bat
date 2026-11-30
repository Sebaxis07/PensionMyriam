@echo off
setlocal

set CONTAINER=pension-myriam-postgres-1
set PGPASSWORD=changeme_dev_password

echo ===============================================================
echo   RESET DE DATOS DE DESARROLLO - Pension Senora Miriam
echo ===============================================================
echo.
echo Esto va a BORRAR, en la base de desarrollo local (%CONTAINER%):
echo   - Empresas, contratos, trabajadores y nomina
echo   - Reservas, check-ins, check-outs
echo   - Consumos, conciliaciones, justificaciones
echo   - Aseo, compras e insumos
echo   - La bitacora de habitaciones
echo.
echo Se CONSERVAN sin tocar:
echo   - Las cuentas de usuario (Administradora y Encargada)
echo   - Las 12 habitaciones reales, con sus camas reseteadas a
echo     disponible segun la capacidad de cada pieza
echo.
echo Esta accion es IRREVERSIBLE sobre los datos de este contenedor.
echo Solo debe usarse contra el entorno de DESARROLLO, nunca produccion.
echo.

set /p CONFIRMAR="Escribe BORRAR (en mayusculas) para continuar: "
if NOT "%CONFIRMAR%"=="BORRAR" goto :cancelado

echo.
echo Verificando que el contenedor %CONTAINER% este corriendo...
docker inspect -f "{{.State.Running}}" %CONTAINER% >nul 2>&1
if errorlevel 1 goto :sin_contenedor

echo Aplicando reset-datos-dev.sql ...
docker exec -i -e PGPASSWORD=%PGPASSWORD% %CONTAINER% psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 < "%~dp0reset-datos-dev.sql"
if errorlevel 1 goto :fallo_sql

echo.
echo ===============================================================
echo   Listo. Quedaron solo las cuentas de Administradora/Encargada
echo   y las 12 habitaciones reales, vacias y disponibles.
echo ===============================================================
goto :fin

:cancelado
echo.
echo Cancelado. No se modifico nada.
goto :fin

:sin_contenedor
echo.
echo ERROR: no se encontro el contenedor %CONTAINER%.
echo Levanta el stack primero con: docker compose up -d  (desde la carpeta infra)
goto :fin

:fallo_sql
echo.
echo ERROR: el reset no se completo. Revisa el mensaje de psql arriba.
goto :fin

:fin
echo.
pause
endlocal
