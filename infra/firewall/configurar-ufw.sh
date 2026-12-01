#!/usr/bin/env bash
# Punto 6 (cierre de entrega): respaldo de la misma politica de cortafuegos con UFW en Ubuntu 24.04.
#
# Uso en el servidor (como root o con sudo):
#   sudo IP_ADMIN_SSH=200.50.10.20/32 bash infra/firewall/configurar-ufw.sh
set -euo pipefail

IP_ADMIN_SSH="${IP_ADMIN_SSH:-}"

if [ "$(id -u)" -ne 0 ]; then
  echo "ERROR: ejecuta este script con sudo o como root." >&2
  exit 1
fi

if ! command -v ufw >/dev/null 2>&1; then
  echo "ERROR: ufw no esta instalado. Instalalo con: apt-get update && apt-get install -y ufw" >&2
  exit 1
fi

if [ -z "$IP_ADMIN_SSH" ]; then
  echo "ERROR: falta definir IP_ADMIN_SSH en formato CIDR (ejemplo: 200.50.10.20/32) para no perder acceso SSH." >&2
  exit 1
fi

ufw --force reset
ufw default deny incoming
ufw default allow outgoing

# SSH solo desde la IP autorizada del equipo.
ufw allow from "$IP_ADMIN_SSH" to any port 22 proto tcp comment "SSH administracion"

# HTTP y HTTPS publicos para Caddy.
ufw allow 80/tcp comment "HTTP Caddy"
ufw allow 443/tcp comment "HTTPS Caddy"

ufw --force enable
ufw status verbose
