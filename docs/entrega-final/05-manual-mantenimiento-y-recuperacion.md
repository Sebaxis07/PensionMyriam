# 05 — Manual de Mantenimiento y Recuperación

**Sistema de Gestión — Pensión Señora Myriam (Paposo)**  
**Versión:** `v1.0.0`  
**Dirigido a:** Administrador técnico designado para la operación del servidor  
**Nota de alcance:** Todos los procedimientos descritos aquí son autosuficientes y no requieren intervención del equipo desarrollador.

---

## Índice

1. [Cómo iniciar, detener y reiniciar los servicios](#1-cómo-iniciar-detener-y-reiniciar-los-servicios)
2. [Cómo actualizar el sistema](#2-cómo-actualizar-el-sistema)
3. [Cómo realizar respaldos (automáticos y manuales)](#3-cómo-realizar-respaldos-automáticos-y-manuales)
4. [Cómo restaurar la base de datos](#4-cómo-restaurar-la-base-de-datos)
5. [Cómo consultar los logs](#5-cómo-consultar-los-logs)
6. [Cómo monitorear CPU, RAM y almacenamiento](#6-cómo-monitorear-cpu-ram-y-almacenamiento)
7. [Solución de errores frecuentes](#7-solución-de-errores-frecuentes)
8. [Cómo escalar el servidor si fuera necesario](#8-cómo-escalar-el-servidor-si-fuera-necesario)

---

## 1. Cómo iniciar, detener y reiniciar los servicios

Ejecuta todos los comandos desde la raíz del proyecto (ejemplo `/opt/pension-miriam`) indicando siempre `-f infra/docker-compose.yml`:

```bash
# Ver estado de todos los contenedores
docker compose -f infra/docker-compose.yml ps

# Iniciar todos los servicios en segundo plano
docker compose -f infra/docker-compose.yml up -d

# Detener todos los servicios (conserva los datos en los volúmenes pg_data y caddy_data)
docker compose -f infra/docker-compose.yml down

# Reiniciar un servicio puntual sin afectar el resto (ej. caddy o powersync)
docker compose -f infra/docker-compose.yml restart caddy
```

> **Advertencia:** nunca ejecutes `docker compose down -v` en producción; el flag `-v` **elimina el volumen `pg_data`** con toda la base de datos.  
> **En instalación local Windows/Linux:** utiliza `instalacion\levantar.bat` / `detener.bat` / `estado.bat` (o sus equivalentes `.sh` en `instalacion/scripts/`).

---

## 2. Cómo actualizar el sistema

Realiza las actualizaciones fuera de horario punta (recomendado: madrugada, 03:00–05:00 hora Santiago) y **siempre después de un respaldo verificado**:

1. **Generar respaldo preventivo:**
   ```bash
   bash instalacion/scripts/respaldar.sh --cifrar
   ```
2. **Obtener la nueva versión** (descomprimiendo el nuevo paquete o con `git pull` si opera sobre repositorio Git):
   ```bash
   git pull origin main
   ```
3. **Recompilar la PWA** (si hubo cambios en `app/`):
   ```bash
   cd app && npm ci && npm run build && cd ..
   ```
4. **Aplicar nuevas migraciones y recrear contenedores modificados:**
   ```bash
   docker compose -f infra/docker-compose.yml up -d --build
   ```
   El contenedor efímero `migrate` detecta y aplica automáticamente solo las migraciones nuevas registradas en `db/migrations/` que aún no estén en `public.schema_migrations`.
5. **Verificar estado:**
   ```bash
   docker compose -f infra/docker-compose.yml ps -a
   curl -I https://<TU_DOMINIO>
   ```

---

## 3. Cómo realizar respaldos (automáticos y manuales)

El sistema implementa respaldos diarios cifrados y verificados mediante el contenedor `respaldo` ([`infra/respaldo/respaldo-diario.sh`](../../infra/respaldo/respaldo-diario.sh), [`infra/respaldo/README.md`](../../infra/respaldo/README.md)).

### 3.1 Configurar cifrado obligatorio con `age` (una sola vez, fuera del servidor)

En un computador seguro (nunca guardes la clave privada dentro del servidor):

```bash
age-keygen -o clave-privada-age.txt
```

1. Copia la línea pública (`age1...`) en `infra/.env` → `RESPALDO_CLAVE_PUBLICA_AGE=age1...`.
2. Mantén `RESPALDO_PERMITIR_SIN_CIFRAR=0`. Si falta la clave, el contenedor falla deliberadamente y registra el error en `public.respaldo_ejecucion` para evitar guardar datos personales en claro.
3. Guarda `clave-privada-age.txt` en **al menos dos lugares físicos/digitales seguros fuera del servidor** (gestor de contraseñas y pendrive cifrado). **Sin la clave privada es matemáticamente imposible descifrar un `.dump.age`.**

### 3.2 Configurar copia externa a Google Drive con `rclone`

1. En un equipo con navegador, instala `rclone` y ejecuta `rclone config` para crear un remoto `gdrive` de tipo `drive`.
2. Copia `rclone.conf` al servidor fuera del repositorio:
   ```bash
   sudo mkdir -p /etc/pension-miriam
   sudo cp rclone.conf /etc/pension-miriam/rclone.conf
   sudo chmod 600 /etc/pension-miriam/rclone.conf
   ```
3. Configura en `infra/.env`:
   ```env
   RCLONE_REMOTO=gdrive:pension-miriam-respaldos
   RCLONE_CONFIG_HOST=/etc/pension-miriam/rclone.conf
   ```
4. Reinicia el servicio `respaldo` y valida la conexión remota de inmediato:
   ```bash
   docker compose -f infra/docker-compose.yml up -d respaldo
   docker compose -f infra/docker-compose.yml run --rm respaldo --probar-copia-externa
   ```

### 3.3 Respaldo diario automático y respaldo manual bajo demanda

- **Automático:** corre todos los días a las **`02:30` (`America/Santiago`)**, genera el dump con `pg_dump -Fc`, verifica su integridad, lo cifra con `age`, lo copia a `instalacion/respaldos/`, sube la copia externa vía `rclone`, depura archivos con más de `14` días y registra el resultado en `public.respaldo_ejecucion`.
- **Manual bajo demanda:**
  ```bash
  bash instalacion/scripts/respaldar.sh --cifrar
  ```
- **Verificar historial de respaldos en PostgreSQL:**
  ```bash
  docker compose -f infra/docker-compose.yml exec -T postgres \
    psql -U supabase_admin -d postgres -c \
    "SELECT iniciado_en, estado, cifrado, copia_externa, archivo, mensaje_error
     FROM public.respaldo_ejecucion
     ORDER BY iniciado_en DESC LIMIT 10;"
  ```

---

## 4. Cómo restaurar la base de datos

> **Advertencia:** restaurar reemplaza **todos** los datos actuales por los del respaldo elegido. Haz una copia preventiva del estado actual antes si es posible.

### 4.1 Restauración con el script oficial (`instalacion/scripts/restaurar.sh`)

Ten disponible `clave-privada-age.txt` (para `.dump.age`) o `RESPALDO_CLAVE` (para `.dump.enc`):

```bash
bash instalacion/scripts/restaurar.sh instalacion/respaldos/<respaldo-YYYYMMDD-HHMMSS.dump.age>
```

Qué hace el script automáticamente:
1. Descifra el respaldo a un archivo temporal.
2. Detiene `gotrue`, `postgrest`, `powersync` y `caddy` para evitar escrituras concurrentes.
3. Ejecuta `pg_restore` contra `postgres`.
4. Repara propietarios de esquemas/objetos con [`instalacion/scripts/comun/reparar-propietarios.sql`](../../instalacion/scripts/comun/reparar-propietarios.sql).
5. Vuelve a levantar todos los servicios.

### 4.2 Salida esperada y avisos benignos de `pg_restore`

Durante la restauración sobre la imagen `supabase/postgres:15.8.1.049`, `pg_restore` suele reportar **avisos benignos** sobre objetos internos preexistentes del esquema `vault` o roles del sistema de Supabase (ej. `role "supabase_admin" already exists`, errores de permisos en `vault`). **Esto es normal** siempre que:
1. La aplicación abra correctamente tras reiniciar los servicios.
2. El conteo de filas de tablas críticas (`habitacion`, `consumo`, `empresa`, `usuario`) coincida con lo esperado:
   ```bash
   docker compose -f infra/docker-compose.yml exec -T postgres \
     psql -U supabase_admin -d postgres -c \
     "SELECT 'usuario' AS t, count(*) FROM public.usuario
      UNION ALL SELECT 'habitacion', count(*) FROM public.habitacion
      UNION ALL SELECT 'consumo', count(*) FROM public.consumo
      UNION ALL SELECT 'empresa', count(*) FROM public.empresa;"
   ```

---

## 5. Cómo consultar los logs

Revisa siempre los logs en orden de dependencia (`postgres` → `gotrue` → `postgrest` → `powersync` → `mailer` → `caddy` → `respaldo`):

```bash
# Últimas 100 líneas de un servicio específico
docker compose -f infra/docker-compose.yml logs --tail 100 postgres
docker compose -f infra/docker-compose.yml logs --tail 100 powersync
docker compose -f infra/docker-compose.yml logs --tail 100 caddy
docker compose -f infra/docker-compose.yml logs --tail 100 respaldo

# Seguir logs en tiempo real de todos los servicios
docker compose -f infra/docker-compose.yml logs -f --tail 50
```

En instalaciones locales con los scripts de `instalacion/`, cada ejecución deja también un archivo fechado en `instalacion/logs/`.

---

## 6. Cómo monitorear CPU, RAM y almacenamiento

En un Droplet de 1 vCPU / 1 GiB RAM + 2 GB swap, revisa periódicamente estos 4 indicadores:

```bash
# 1. Consumo de CPU y RAM por contenedor
docker stats --no-stream

# 2. Memoria física y uso de swap del servidor
free -h && swapon --show

# 3. Espacio disponible en disco y tamaño de volúmenes Docker
df -h /
docker system df

# 4. Detectar si algún contenedor sufrió OOMKilled (falta de memoria)
docker inspect --format '{{.Name}}: OOMKilled={{.State.OOMKilled}} Restarts={{.RestartCount}}' \
  $(docker compose -f infra/docker-compose.yml ps -q)
```

### Umbrales recomendados de alerta
- **Disco (`/`):** actuar si supera **80%** (limpiar imágenes antiguas con `docker image prune -f` y verificar retención de `instalacion/respaldos/`).
- **Swap usada:** si supera **1 GB** de forma sostenida o aparece `OOMKilled=true`, planificar escalamiento de RAM (sección 8).
- **DigitalOcean Monitoring:** activar alertas nativas de CPU > 85% por 10 min, Memoria > 85% y Disco > 80%.

---

## 7. Solución de errores frecuentes

| Síntoma | Causa probable | Diagnóstico y solución |
|---|---|---|
| **La PWA muestra "Sin red" con internet funcionando** | Servicio `caddy` o `powersync` detenido, o certificado vencido. | Revisar `docker compose -f infra/docker-compose.yml ps` y `logs caddy powersync`. Reiniciar el servicio afectado. |
| **Error `Operación rechazada` en celular** | Conflicto offline (doble reserva `23P01`, plato estándar duplicado `23505`) o bloqueo RLS (cuenta sin permisos o desactivada). | Revisar el detalle en pantalla; si es por cuenta desactivada, verificar `activa` en `public.usuario`. |
| **Usuaria olvidó su contraseña (y no hay Resend configurado)** | No existe SMTP; el reset manual se realiza vía script/SQL. | Ejecutar `bash instalacion/scripts/clave-nueva.sh` (o actualizar en GoTrue vía SQL/API admin) asignando una clave >= 12 caracteres no presente en `contrasena_filtrada`. |
| **Respaldo diario fallido en `respaldo_ejecucion`** | Falta `RESPALDO_CLAVE_PUBLICA_AGE` / `RESPALDO_CLAVE` con `RESPALDO_PERMITIR_SIN_CIFRAR=0`, o token OAuth expirado en `rclone.conf`. | Consultar `mensaje_error` en `public.respaldo_ejecucion` y `logs respaldo`; reconfigurar clave o renovar `rclone.conf`. |
| **Caddy no emite certificado HTTPS** | DNS no apunta al servidor, puertos `80`/`443` bloqueados por firewall o `CADDY_TLS_SNIPPET` quedó en `tls-local.caddy`. | Verificar `dig +short <dominio>`, firewall (puertos 80/443) y fijar `CADDY_TLS_SNIPPET=tls-ninguno.caddy` en `infra/.env`. |
| **Contenedor reiniciando constantemente (`OOMKilled=true`)** | Pico de memoria en `postgres` o `powersync` sin swap activo. | Verificar `swapon --show` (crear swap de 2 GB si falta) o escalar el Droplet a 2 GiB RAM. |
| **Desfase de fecha en conciliación o consumos** | No debería ocurrir en BD (`app.fecha_santiago()`), pero puede verse si el reloj del celular está mal ajustado. | Activar fecha y hora automáticas en el celular (`America/Santiago`). |

---

## 8. Cómo escalar el servidor si fuera necesario

La arquitectura en contenedores permite escalar verticalmente sin cambios de código:

1. **Cuándo escalar:** crecimiento sobre ~30–40 habitaciones o > 5 dispositivos simultáneos, uso sostenido de swap > 1 GB o latencia en reportes.
2. **Procedimiento en DigitalOcean (ejemplo 1 vCPU / 1 GiB → 2 vCPU / 2 GiB):**
   - Genera un respaldo cifrado previo (`bash instalacion/scripts/respaldar.sh --cifrar`).
   - Detén limpiamente el stack: `docker compose -f infra/docker-compose.yml down`.
   - Apaga el Droplet (`sudo poweroff`), realiza **Resize** (CPU & RAM, reversible) desde el panel de DigitalOcean y vuelve a encenderlo.
3. **Ajustar techos de memoria en `infra/docker-compose.yml`** (ejemplo para 2 GiB RAM):
   - `postgres`: `420m` → `800m`
   - `powersync`: `300m` → `512m`
   - `postgrest` / `gotrue`: `100m` → `160m`
4. Levanta nuevamente: `docker compose -f infra/docker-compose.yml up -d` y verifica con `docker stats --no-stream`.
