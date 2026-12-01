# Cortafuegos del servidor (DigitalOcean Cloud Firewall y UFW)

IMPORTANTE: estos archivos dejan la politica preparada en el repositorio, pero el cortafuegos NO esta aplicado todavia. Debes aplicarlo tu con tu cuenta de DigitalOcean y con acceso SSH al Droplet.

## Politica definida

1. Puerto 80 TCP abierto al publico (redireccion HTTP y certificados automaticos de Caddy).
2. Puerto 443 TCP abierto al publico (HTTPS para la aplicacion, API y sincronizacion).
3. Puerto 22 TCP (SSH) restringido exclusivamente a la IP publica del equipo (`IP_ADMIN_SSH`).
4. Todos los demas puertos cerrados por defecto (5432 de Postgres, 3000 de PostgREST, 9999 de GoTrue y 8081 de PowerSync ya escuchan solo en `127.0.0.1` dentro de `infra/docker-compose.yml`).

## Paso 1: aplicar el Cloud Firewall en DigitalOcean

1. Instala `doctl` en tu computador y autenticate con tu cuenta:
   `doctl auth init`
2. Lista tus Droplets para obtener el `DROPLET_ID`:
   `doctl compute droplet list`
3. Consulta tu IP publica actual (por ejemplo en `curl -s https://ifconfig.me`) y agrega `/32` al final.
4. Ejecuta el script:
   `DROPLET_ID=123456789 IP_ADMIN_SSH=200.50.10.20/32 bash infra/firewall/aplicar-cloud-firewall.sh`

## Paso 2: aplicar el respaldo local con UFW en el Droplet

Conecta por SSH al servidor y ejecuta:
`sudo IP_ADMIN_SSH=200.50.10.20/32 bash infra/firewall/configurar-ufw.sh`

## Paso 3: comprobar desde afuera que los puertos internos estan cerrados

Desde tu computador (fuera del servidor), reemplaza `IP_DEL_SERVIDOR` por la IP publica del Droplet:
1. Comprobar que HTTPS responde:
   `curl -I https://TU_DOMINIO`
2. Comprobar que los puertos internos no responden desde Internet (deben dar timeout o conexion rechazada):
   `nc -zv -w 3 IP_DEL_SERVIDOR 5432`
   `nc -zv -w 3 IP_DEL_SERVIDOR 3000`
   `nc -zv -w 3 IP_DEL_SERVIDOR 9999`
   `nc -zv -w 3 IP_DEL_SERVIDOR 8081`
3. Comprobar desde otra red (por ejemplo datos moviles del celular) que el puerto 22 no responde:
   `nc -zv -w 3 IP_DEL_SERVIDOR 22`
