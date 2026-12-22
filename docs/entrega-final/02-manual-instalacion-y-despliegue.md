# 02 — Manual de Instalación y Despliegue

**Sistema de Gestión — Pensión Señora Myriam (Paposo)**  
**Versión:** `v1.0.0`  
**Dirigido a:** Administrador de sistemas o técnico encargado del despliegue desde el ZIP de entrega  
**Objetivo:** Permitir que cualquier profesional informático instale, configure y verifique el sistema completo desde un ZIP limpio, sin depender del equipo desarrollador.

---

## Índice

1. [Requisitos mínimos del servidor](#1-requisitos-mínimos-del-servidor)
2. [Instalación de Docker, Docker Compose y Node.js](#2-instalación-de-docker-docker-compose-y-nodejs)
3. [Preparación del ZIP y compilación de la PWA](#3-preparación-del-zip-y-compilación-de-la-pwa)
4. [Configuración de variables de entorno](#4-configuración-de-variables-de-entorno)
5. [Configuración del dominio y HTTPS](#5-configuración-del-dominio-y-https)
6. [Configuración del Cloud Firewall y UFW](#6-configuración-del-cloud-firewall-y-ufw)
7. [Despliegue del stack y creación de la primera cuenta administrativa](#7-despliegue-del-stack-y-creación-de-la-primera-cuenta-administrativa)
8. [Verificación del funcionamiento](#8-verificación-del-funcionamiento)
9. [Alternativa: instalación local en computador (sin servidor en la nube)](#9-alternativa-instalación-local-en-computador-sin-servidor-en-la-nube)
10. [Guía de simulación del Droplet en máquina virtual (Ubuntu Server 24.04)](#10-guía-de-simulación-del-droplet-en-máquina-virtual-ubuntu-server-2404)

---

## 1. Requisitos mínimos del servidor

El sistema está dimensionado para ejecutarse en un servidor Linux de bajos recursos gracias a los límites de memoria definidos en [`infra/docker-compose.yml`](../../infra/docker-compose.yml):

| Recurso | Mínimo recomendado (producción) | Notas |
|---|---|---|
| **Sistema operativo** | Ubuntu 24.04 LTS (64 bits) | Probado también en Ubuntu 22.04 y Windows 10/11 con WSL2. |
| **CPU** | 1 vCPU | Ej. DigitalOcean Basic Droplet (NYC3 o región cercana). |
| **Memoria RAM** | 1 GiB RAM física + **2 GB Swap** | Consumo medido en reposo: ~302 MiB entre servicios base. Suma real de techos de contenedores: **1.114 MiB** (`postgres` 420m, `powersync` 300m, `gotrue` 100m, `postgrest` 100m, `respaldo` 80m, `mailer` 64m, `caddy` 50m), por lo que el swap de 2 GB es obligatorio. |
| **Almacenamiento** | 25 GB SSD | Para imágenes Docker, volumen PostgreSQL, build PWA y retención de 14 días de respaldos cifrados. |
| **Red / Puertos** | TCP `80`, `443` (públicos) y `22` (SSH restringido) | Los puertos internos (`5432`, `3000`, `9999`, `8081`) enlazan solo a `127.0.0.1`. |
| **Dominio DNS** | 1 dominio o subdominio propio | Requerido para emisión automática de certificados TLS Let's Encrypt vía Caddy. |

### Crear archivo Swap de 2 GB (obligatorio en servidores de 1 GiB RAM)

Conectado por SSH como `root` o con `sudo`:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

---

## 2. Instalación de Docker, Docker Compose y Node.js

### 2.1 Docker Engine y Docker Compose v2 (Ubuntu 24.04)

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg unzip

sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
```

Cierra y vuelve a abrir la sesión SSH para aplicar el grupo `docker`, y verifica:

```bash
docker --version
docker compose version
```

### 2.2 Node.js 20+ LTS y herramientas de compilación nativa (Ubuntu 24.04)

En una instalación limpia de Ubuntu Server 24.04 no vienen preinstaladas las herramientas de compilación C/C++ (`make`, `gcc`, `g++`). Se requieren porque `npm install` / `npm ci` compila dependencias nativas de Node.js (como `better-sqlite3` mediante `node-gyp`) cuando no existe binario precompilado para la versión exacta de Node.js instalada:

```bash
sudo apt-get update
sudo apt-get install -y build-essential python3
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v     # >= v20.x (compatible también con Node 22 LTS)
npm -v
make --version && gcc --version && g++ --version && python3 --version
```

> **Nota:** `instalacion/scripts/instalar.sh` verifica automáticamente `docker`, `docker compose`, `node`, `npm`, `make`, `gcc`, `g++` y `python3` en el **Paso 1** y se detiene antes de compilar si falta cualquiera de ellos.

---

## 3. Preparación del ZIP y compilación de la PWA

Descomprime el archivo ZIP entregado en una ruta limpia sin espacios ni tildes (ejemplo: `/opt/pension-miriam`):

```bash
sudo mkdir -p /opt/pension-miriam
sudo chown "$USER":"$USER" /opt/pension-miriam
unzip pension-miriam-v1.0.0.zip -d /opt/pension-miriam
cd /opt/pension-miriam
```

> **Importante:** antes de compilar `app/dist`, completa la sección 4 para que `app/.env` tenga la clave pública `VITE_SUPABASE_ANON_KEY` firmada con tu `JWT_SECRET` de producción.

Una vez configurado `app/.env`, compila la aplicación web progresiva:

```bash
cd /opt/pension-miriam/app
npm ci
npm run build
```

Esto genera la carpeta `app/dist/`, que Caddy monta en modo solo lectura (`/srv/app`).

---

## 4. Configuración de variables de entorno

El sistema utiliza **dos archivos `.env`** que nunca deben subirse a repositorios públicos ni compartirse en texto plano:

1. `infra/.env` (backend, base de datos, Caddy, correo y respaldos) — plantilla en [`infra/.env.example`](../../infra/.env.example).
2. `app/.env` (clave pública `anon` y contacto de soporte embebidos al compilar la PWA) — plantilla en [`app/.env.example`](../../app/.env.example).

### 4.1 Generar secretos criptográficos aleatorios

Ejecuta en el servidor para generar contraseñas seguras (sin caracteres problemáticos para URIs):

```bash
openssl rand -hex 24   # usar para POSTGRES_PASSWORD
openssl rand -hex 32   # usar para JWT_SECRET (mínimo 32 caracteres)
openssl rand -hex 24   # usar para AUTH_DB_PASSWORD
openssl rand -hex 24   # usar para AUTHENTICATOR_DB_PASSWORD
openssl rand -hex 24   # usar para POWERSYNC_DB_PASSWORD
```

### 4.2 Configurar `infra/.env`

Copia la plantilla y edita los valores:

```bash
cp infra/.env.example infra/.env
chmod 600 infra/.env
nano infra/.env
```

Tabla completa de variables de `infra/.env`:

| Variable | Obligatoria | Descripción y valor en producción |
|---|---|---|
| `POSTGRES_PASSWORD` | Sí | Contraseña del superusuario `supabase_admin` / `postgres` (aleatoria). |
| `JWT_SECRET` | Sí | Secreto HS256 compartido por GoTrue, PostgREST, PowerSync y Mailer (>= 32 caracteres). |
| `SITE_URL` | Sí | URL pública completa con HTTPS, sin barra final (ej. `https://pensionmiriam.cl`). |
| `SITE_DOMAIN` | Sí | Nombre de dominio público para Caddy (ej. `pensionmiriam.cl`). |
| `AUTH_DB_PASSWORD` | Sí | Contraseña del rol interno `supabase_auth_admin` (rotada por `fijar-secretos`). |
| `AUTHENTICATOR_DB_PASSWORD` | Sí | Contraseña del rol interno `authenticator` (PostgREST). |
| `POWERSYNC_DB_PASSWORD` | Sí | Contraseña del rol interno `powersync_replication`. |
| `CADDY_TLS_SNIPPET` | Sí | En producción con dominio real usar **`tls-ninguno.caddy`** (Caddy gestiona Let's Encrypt automáticamente al detectar un dominio real en `SITE_DOMAIN`). En red local sin dominio usar `tls-local.caddy`. |
| `RESEND_API_KEY` | Opcional | Clave API de Resend para restablecimiento de contraseña por correo. Si se omite, el cambio de clave se realiza vía script/SSH. |
| `RESEND_FROM` | Opcional | Remitente verificado en Resend (ej. `Pensión Señora Myriam <no-responder@pensionmiriam.cl>`). |
| `RESPALDO_HORA` | No | Hora diaria del respaldo automático (por defecto `02:30`). |
| `RESPALDO_ZONA` | No | Zona horaria del respaldo (por defecto `America/Santiago`). |
| `RESPALDO_DIAS_RETENCION` | No | Días de retención local de respaldos (por defecto `14`). |
| `RESPALDO_PERMITIR_SIN_CIFRAR` | Sí | Mantener en **`0`** (cifrado obligatorio por defecto). |
| `RESPALDO_CLAVE_PUBLICA_AGE` | Sí* | Clave pública `age1...` generada fuera del servidor (recomendado; ver Manual de Mantenimiento §3). |
| `RESPALDO_CLAVE` | Alt.* | Alternativa OpenSSL si no se usa `age` (dejar vacía si se usa `RESPALDO_CLAVE_PUBLICA_AGE`). |
| `RCLONE_REMOTO` | Recomendada | Destino externo `rclone` (ej. `gdrive:pension-miriam-respaldos`). |
| `RCLONE_CONFIG_HOST` | Recomendada | Ruta en el host al archivo `rclone.conf` con `chmod 600` (ej. `/etc/pension-miriam/rclone.conf`). |
| `RESPALDO_AL_INICIAR` | No | `0` en operación normal (`1` solo para probar respaldo inmediato al arrancar). |

*\*Al menos una de `RESPALDO_CLAVE_PUBLICA_AGE` o `RESPALDO_CLAVE` debe definirse cuando `RESPALDO_PERMITIR_SIN_CIFRAR=0`.*

### 4.3 Generar `VITE_SUPABASE_ANON_KEY` y configurar `app/.env`

El repositorio incluye [`instalacion/scripts/comun/generar-jwt.cjs`](../../instalacion/scripts/comun/generar-jwt.cjs) para firmar el token `anon` con tu `JWT_SECRET` real:

```bash
# Reemplaza <TU_JWT_SECRET> por el valor exacto de infra/.env
node instalacion/scripts/comun/generar-jwt.cjs "<TU_JWT_SECRET>"
```

Copia `app/.env.example` a `app/.env` y completa:

```env
VITE_SUPABASE_URL=https://pensionmiriam.cl
VITE_SUPABASE_ANON_KEY=<JWT_ANON_GENERADO>
VITE_POWERSYNC_URL=https://pensionmiriam.cl/sync
VITE_CONTACTO_SOPORTE=<Nombre y teléfono del administrador técnico designado por la clienta>
```

> **Nota técnica (`app/src/lib/env.ts`):** cuando la PWA se abre desde un dominio real (fuera de `localhost`), `SUPABASE_URL` y `POWERSYNC_URL` toman automáticamente `window.location.origin` y `${window.location.origin}/sync`. Sin embargo, `VITE_SUPABASE_ANON_KEY` y `VITE_CONTACTO_SOPORTE` **deben** estar definidos antes de ejecutar `npm run build`.

---

## 5. Configuración del dominio y HTTPS

1. En tu proveedor DNS (NIC Chile, Cloudflare, Namecheap, DigitalOcean DNS, etc.), crea un registro **`A`**:
   - **Host / Nombre:** `@` (o el subdominio elegido, ej. `app`)
   - **Valor:** `<IP_PUBLICA_DEL_SERVIDOR>`
   - **TTL:** `300` segundos (para propagación rápida).
2. Verifica propagación DNS desde tu computador:
   ```bash
   dig +short pensionmiriam.cl A
   ```
3. En `infra/.env`, confirma:
   ```env
   SITE_URL=https://pensionmiriam.cl
   SITE_DOMAIN=pensionmiriam.cl
   CADDY_TLS_SNIPPET=tls-ninguno.caddy
   ```
4. **Certificado TLS automático:** al recibir un dominio válido en `SITE_DOMAIN` y tener los puertos `80` y `443` abiertos, **Caddy 2.8** solicita y renueva automáticamente el certificado Let's Encrypt, redirige HTTP → HTTPS y aplica las cabeceras de seguridad configuradas en [`infra/Caddyfile`](../../infra/Caddyfile) (`Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`).

> **Importante:** en producción, **no** montes `infra/docker-compose.override.yml` (ese archivo existe únicamente para desarrollo local cuando el puerto 5432 ya está ocupado). Usa siempre `-f infra/docker-compose.yml` explícitamente.

---

## 6. Configuración del Cloud Firewall y UFW

El repositorio incluye la política de cortafuegos lista para aplicar en [`infra/firewall/`](../../infra/firewall/README.md):

| Puerto | Protocolo | Origen permitido | Uso |
|---|---|---|---|
| `80` | TCP | `0.0.0.0/0` y `::/0` | Redirección HTTP y reto ACME de Caddy |
| `443` | TCP | `0.0.0.0/0` y `::/0` | HTTPS (PWA, GoTrue, PostgREST, PowerSync, Mailer) |
| `22` | TCP | Solo `<IP_ADMIN_SSH>/32` | Administración SSH restringida |
| `5432`, `3000`, `9999`, `8081` | TCP | **Cerrados** (solo `127.0.0.1`) | Servicios internos no expuestos a Internet |

### 6.1 Aplicar Cloud Firewall en DigitalOcean (desde tu equipo con `doctl`)

```bash
doctl auth init
doctl compute droplet list   # obtener DROPLET_ID
curl -s https://ifconfig.me  # obtener tu IP pública (agregar /32)

DROPLET_ID=<ID_DROPLET> IP_ADMIN_SSH=<TU_IP>/32 bash infra/firewall/aplicar-cloud-firewall.sh
```

### 6.2 Aplicar respaldo local con UFW dentro del Droplet

```bash
sudo IP_ADMIN_SSH=<TU_IP>/32 bash infra/firewall/configurar-ufw.sh
sudo ufw status verbose
```

### 6.3 Comprobar cierre de puertos desde fuera del servidor

```bash
curl -I https://pensionmiriam.cl
nc -zv -w 3 <IP_DEL_SERVIDOR> 5432   # debe fallar / timeout
nc -zv -w 3 <IP_DEL_SERVIDOR> 3000   # debe fallar / timeout
nc -zv -w 3 <IP_DEL_SERVIDOR> 9999   # debe fallar / timeout
nc -zv -w 3 <IP_DEL_SERVIDOR> 8081   # debe fallar / timeout
```

---

## 7. Despliegue del stack y creación de la primera cuenta administrativa

### 7.1 Levantar todos los servicios

Desde la raíz del proyecto (`/opt/pension-miriam`):

```bash
docker compose -f infra/docker-compose.yml up -d --build
```

Secuencia automática al iniciar:
1. `postgres` arranca con `wal_level=logical` y `pg_cron` hasta estado `healthy`.
2. `migrate` aplica los **51 archivos de migración** (`db/migrations/0001_init.sql` a `0050_quitar_referencia_venta_particular.sql`, con prefijo `0029` compartido entre `0029_camas_segun_capacidad.sql` y `0029_indice_consumo_corregido.sql`) en orden y registra cada uno en `public.schema_migrations`.
3. `fijar-secretos` aplica las contraseñas de `infra/.env` a los roles `authenticator`, `supabase_auth_admin` y `powersync_replication`.
4. Arrancan `gotrue`, `postgrest`, `powersync`, `mailer`, `caddy` y `respaldo`.

Verifica que `migrate` y `fijar-secretos` terminaron con código `0` y los 7 servicios permanentes están `Up`:

```bash
docker compose -f infra/docker-compose.yml ps -a
```

### 7.2 Crear las dos cuentas de administradora

El autorregistro está desactivado (`GOTRUE_DISABLE_SIGNUP=true`). La primera cuenta con rol `administradora` se crea directamente invocando la función protegida `public.crear_cuenta_usuario(...)` desde PostgreSQL en modo mantenimiento (sesión `supabase_admin` sin JWT), la cual valida la longitud mínima de **12 caracteres** y rechaza contraseñas filtradas (`public.contrasena_filtrada`):

```bash
docker compose -f infra/docker-compose.yml exec -T postgres \
  psql -U supabase_admin -d postgres -c \
  "SELECT public.crear_cuenta_usuario(
     'maria@pensionmiriam.cl',
     'ReemplazaPorClaveSegura2026!',
     'María (Administradora)',
     'administradora'
   );"
```

La segunda cuenta, la de la señora Myriam, se crea **desde la aplicación**, sin
volver a tocar el servidor: la primera administradora entra a **Mi Perfil y
Ajustes → Cuentas del personal → Crear cuenta** y completa nombre, correo y
contraseña. No hay rol que elegir: el sistema tiene un solo rol y toda cuenta
nueva nace administradora, con el mismo acceso que la primera.

Las dos cuentas quedan así:

| | Correo | Nombre que se guarda |
|---|---|---|
| Primera, desde el servidor | el correo que use María | `María (Administradora)` |
| Segunda, desde la aplicación | el correo que use la señora Myriam | `Myriam (dueña)` |

Tres cosas que conviene saber:

- **Cada una usa su propia contraseña.** No se comparte. Cada acción queda
  registrada a nombre de la cuenta que la hizo, y eso es lo que permite saber
  después quién anotó un consumo o cerró un mes.
- **La contraseña necesita al menos 12 caracteres** y el sistema rechaza las
  conocidas, como `password1234`. Sirve bien poner tres palabras seguidas que
  se recuerden.
- **Crear una cuenta necesita Internet.** Es lo único del sistema que no
  funciona sin señal, porque la credencial la emite el servidor.

> Las contraseñas de este manual son de ejemplo. Reemplázalas antes de
> ejecutar cualquier comando y no las anotes en ningún documento que se
> comparta.

**El sistema no se queda sin administradoras.** Si alguien intenta desactivar
la última cuenta activa, la base de datos lo rechaza con el mensaje "No se
puede desactivar a la última Administradora activa"
(`public.desactivar_cuenta_usuario`, migración `0037`). Tampoco se puede
desactivar la cuenta con la que se está usando el sistema en ese momento.

---

## 8. Verificación del funcionamiento

Ejecuta este checklist completo antes de dar por terminado el despliegue:

| # | Verificación | Comando o acción | Resultado esperado |
|---|---|---|---|
| 1 | Contenedores activos | `docker compose -f infra/docker-compose.yml ps` | 7 servicios permanentes en `Up` (`postgres` `healthy`). |
| 2 | 51 migraciones aplicadas | `docker compose -f infra/docker-compose.yml exec -T postgres psql -U supabase_admin -d postgres -c "SELECT count(*) FROM public.schema_migrations;"` | `51` |
| 3 | Tareas nocturnas `pg_cron` | `... -c "SELECT jobname, schedule, active FROM cron.job;"` | 3 tareas activas (`generar_cama_noche_nocturno`, `purga-datos-ley21719`, `conciliar_dia_anterior_nocturno`). |
| 4 | HTTPS y cabeceras de seguridad | `curl -I https://pensionmiriam.cl` | `HTTP/2 200`, `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`. |
| 5 | Inicio de sesión | Abrir `https://pensionmiriam.cl` en navegador e ingresar con la cuenta Administradora. | Carga pantalla **Piezas** con indicador verde **Al día**. |
| 6 | Sincronización PowerSync | Crear una pieza o editar datos en **Mi Perfil → Negocio** y recargar la página. | El cambio persiste y sincroniza en segundos. |
| 7 | Modo offline | Activar modo avión en el celular, registrar un cambio y reconectar. | Indicador cambia a **Sin red**, guarda localmente y al reconectar sincroniza sin errores. |
| 8 | Las dos cuentas ven lo mismo | Ingresar con la segunda cuenta de administradora en otro navegador o celular. | Aparecen las mismas pestañas que en la primera, incluidas Empresas, Costos y Administración. |
| 8b | No se puede quedar sin administradoras | Intentar desactivar la única cuenta activa desde **Cuentas del personal**. | El sistema lo rechaza: "No se puede desactivar a la última Administradora activa". |
| 9 | Conexión `rclone` externa | `docker compose -f infra/docker-compose.yml run --rm respaldo --probar-copia-externa` | Mensaje `OK: conexion con destino externo ... verificada` (código `0`). Nota: esta prueba solo valida `rclone lsd` y no inserta fila en `public.respaldo_ejecucion`. |
| 10 | Consumo de memoria | `docker stats --no-stream` y `free -h` | Sin contenedores en reinicio ni `OOMKilled`. |

---

## 9. Alternativa: instalación local en computador (sin servidor en la nube)

Si el sistema se instalará temporalmente o en modo local en un computador Windows/Linux/macOS (con acceso en `https://localhost` y desde celulares en el mismo Wi-Fi mediante la CA interna de Caddy `tls-local.caddy`), el ZIP incluye instaladores automatizados en la carpeta [`instalacion/`](../../instalacion/LEEME.txt):

- **Windows:** doble clic en `instalacion\instalar.bat` (guía detallada en [`INSTALACION_LOCAL.md`](../../INSTALACION_LOCAL.md)).
- **Linux / macOS:** `bash instalacion/scripts/instalar.sh`.

> Para operación diaria desde celulares en red local, es indispensable instalar el certificado raíz `instalacion/certificado-raiz-caddy.crt` en los teléfonos para que el Service Worker (modo offline) funcione correctamente.

---

## 10. Guía de simulación del Droplet en máquina virtual (Ubuntu Server 24.04)

Para validar la factibilidad técnica del dimensionamiento propuesto para producción (**1 vCPU / 1 GiB RAM + 2 GiB Swap**) en una máquina virtual local (VirtualBox, VMware, KVM/QEMU):

### 10.1 Perfil de recursos en dos fases

| Fase | vCPU | RAM | Swap | Disco | Propósito |
|---|---:|---:|---:|---:|---|
| **1. Instalación y compilación** | 1 | **2 GiB (temporal)** | 2 GiB | 25–30 GB | Evitar presión extrema de memoria durante `npm install`, compilación nativa (`node-gyp`) y `vite build`. |
| **2. Operación y pruebas de factibilidad** | 1 | **1 GiB (objetivo)** | 2 GiB | 25–30 GB | Simular fielmente el DigitalOcean Basic Droplet de 1 vCPU / 1 GiB RAM con los 7 servicios activos. |

### 10.2 Prerrequisitos en Ubuntu Server 24.04 limpio

Antes de ejecutar el instalador, asegúrate de tener Swap de 2 GiB activo y los paquetes base instalados:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg unzip build-essential python3
```

Instala luego Docker Engine + `docker-compose-plugin` (sección 2.1) y Node.js 20+ o 22 LTS (sección 2.2).

### 10.3 Instalación y re-ejecución segura

```bash
bash instalacion/scripts/instalar.sh
```

- El **Paso 1** valida Docker, Node.js, `npm`, `make`, `gcc`, `g++`, `python3` y puertos libres **antes** de crear archivos `.env` o compilar la aplicación web.
- Si una ejecución anterior quedó parcial (por ejemplo, falló en el Paso 3 por falta de `build-essential`), basta con instalar `build-essential python3` y volver a ejecutar `bash instalacion/scripts/instalar.sh`: el script **conserva intactos** los secretos ya generados en `infra/.env` y `app/.env` y retoma desde donde quedó.

### 10.4 Cambio al perfil objetivo de 1 GiB RAM y validación

Una vez completada la instalación y compilado `app/dist`:

1. Detén los contenedores y apaga la VM:
   ```bash
   bash instalacion/scripts/detener.sh
   sudo poweroff
   ```
2. Reduce la memoria asignada a la VM a **1 GiB (1024 MiB)** manteniendo **1 vCPU** y los **2 GiB de Swap**.
3. Inicia la VM, levanta el stack y verifica estabilidad y memoria:
   ```bash
   bash instalacion/scripts/levantar.sh --sin-navegador
   free -h
   docker stats --no-stream
   docker inspect --format '{{.Name}} OOMKilled={{.State.OOMKilled}} Restarts={{.RestartCount}}' $(docker ps -q)
   ```
4. Confirma que todos los contenedores permanecen en `Up` / `healthy` con `OOMKilled=false` y que la aplicación responde en `https://localhost` (`curl -sk -o /dev/null -w '%{http_code}\n' https://localhost` → `200`).
