#!/usr/bin/env bash
# Punto 6 (cierre de entrega): Cloud Firewall de DigitalOcean con doctl.
#
# Politica de entrada:
#   Puerto 80 TCP (HTTP para redireccion y desafio ACME de Caddy): abierto al publico.
#   Puerto 443 TCP (HTTPS para la PWA, API y PowerSync tras Caddy): abierto al publico.
#   Puerto 22 TCP (SSH de administracion): restringido unicamente a IP_ADMIN_SSH.
#   Todo lo demas (5432, 3000, 9999, 8080, 8081): cerrado por defecto.
#
# Politica de salida:
#   TCP, UDP e ICMP salientes habilitados para actualizaciones del servidor, DNS, ACME y rclone.
#
# Variables obligatorias antes de ejecutar:
#   DROPLET_ID    identificador numerico del Droplet en DigitalOcean
#   IP_ADMIN_SSH  IP publica autorizada para SSH en formato CIDR (ejemplo: 200.50.10.20/32)
set -euo pipefail

NOMBRE_FIREWALL="${NOMBRE_FIREWALL:-pension-miriam-prod}"
DROPLET_ID="${DROPLET_ID:-}"
IP_ADMIN_SSH="${IP_ADMIN_SSH:-}"

if ! command -v doctl >/dev/null 2>&1; then
  echo "ERROR: doctl no esta instalado. Instalalo y autenticate con: doctl auth init" >&2
  exit 1
fi

if [ -z "$DROPLET_ID" ]; then
  echo "ERROR: falta definir DROPLET_ID (obtenlo con: doctl compute droplet list)." >&2
  exit 1
fi

if [ -z "$IP_ADMIN_SSH" ]; then
  echo "ERROR: falta definir IP_ADMIN_SSH en formato CIDR (ejemplo: 200.50.10.20/32)." >&2
  exit 1
fi

REGLAS_ENTRADA="protocol:tcp,ports:80,address:0.0.0.0/0,address:::/0 protocol:tcp,ports:443,address:0.0.0.0/0,address:::/0 protocol:tcp,ports:22,address:${IP_ADMIN_SSH}"
REGLAS_SALIDA="protocol:tcp,ports:all,address:0.0.0.0/0,address:::/0 protocol:udp,ports:all,address:0.0.0.0/0,address:::/0 protocol:icmp,ports:0,address:0.0.0.0/0,address:::/0"

echo "Creando Cloud Firewall '$NOMBRE_FIREWALL' para Droplet $DROPLET_ID (SSH solo desde $IP_ADMIN_SSH)..."
doctl compute firewall create \
  --name "$NOMBRE_FIREWALL" \
  --droplet-ids "$DROPLET_ID" \
  --inbound-rules "$REGLAS_ENTRADA" \
  --outbound-rules "$REGLAS_SALIDA"

echo "Listo. Verifica el estado con: doctl compute firewall list"
