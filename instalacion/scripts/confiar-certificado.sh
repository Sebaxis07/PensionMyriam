#!/usr/bin/env bash
# Instala en este computador el certificado raíz que genera Caddy, para
# que el navegador deje de desconfiar de https://localhost.
#
# POR QUÉ HACE FALTA (no es solo para quitarse de encima la advertencia):
# los navegadores se NIEGAN a registrar un Service Worker cuando el
# certificado no es de confianza, incluso si la persona hizo clic en
# "Continuar de todas formas". Sin Service Worker, la aplicación deja de
# funcionar sin conexión, que es justamente lo que la pensión necesita.
# El síntoma exacto en la consola del navegador es:
#
#   Failed to register a ServiceWorker for scope ('https://localhost/')
#   with script ('https://localhost/sw.js'): An SSL certificate error
#   occurred when fetching the script.
#
# Lo que se instala es la CA local de Caddy, creada en ESTE computador y
# que solo vive acá: no es un certificado de una autoridad pública ni
# sirve para ningún otro sitio de internet.
#
# Uso:
#   bash instalacion/scripts/confiar-certificado.sh
#   bash instalacion/scripts/confiar-certificado.sh --quitar
set -uo pipefail

QUITAR=0
for arg in "$@"; do
  case "$arg" in
    --quitar) QUITAR=1 ;;
    *) echo "Opción no reconocida: $arg" >&2; exit 2 ;;
  esac
done

cd "$(dirname "${BASH_SOURCE[0]}")"
# shellcheck source=comun/comun.sh
source "./comun/comun.sh"
inicializar_log "confiar-certificado"

echo "========================================================================"
echo " Pensión Señora Myriam · certificado de confianza para https://localhost"
echo "========================================================================"
echo

ARCHIVO_CA="$DIR_INSTALACION/certificado-raiz-caddy.crt"
NOMBRE_INSTALADO="pension-myriam-caddy-raiz.crt"

# ---------------------------------------------------------------------
# Si el archivo no está (instalación vieja, o se borró), se saca del
# contenedor de Caddy, que es donde lo genera.
# ---------------------------------------------------------------------
if [ "$QUITAR" -eq 0 ] && [ ! -f "$ARCHIVO_CA" ]; then
  log_info "No está el archivo del certificado: se copia del sistema en marcha..."
  [ -f "$ARCHIVO_ENV_INFRA" ] || fallar "No se encontró $ARCHIVO_ENV_INFRA. Ejecuta primero bash instalacion/scripts/instalar.sh."
  verificar_docker || fallar "Revisa Docker e inténtalo de nuevo."
  for _ in 1 2 3 4 5; do
    compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$ARCHIVO_CA" >>"$ARCHIVO_LOG" 2>&1 && break
    sleep 2
  done
  [ -f "$ARCHIVO_CA" ] || fallar "No se pudo obtener el certificado. Levanta el sistema con bash instalacion/scripts/levantar.sh y vuelve a intentarlo."
  log_ok "Certificado copiado en: $ARCHIVO_CA"
fi
[ -f "$ARCHIVO_CA" ] || fallar "No se encontró $ARCHIVO_CA, así que no hay nada que quitar."

if existe_comando openssl; then
  echo "  Certificado: $(openssl x509 -in "$ARCHIVO_CA" -noout -subject | sed 's/^subject=//')"
  echo "  Valido hasta: $(openssl x509 -in "$ARCHIVO_CA" -noout -enddate | sed 's/^notAfter=//')"
  echo
fi

SISTEMA="$(uname -s)"

# ---------------------------------------------------------------------
# Quitar
# ---------------------------------------------------------------------
if [ "$QUITAR" -eq 1 ]; then
  case "$SISTEMA" in
    Linux)
      if [ -f "/usr/local/share/ca-certificates/$NOMBRE_INSTALADO" ]; then
        sudo rm -f "/usr/local/share/ca-certificates/$NOMBRE_INSTALADO" \
          && sudo update-ca-certificates --fresh >>"$ARCHIVO_LOG" 2>&1 \
          && log_ok "Certificado quitado del sistema."
      else
        log_info "No estaba instalado en el sistema."
      fi
      if existe_comando certutil && [ -d "$HOME/.pki/nssdb" ]; then
        certutil -d "sql:$HOME/.pki/nssdb" -D -n "Pension Myriam Caddy" >>"$ARCHIVO_LOG" 2>&1 \
          && log_ok "Certificado quitado del almacén de Chrome/Chromium."
      fi
      ;;
    Darwin)
      sudo security delete-certificate -c "Caddy Local Authority" /Library/Keychains/System.keychain >>"$ARCHIVO_LOG" 2>&1 \
        && log_ok "Certificado quitado del llavero del sistema." \
        || log_info "No estaba instalado en el llavero del sistema."
      ;;
    *)
      log_aviso "Sistema no reconocido ($SISTEMA). Quítalo a mano desde el almacén de certificados de tu sistema."
      ;;
  esac
  exit 0
fi

# ---------------------------------------------------------------------
# Instalar
# ---------------------------------------------------------------------
echo "Se va a agregar ese certificado a las autoridades de confianza de este"
echo "computador. Hace falta la contrasena de administrador (sudo)."
echo
if ! confirmar "¿Continuar?"; then
  log_info "Cancelado. Sin este paso, la aplicación no puede funcionar sin conexión."
  exit 0
fi

case "$SISTEMA" in
  Linux)
    existe_comando update-ca-certificates || fallar "No está \"update-ca-certificates\" (paquete ca-certificates). Instálalo y vuelve a intentarlo."
    sudo cp "$ARCHIVO_CA" "/usr/local/share/ca-certificates/$NOMBRE_INSTALADO" \
      || fallar "No se pudo copiar el certificado al almacén del sistema."
    sudo update-ca-certificates >>"$ARCHIVO_LOG" 2>&1 \
      || fallar "Falló update-ca-certificates. Revisa el log: $ARCHIVO_LOG"
    log_ok "Certificado instalado en el almacén del sistema."

    # Chrome y Chromium en Linux NO usan el almacén del sistema, sino su
    # propia base NSS: sin esto, el navegador sigue desconfiando y
    # negándose a registrar el Service Worker.
    if existe_comando certutil; then
      mkdir -p "$HOME/.pki/nssdb"
      if [ ! -f "$HOME/.pki/nssdb/cert9.db" ]; then
        certutil -d "sql:$HOME/.pki/nssdb" -N --empty-password >>"$ARCHIVO_LOG" 2>&1 || true
      fi
      certutil -d "sql:$HOME/.pki/nssdb" -A -t "C,," -n "Pension Myriam Caddy" -i "$ARCHIVO_CA" >>"$ARCHIVO_LOG" 2>&1 \
        && log_ok "Certificado instalado en el almacén de Chrome/Chromium." \
        || log_aviso "No se pudo instalar en el almacén de Chrome/Chromium (revisa el log)."
    else
      log_aviso "Falta \"certutil\" (paquete libnss3-tools): Chrome y Chromium usan su propio almacén y pueden seguir desconfiando. Instálalo con: sudo apt install libnss3-tools, y vuelve a ejecutar este script."
    fi
    ;;
  Darwin)
    sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain "$ARCHIVO_CA" >>"$ARCHIVO_LOG" 2>&1 \
      || fallar "No se pudo agregar el certificado al llavero del sistema. Revisa el log: $ARCHIVO_LOG"
    log_ok "Certificado instalado en el llavero del sistema."
    ;;
  *)
    fallar "Sistema no reconocido ($SISTEMA). En Windows usa instalacion\\confiar-certificado.bat."
    ;;
esac

echo
echo "========================================================================"
log_ok "Listo."
echo
echo "  AHORA: cierra TODAS las ventanas del navegador y vuelve a abrir"
echo "  https://localhost. Los navegadores recuerdan el error de certificado"
echo "  hasta que se reinician del todo, y mientras lo recuerdan siguen"
echo "  negándose a registrar el Service Worker."
echo
echo "  Si usas Firefox: tiene su propio almacén y no mira el del sistema. Hay"
echo "  que importar el mismo archivo en Ajustes -> Privacidad y seguridad ->"
echo "  Ver certificados -> Autoridades -> Importar:"
echo "    $ARCHIVO_CA"
echo
echo "  En los celulares es otro procedimiento (el mismo archivo, instalado en"
echo "  el teléfono): ver INSTALACION_LOCAL.md, sección 5."
echo "========================================================================"
