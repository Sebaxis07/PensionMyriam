#!/usr/bin/env bash
# Levanta el sistema en este computador y abre la página en el
# navegador. Es el script del día a día: no vuelve a pedir datos, no
# genera secretos nuevos y no borra nada.
#
# Uso:
#   bash instalacion/scripts/levantar.sh                 (modo normal, https://localhost)
#   bash instalacion/scripts/levantar.sh --dev           (modo desarrollo, http://localhost:5173)
#   bash instalacion/scripts/levantar.sh --sin-navegador
#   bash instalacion/scripts/levantar.sh --solo-servicios
set -uo pipefail

MODO_DEV=0
SIN_NAVEGADOR=0
SOLO_SERVICIOS=0
for arg in "$@"; do
  case "$arg" in
    --dev) MODO_DEV=1 ;;
    --sin-navegador) SIN_NAVEGADOR=1 ;;
    --solo-servicios) SOLO_SERVICIOS=1 ;;
    *) echo "Opción no reconocida: $arg" >&2; exit 2 ;;
  esac
done

cd "$(dirname "${BASH_SOURCE[0]}")"
# shellcheck source=comun/comun.sh
source "./comun/comun.sh"
inicializar_log "levantar"

echo "========================================================================"
if [ "$MODO_DEV" -eq 1 ]; then
  echo " Pensión Señora Myriam · levantar en MODO DESARROLLO"
else
  echo " Pensión Señora Myriam · levantar el sistema"
fi
echo "========================================================================"
log_info "Registro detallado de esta ejecución: $ARCHIVO_LOG"
echo

# -----------------------------------------------------------------------
# 1) ¿Ya está instalado?
# -----------------------------------------------------------------------
if [ ! -f "$ARCHIVO_ENV_INFRA" ]; then
  log_error "Este computador todavía no tiene el sistema instalado."
  echo "  -> Ejecuta primero: bash instalacion/scripts/instalar.sh (se hace una sola vez)."
  exit 1
fi
if [ ! -f "$ARCHIVO_ENV_APP" ]; then
  log_error "Falta la configuración de la aplicación web ($ARCHIVO_ENV_APP)."
  echo "  -> Ejecuta: bash instalacion/scripts/instalar.sh (la vuelve a generar sin perder datos)."
  exit 1
fi

# Instalaciones anteriores al arreglo de HTTPS quedan al día acá, sin
# reinstalar y sin perder datos (ver migrar_configuracion_tls).
migrar_configuracion_tls

# -----------------------------------------------------------------------
# 2) Docker
# -----------------------------------------------------------------------
log_info "Paso 1 de 4 · Revisando Docker..."
verificar_docker || fallar "Sin Docker no se puede levantar el sistema."
echo

# -----------------------------------------------------------------------
# 3) Levantar los servicios
# -----------------------------------------------------------------------
log_info "Paso 2 de 4 · Levantando los servicios (base de datos, cuentas, API, sincronización, HTTPS)..."
log_info "La primera vez de cada día puede tardar un par de minutos."
compose up -d --wait --wait-timeout 300 >> "$ARCHIVO_LOG" 2>&1
if [ $? -ne 0 ]; then
  echo
  compose ps
  fallar "No todos los servicios quedaron saludables. Revisa el log y ejecuta \"bash instalacion/scripts/logs.sh\" para ver el detalle."
fi
log_ok "Servicios arriba."
echo

if [ "$SOLO_SERVICIOS" -eq 1 ]; then
  compose ps
  echo
  echo "  Dirección para abrir la aplicación: https://localhost"
  exit 0
fi

# -----------------------------------------------------------------------
# Abre una dirección en el navegador del escritorio, si hay uno.
# -----------------------------------------------------------------------
abrir_navegador() {
  local url="$1"
  [ "$SIN_NAVEGADOR" -eq 0 ] || return 0
  if existe_comando xdg-open; then
    (xdg-open "$url" >/dev/null 2>&1 &)
  elif existe_comando open; then
    (open "$url" >/dev/null 2>&1 &)
  else
    log_info "Abre esta dirección en el navegador: $url"
  fi
}

# -----------------------------------------------------------------------
# 4) Modo desarrollo: Vite con recarga en caliente
# -----------------------------------------------------------------------
if [ "$MODO_DEV" -eq 1 ]; then
  log_info "Paso 3 de 4 · Preparando el servidor de desarrollo..."
  verificar_node || fallar "Instala Node.js 20 o superior y vuelve a intentarlo."

  if [ ! -d "$DIR_APP/node_modules" ]; then
    log_info "Faltan las dependencias de la aplicación: instalándolas (puede tardar varios minutos)..."
    (cd "$DIR_APP" && npm install --no-audit --no-fund >> "$ARCHIVO_LOG" 2>&1) \
      || fallar "Falló \"npm install\". Revisa el log para el detalle."
    log_ok "Dependencias instaladas."
  fi

  echo
  echo "========================================================================"
  log_ok "Backend arriba. Iniciando el servidor de desarrollo..."
  echo
  echo "  Aplicación (recarga en caliente): http://localhost:5173"
  echo "  Backend por HTTPS:                https://localhost"
  echo
  echo "  OJO: la aplicación habla con el backend en https://localhost, así que la"
  echo "  primera vez hay que abrir https://localhost en el navegador y aceptar el"
  echo "  aviso de certificado; si no, el inicio de sesión falla sin mensaje claro"
  echo "  (ver INSTALACION_LOCAL.md)."
  echo
  echo "  Para detener el servidor de desarrollo: Ctrl + C en esta terminal."
  echo "  (los servicios de Docker siguen corriendo; se apagan con detener.sh)"
  echo "========================================================================"
  echo

  abrir_navegador "http://localhost:5173"
  cd "$DIR_APP"
  # En primer plano a propósito: la terminal queda ocupada mostrando el
  # servidor de Vite, y Ctrl+C lo detiene.
  exec npm run dev -- --host
fi

# -----------------------------------------------------------------------
# 5) Modo normal: asegurar que la app esté compilada (Caddy sirve app/dist)
# -----------------------------------------------------------------------
log_info "Paso 3 de 4 · Revisando la aplicación web compilada..."
if [ ! -f "$DIR_APP/dist/index.html" ]; then
  log_aviso "No hay una versión compilada de la aplicación (app/dist): se compila ahora."
  verificar_node || fallar "Instala Node.js 20 o superior y vuelve a intentarlo."
  (
    cd "$DIR_APP"
    npm install --no-audit --no-fund >> "$ARCHIVO_LOG" 2>&1 || exit 1
    npm run build >> "$ARCHIVO_LOG" 2>&1 || exit 1
  ) || fallar "Falló la compilación de la aplicación web. Revisa el log para el detalle."
  log_ok "Aplicación compilada en app/dist."
else
  log_ok "La aplicación ya está compilada."
fi
echo

# -----------------------------------------------------------------------
# 6) ¿Responde la página?
# -----------------------------------------------------------------------
log_info "Paso 4 de 4 · Comprobando que la página responda..."
RESPONDE=0
if existe_comando curl; then
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    # -k porque el certificado lo firma la CA interna de Caddy, no una
    # autoridad pública.
    if [ "$(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 https://localhost)" = "200" ]; then
      RESPONDE=1; break
    fi
    sleep 3
  done
else
  log_aviso "No está instalado \"curl\": no se pudo comprobar solo. Abre https://localhost a mano."
  RESPONDE=1
fi

if [ "$RESPONDE" -eq 1 ]; then
  log_ok "La página responde en https://localhost"
else
  log_aviso "La página todavía no responde. Suele ser que los servicios están terminando de arrancar: espera un minuto y abre https://localhost a mano. Si sigue igual, ejecuta estado.sh y logs.sh."
fi
echo

# -----------------------------------------------------------------------
# 7) Resumen (incluida la dirección para los celulares en la misma Wi-Fi)
# -----------------------------------------------------------------------
echo "========================================================================"
log_ok "Sistema levantado."
echo
echo "  En este computador:  https://localhost"

IPS_LAN=""
if existe_comando hostname && hostname -I >/dev/null 2>&1; then
  IPS_LAN="$(hostname -I 2>/dev/null)"
elif existe_comando ip; then
  IPS_LAN="$(ip -4 -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | tr '\n' ' ')"
elif existe_comando ifconfig; then
  IPS_LAN="$(ifconfig 2>/dev/null | awk '/inet /{print $2}' | grep -v '^127\.' | tr '\n' ' ')"
fi
if [ -n "${IPS_LAN// /}" ]; then
  echo
  echo "  Desde los celulares conectados a la misma Wi-Fi:"
  for ip in $IPS_LAN; do echo "    https://$ip"; done
  echo "  (la primera vez el celular avisa que el certificado no es de una"
  echo "   autoridad conocida: es esperado. Para que no vuelva a avisar, instala"
  echo "   instalacion/certificado-raiz-caddy.crt en el celular — ver"
  echo "   INSTALACION_LOCAL.md, sección 5.)"
fi
echo
echo "  Para apagar el sistema:   bash instalacion/scripts/detener.sh"
echo "  Para ver si está arriba:  bash instalacion/scripts/estado.sh"
echo "========================================================================"

abrir_navegador "https://localhost"
