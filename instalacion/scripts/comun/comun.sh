#!/usr/bin/env bash
# Funciones compartidas por los scripts .sh de /instalacion (Linux y
# macOS). No se ejecuta solo: cada script hace `source` de este archivo.
# Idempotente por diseño: ninguna función de aquí abajo debe romper nada
# si se llama más de una vez.

set -uo pipefail

# ---------------------------------------------------------------------
# Rutas base
# ---------------------------------------------------------------------
# Este archivo vive en instalacion/scripts/comun/comun.sh -> la raíz del
# repositorio queda 3 niveles arriba.
RAIZ_PROYECTO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
DIR_INSTALACION="$RAIZ_PROYECTO/instalacion"
DIR_INFRA="$RAIZ_PROYECTO/infra"
DIR_APP="$RAIZ_PROYECTO/app"
DIR_DB="$RAIZ_PROYECTO/db"
DIR_LOGS="$DIR_INSTALACION/logs"
ARCHIVO_ENV_INFRA="$DIR_INFRA/.env"
ARCHIVO_ENV_APP="$DIR_APP/.env"

mkdir -p "$DIR_LOGS"

# ---------------------------------------------------------------------
# Colores (se desactivan solos si la salida no es una terminal)
# ---------------------------------------------------------------------
if [ -t 1 ]; then
  C_ROJO='\033[0;31m'; C_VERDE='\033[0;32m'; C_AMARILLO='\033[0;33m'
  C_AZUL='\033[0;34m'; C_RESET='\033[0m'
else
  C_ROJO=''; C_VERDE=''; C_AMARILLO=''; C_AZUL=''; C_RESET=''
fi

# ---------------------------------------------------------------------
# Log: cada script llama a inicializar_log "nombre-script" una vez.
# ---------------------------------------------------------------------
ARCHIVO_LOG=""
inicializar_log() {
  local nombre="${1:-instalador}"
  ARCHIVO_LOG="$DIR_LOGS/${nombre}-$(fecha_archivo).log"
  : > "$ARCHIVO_LOG"
}

fecha_archivo() { date +"%Y%m%d-%H%M%S"; }
fecha_legible() { date +"%Y-%m-%d %H:%M:%S"; }

_log_linea() {
  local nivel="$1"; shift
  local msg="$*"
  if [ -n "$ARCHIVO_LOG" ]; then
    echo "[$(fecha_legible)] [$nivel] $msg" >> "$ARCHIVO_LOG"
  fi
}

log_info()  { echo -e "${C_AZUL}[INFO]${C_RESET}  $*"; _log_linea INFO "$*"; }
log_ok()    { echo -e "${C_VERDE}[OK]${C_RESET}    $*"; _log_linea OK "$*"; }
log_aviso() { echo -e "${C_AMARILLO}[AVISO]${C_RESET} $*"; _log_linea AVISO "$*"; }
log_error() { echo -e "${C_ROJO}[ERROR]${C_RESET} $*" >&2; _log_linea ERROR "$*"; }

fallar() {
  log_error "$*"
  log_error "Revisa el detalle en: $ARCHIVO_LOG"
  exit 1
}

# ---------------------------------------------------------------------
# Confirmación interactiva (S/n). Devuelve 0 si confirma, 1 si no.
# ---------------------------------------------------------------------
confirmar() {
  local mensaje="$1"
  local respuesta
  read -r -p "$mensaje [s/N]: " respuesta
  case "$respuesta" in
    s|S|si|Si|SI|y|Y|yes|Yes) return 0 ;;
    *) return 1 ;;
  esac
}

# ---------------------------------------------------------------------
# Requisitos
# ---------------------------------------------------------------------
existe_comando() { command -v "$1" >/dev/null 2>&1; }

verificar_docker() {
  if ! existe_comando docker; then
    log_error "No se encontró Docker instalado."
    echo "  -> Instala Docker (con Docker Compose incluido):"
    echo "     - Ubuntu/Debian: https://docs.docker.com/engine/install/ubuntu/"
    echo "     - macOS: instala Docker Desktop desde https://www.docker.com/products/docker-desktop/"
    echo "  Luego vuelve a ejecutar este instalador."
    return 1
  fi
  if ! docker info >/dev/null 2>&1; then
    log_error "Docker está instalado pero no responde (¿el servicio/daemon no está corriendo?)."
    echo "  -> Linux: sudo systemctl start docker"
    echo "  -> macOS: abre la aplicación Docker Desktop y espera a que diga \"Running\"."
    return 1
  fi
  if ! docker compose version >/dev/null 2>&1; then
    log_error "Docker está instalado pero falta el plugin \"docker compose\" (v2)."
    echo "  -> Instala el plugin: https://docs.docker.com/compose/install/linux/"
    return 1
  fi
  log_ok "Docker y Docker Compose disponibles."
  return 0
}

verificar_node() {
  if ! existe_comando node; then
    log_error "No se encontró Node.js instalado (se necesita para compilar la aplicación web)."
    echo "  -> Instala Node.js 20 LTS o superior: https://nodejs.org/"
    return 1
  fi
  local version_mayor
  version_mayor="$(node -v | sed 's/^v//' | cut -d. -f1)"
  if [ "$version_mayor" -lt 20 ]; then
    log_aviso "Se detectó Node.js $(node -v), se recomienda 20 o superior. Se continúa, pero si falla la compilación, actualiza Node."
  else
    log_ok "Node.js $(node -v) disponible."
  fi
  return 0
}

# Revisa si un puerto TCP del host ya está en uso. Devuelve 0 si está
# LIBRE, 1 si está ocupado (para poder usarlo en "if verificar_puerto_libre 80; then").
verificar_puerto_libre() {
  local puerto="$1"
  if existe_comando ss; then
    ! ss -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$puerto\$"
  elif existe_comando netstat; then
    ! netstat -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$puerto\$"
  elif existe_comando lsof; then
    ! lsof -iTCP -sTCP:LISTEN -P 2>/dev/null | grep -qE ":$puerto\b"
  else
    # Sin herramienta disponible para verificar: se asume libre y se
    # avisa, en vez de bloquear la instalación.
    return 0
  fi
}

verificar_puertos_requeridos() {
  local puertos=(80 443 5432 3000 8081 9999)
  local algun_ocupado=0
  for p in "${puertos[@]}"; do
    if ! verificar_puerto_libre "$p"; then
      log_error "El puerto $p ya está en uso por otro programa en este computador."
      algun_ocupado=1
    fi
  done
  if [ "$algun_ocupado" -ne 0 ]; then
    echo "  -> Cierra el programa que esté usando esos puertos (otro servidor web, otro Postgres, XAMPP, etc.)"
    echo "     y vuelve a ejecutar este instalador. En Linux/macOS puedes ver qué proceso es con:"
    echo "       sudo lsof -iTCP -sTCP:LISTEN -P | grep <puerto>"
    return 1
  fi
  log_ok "Puertos 80, 443, 5432, 3000, 8081 y 9999 libres."
  return 0
}

# ---------------------------------------------------------------------
# Secretos
# ---------------------------------------------------------------------
# Genera un secreto aleatorio en hexadecimal de la longitud pedida (en
# bytes de entropía; el string resultante tiene el doble de caracteres).
generar_secreto() {
  local bytes="${1:-24}"
  if existe_comando openssl; then
    openssl rand -hex "$bytes"
  else
    head -c "$bytes" /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

# ---------------------------------------------------------------------
# Lectura/escritura de archivos .env (formato CLAVE=valor, una por línea)
# ---------------------------------------------------------------------
env_obtener() {
  local archivo="$1" clave="$2"
  [ -f "$archivo" ] || return 1
  grep -E "^${clave}=" "$archivo" | tail -n1 | cut -d'=' -f2-
}

# Reemplaza el valor de CLAVE en el archivo si existe, o lo agrega si no.
env_fijar() {
  local archivo="$1" clave="$2" valor="$3"
  touch "$archivo"
  if grep -qE "^${clave}=" "$archivo"; then
    local tmp="${archivo}.tmp.$$"
    awk -v clave="$clave" -v valor="$valor" '
      BEGIN { FS="="; patron = "^" clave "=" }
      $0 ~ patron { print clave "=" valor; next }
      { print }
    ' "$archivo" > "$tmp" && mv "$tmp" "$archivo"
  else
    echo "${clave}=${valor}" >> "$archivo"
  fi
}

# ---------------------------------------------------------------------
# Configuración de TLS: pone al día una instalación anterior
# ---------------------------------------------------------------------
# Las instalaciones hechas antes del arreglo de HTTPS tienen en
# infra/.env la variable vieja CADDY_TLS_INTERNAL="tls internal", que no
# servía: con una dirección de sitio sin nombre de host (":443"), Caddy
# quedaba sin ningún nombre para el cual emitir certificado y todos los
# handshakes morían con "tlsv1 alert internal error" (la página no
# cargaba por HTTPS). Ahora el Caddyfile importa tls-local.caddy, que
# además activa certificados a demanda.
#
# Esta función deja esas instalaciones funcionando sin tener que
# reinstalar ni perder datos. Es idempotente.
migrar_configuracion_tls() {
  [ -f "$ARCHIVO_ENV_INFRA" ] || return 0
  local snippet viejo
  snippet="$(env_obtener "$ARCHIVO_ENV_INFRA" "CADDY_TLS_SNIPPET" || true)"
  [ -z "$snippet" ] || return 0
  viejo="$(env_obtener "$ARCHIVO_ENV_INFRA" "CADDY_TLS_INTERNAL" || true)"
  [ -n "$viejo" ] || return 0
  env_fijar "$ARCHIVO_ENV_INFRA" "CADDY_TLS_SNIPPET" "tls-local.caddy"
  log_aviso "Se actualizó la configuración de HTTPS de esta instalación (CADDY_TLS_SNIPPET). No se perdió ningún dato."
}

# ---------------------------------------------------------------------
# Docker Compose (helpers con el archivo correcto siempre)
# ---------------------------------------------------------------------
compose() {
  (cd "$DIR_INFRA" && docker compose --env-file "$ARCHIVO_ENV_INFRA" "$@")
}

# ¿Ya hay contenedores de ESTA instalación corriendo? Sirve para no
# confundir "el puerto 443 está ocupado por otro programa" con "el puerto
# 443 lo está usando este mismo sistema, que ya está levantado".
hay_servicios_corriendo() {
  [ -f "$ARCHIVO_ENV_INFRA" ] || return 1
  local ids
  ids="$(compose ps -q 2>/dev/null | tr -d '[:space:]')"
  [ -n "$ids" ]
}

esperar_salida_exitosa() {
  local servicio="$1" intentos="${2:-60}"
  local i codigo
  for ((i = 1; i <= intentos; i++)); do
    codigo="$(compose ps -a --format '{{.Service}} {{.ExitCode}} {{.State}}' 2>/dev/null | awk -v s="$servicio" '$1==s {print $2, $3}')"
    if [ -n "$codigo" ] && echo "$codigo" | grep -q "exited"; then
      if echo "$codigo" | awk '{exit ($1==0)?0:1}'; then
        return 0
      else
        return 1
      fi
    fi
    sleep 2
  done
  return 1
}
