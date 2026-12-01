# Respaldos cifrados y copia externa

El servicio de respaldo diario corre dentro del contenedor `respaldo` definido en `infra/docker-compose.yml` y construido desde `infra/respaldo/Dockerfile` con `pg_dump`, `pg_restore`, `age` y `rclone`.

## 1. Generar la clave de cifrado (age)

El respaldo diario exige cifrado por defecto (`RESPALDO_PERMITIR_SIN_CIFRAR=0`). Si falta la clave, el respaldo se detiene y registra el error en `public.respaldo_ejecucion`.

Pasos en tu computador personal (nunca guardes la clave privada dentro del repositorio ni en el servidor):
1. Ejecuta `age-keygen -o clave-privada-age.txt`.
2. Copia la linea que empieza por `age1...` (esa es la clave publica).
3. Pega esa clave publica en `infra/.env` en la variable `RESPALDO_CLAVE_PUBLICA_AGE`.
4. Guarda `clave-privada-age.txt` fuera del servidor en dos lugares seguros: el gestor de contrasenas del equipo y un pendrive cifrado en poder de la Administradora o del lider tecnico. Sin esa clave privada ningun respaldo `.dump.age` se puede abrir.

## 2. Configurar la copia externa a Google Drive con rclone

La columna `copia_externa` en `public.respaldo_ejecucion` solo queda en verdadero cuando `rclone copy` termina con exito.

Pasos para activar Google Drive:
1. En un equipo con navegador, instala `rclone` y ejecuta `rclone config`.
2. Crea un remoto llamado `gdrive` de tipo `drive` y completa el acceso OAuth con la cuenta de Google Drive del equipo.
3. Copia el archivo generado (`rclone.conf`) a una ruta segura del servidor fuera del repositorio, por ejemplo `/etc/pension-miriam/rclone.conf`, con permisos `chmod 600`.
4. En `infra/.env` define:
   `RCLONE_REMOTO=gdrive:pension-miriam-respaldos`
   `RCLONE_CONFIG_HOST=/etc/pension-miriam/rclone.conf`
5. Verifica la configuracion antes de esperar a la madrugada ejecutando:
   `docker compose -f infra/docker-compose.yml run --rm respaldo --probar-copia-externa`
   Si falta `RCLONE_REMOTO` o `rclone.conf`, el comando falla con un mensaje explicito indicando que falta.

## 3. Restaurar un respaldo cifrado

1. Asegurate de tener a mano la clave privada `clave-privada-age.txt` (si el archivo termina en `.dump.age`) o la clave `RESPALDO_CLAVE` (si termina en `.dump.enc`).
2. Ejecuta:
   `bash instalacion/scripts/restaurar.sh instalacion/respaldos/<archivo.dump.age>`
3. El script descifra en un archivo temporal, detiene GoTrue, PostgREST, PowerSync y Caddy, aplica `pg_restore`, repara propietarios con `instalacion/scripts/comun/reparar-propietarios.sql` y vuelve a levantar todos los servicios.
