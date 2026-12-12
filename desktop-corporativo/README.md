# Pensión Señora Myriam — Consola Corporativa de Escritorio

Aplicación de escritorio nativa para Windows construida con **Tauri v2 + React + TypeScript + Tailwind CSS**, completamente aislada en `desktop-corporativo/` sin modificar `app/`, `db/` ni `infra/`.

## Qué permite hacer

- **Conectar a cualquier servidor** (Docker/Caddy local `http://localhost:8080`, red local, túnel Cloudflare o DigitalOcean) guardando perfiles de conexión, probando latencia (`/auth/v1/health`) y autenticando cuentas con rol `administradora`.
- **Cero problemas de CORS**: usa `@tauri-apps/plugin-http` (cliente HTTP nativo en Rust) inyectado en `@supabase/supabase-js`.
- **Selector corporativo permanente**: cambia de empresa contratista, navega semana a semana (`◀ Semana ▶`), elige mes actual/anterior o un rango personalizado en zona horaria `America/Santiago`.
- **Gestión de contratos y dotación (`headcount`)**: consulta contratos desde `contrato_empresa_rest`, versiona cambios de dotación/tarifa con auditoría append-only en `contrato_empresa_ajuste`, y gestiona la nómina de empleados.
- **Conciliación y Libro Inmutable (RNF-03)**: recalcula conciliación vía `rpc('conciliar_periodo')`, justifica descuadres con motivo tipificado + supervisor, y consulta el ledger en modo solo lectura respetando Ley 21.719.
- **Reportes nativos**: guarda directamente en disco (diálogo nativo de Windows) la planilla **Excel (.xlsx)** de 3 hojas y la **Pre-Factura Corporativa (.pdf)**.

## Requisitos

- Node.js 20+
- Rust (`rustc` + `cargo`) y Visual Studio Build Tools (MSVC) en Windows

## Comandos

```powershell
cd desktop-corporativo

# Instalar dependencias
npm.cmd install

# Ejecutar pruebas unitarias (Vitest)
npm.cmd test

# Validar TypeScript y build web
npm.cmd run build

# Ejecutar la app de escritorio en desarrollo (abre ventana nativa Tauri)
npm.cmd run tauri:dev

# Compilar ejecutable nativo (.exe) e instalador Windows
npm.cmd run tauri:build

# Compilar CLI para CMD / PowerShell
npm.cmd run build:cli
```

## Uso Dual: Modo UI y Modo CMD (`pm-corp.cmd`)

Desde `desktop-corporativo\` puedes operar la consola tanto en ventana gráfica como desde terminal:

```powershell
# Abrir la aplicación de escritorio (Tauri)
.\pm-corp.cmd ui

# Abrir el menú interactivo guiado en CMD / PowerShell
.\pm-corp.cmd

# Comandos directos (con soporte --json)
.\pm-corp.cmd login --email admin.demo@pension-local.test --password "DemoPension2026!"
.\pm-corp.cmd status
.\pm-corp.cmd empresas
.\pm-corp.cmd resumen --empresa "Áridos" --semana actual
.\pm-corp.cmd nomina --empresa "Áridos" --mes actual
.\pm-corp.cmd empleado --empresa "Áridos" --buscar "Juan" --estadias
.\pm-corp.cmd conciliacion --empresa "Áridos" --recalcular
.\pm-corp.cmd exportar excel --empresa "Áridos" --salida .\reporte.xlsx
.\pm-corp.cmd exportar pdf --empresa "Áridos" --salida .\prefactura.pdf
.\pm-corp.cmd exportar ficha --empresa "Áridos" --empleado "Juan" --salida .\ficha.pdf
```

## Conexión al servidor

1. Abre la aplicación.
2. En **Datos del servidor**, ingresa:
   - **URL del servidor**: por ejemplo `http://localhost:8080` (desarrollo local) o la URL HTTPS de producción/túnel.
   - **Anon Key**: el mismo valor `VITE_SUPABASE_ANON_KEY` configurado en `app/.env` / `infra/.env`.
3. Pulsa **Probar conexión** para verificar alcance.
4. Inicia sesión con una cuenta de **Administradora**.
