# Instalación local — Sistema de Gestión Pensión Señora Myriam

Esta guía es para instalar el sistema **en un computador local**, sin acceso al
servidor del equipo de desarrollo ni a sus cuentas. Al terminar, el sistema
funciona completo en `https://localhost`, con datos de ejemplo ficticios (sin
ningún dato real de personas ni empresas).

No necesitas saber programar. Necesitas sí instalar dos programas una vez
(Docker y Node.js) — las instrucciones están abajo.

---

## 1. Requisitos (una sola vez)

| Programa | Para qué | Dónde descargarlo |
|---|---|---|
| **Docker Desktop** (Windows/macOS) o **Docker Engine + Compose** (Linux) | Corre la base de datos y el resto del backend | <https://www.docker.com/products/docker-desktop/> |
| **Node.js 20 o superior** | Compila la aplicación web | <https://nodejs.org/> (elige la versión "LTS") |

**Windows 10/11**: Docker Desktop necesita WSL2. Si al instalar Docker Desktop
te lo pide, abre PowerShell **como administrador** y ejecuta:

```powershell
wsl --install
```

Reinicia el computador y abre Docker Desktop. Espera a que el ícono de la
ballena (en la barra de tareas) diga **"Docker Desktop is running"** antes de
seguir.

**Ubuntu 22.04/24.04**: sigue <https://docs.docker.com/engine/install/ubuntu/>
y además instala el plugin de Compose:

```bash
sudo apt-get update && sudo apt-get install -y docker-compose-plugin
sudo usermod -aG docker "$USER"   # para no usar sudo en cada comando; cierra sesión y vuelve a entrar
```

**macOS**: instala Docker Desktop normalmente, ábrelo y espera a que diga
"Running".

---

## 2. Instalar

Descomprime el ZIP del proyecto en una carpeta **sin espacios ni tildes en la
ruta** (ejemplo bueno: `C:\PensionMyriam`; ejemplo malo: `C:\Mis Documentos\Pensión`).

### Windows

Doble clic en **`instalacion\instalar.bat`**.

(Si Windows muestra "Windows protegió su PC", haz clic en "Más información" →
"Ejecutar de todas formas" — ocurre con cualquier script descargado sin firma
digital, es normal en un proyecto académico sin certificado de firma de
código).

### Linux / macOS

Abre una terminal en la carpeta del proyecto y ejecuta:

```bash
bash instalacion/scripts/instalar.sh
```

### Cómo está organizada la carpeta `instalacion/`

En Windows no hace falta entrar a ninguna subcarpeta: **todo lo que se usa a
doble clic son los `.bat` que están a la vista** en `instalacion/`
(`instalar.bat`, `levantar.bat`, `detener.bat`, …) y `LEEME.txt` los explica
uno por uno. Lo demás son carpetas de apoyo:

| Carpeta | Qué hay dentro |
|---|---|
| `instalacion/scripts/` | La maquinaria: un `.ps1` (Windows) y un `.sh` (Linux/macOS) por cada tarea, más `scripts/comun/` con el código que comparten. Los `.bat` de arriba solo los llaman. |
| `instalacion/logs/` | Un registro por ejecución, con fecha y hora. Es lo primero que hay que mirar si algo falla. |
| `instalacion/respaldos/` | Las copias de seguridad que genera `respaldar` (se crea la primera vez). |
| `instalacion/herramientas-equipo/` | Solo para el equipo de desarrollo: armar y revisar el ZIP de entrega. No va en el ZIP que recibe un tercero. |

### Qué hace el instalador (automático)

1. Revisa que Docker, Docker Compose, Node.js y los puertos necesarios
   (80, 443, 5432, 3000, 8081, 9999) estén libres. Si falta algo, te lo dice
   en español y se detiene — no sigue a medias.
2. Genera contraseñas y llaves al azar para esta instalación (no usa ninguna
   contraseña fija, no quedan escritas en el repositorio).
3. Compila la aplicación web (puede tardar varios minutos la primera vez).
4. Levanta todos los servicios con Docker y espera a que estén listos.
5. Te pide el correo, nombre y contraseña para la cuenta **Administradora**
   (la contraseña se escribe de forma oculta y no se guarda en ningún
   archivo).
6. Pregunta si quieres cargar datos de ejemplo ficticios (puedes decir que no
   con `instalar.sh --sin-demo` / `instalar.ps1 -SinDemo`, o respondiendo "n"
   cuando lo pregunte).
7. Te muestra la dirección para abrir la aplicación y el estado de cada
   servicio.

### Qué deberías ver al terminar

En la consola, algo así (los nombres y health pueden variar un poco):

```
========================================================================
 Instalación lista.

  Dirección para abrir la aplicación: https://localhost
  ...
NAME                         IMAGE                              STATUS
pension-myriam-caddy-1       caddy:2.8-alpine                   Up (healthy)
pension-myriam-gotrue-1      supabase/gotrue:v2.163.0           Up
pension-myriam-postgres-1    supabase/postgres:15.8.1.049       Up (healthy)
pension-myriam-postgrest-1   postgrest/postgrest:v12.2.3        Up
pension-myriam-powersync-1   journeyapps/powersync-service      Up
========================================================================
```

Al abrir `https://localhost` en el navegador, va a aparecer una advertencia de
seguridad ("La conexión no es privada" / "Tu conexión no es privada"). **Es
esperado**: el certificado lo genera Caddy localmente (no viene de una
autoridad pública como Let's Encrypt, porque no hay un dominio real). Haz clic
en **"Avanzado"** → **"Continuar a localhost (no seguro)"** (el texto exacto
cambia según el navegador). Después de eso debería aparecer la pantalla de
inicio de sesión del sistema.

> No se incluyen capturas de pantalla reales en este documento: dependen de
> la versión de Docker/navegador de cada computador. Si necesitas capturas
> para el informe o la capacitación, tómalas la primera vez que instales en
> un equipo limpio — el flujo de pantallas es siempre el mismo descrito
> arriba.

Inicia sesión con el correo y contraseña que creaste en el paso 5. Si cargaste
los datos de demostración, también puedes entrar como la cuenta de ejemplo:

- **Segunda administradora (demostración)**: `encargada.demo@pension-local.test` / `DemoPension2026!`

> El correo todavía dice "encargada" porque así se llamó el perfil durante el
> diseño. Se renombra junto con el resto del rol, en la migración `0044`.

Las dos cuentas tienen el mismo acceso. La segunda existe para probar los dos
celulares a la vez y para ver que cada acción queda registrada a nombre de quien
la hizo.

---

## 3. Cómo saber que quedó bien (lista de verificación rápida)

- [ ] `estado.bat` (o `bash instalacion/scripts/estado.sh`) muestra todos los servicios como
      `Up`/`healthy` y "La aplicación responde (HTTP 200)".
- [ ] `https://localhost` abre la pantalla de inicio de sesión (tras aceptar
      la advertencia de certificado).
- [ ] Puedes iniciar sesión con la cuenta Administradora que creaste.
- [ ] Si cargaste datos de demostración: aparecen habitaciones, una reserva
      de huésped de ejemplo y una empresa ("Empresa Demo Paposo SpA") con
      trabajadores de ejemplo.
- [ ] Apaga el Wi-Fi/red del computador un momento: la aplicación sigue
      abriéndose y deja seguir operando (es una PWA offline-first); al volver
      la red, los cambios se sincronizan solos.
- [ ] `respaldar.bat` (o `bash instalacion/scripts/respaldar.sh`) genera un archivo en
      `instalacion/respaldos/` sin errores.

Si algo de esta lista falla, revisa la tabla de la sección 6 y los archivos
en `instalacion/logs/`.

---

## 4. Scripts de administración del día a día

En **Windows**: doble clic en el `.bat` correspondiente, dentro de
`instalacion/`. En **Linux/macOS**: `bash instalacion/scripts/<nombre>.sh`.

| Script | Qué hace |
|---|---|
| `levantar` | **El del día a día**: revisa Docker (lo abre solo si hace falta), levanta los servicios, compila la app si no estaba compilada, espera a que la página responda y la abre en el navegador. También muestra la dirección `https://<IP>` para los celulares de la misma Wi-Fi |
| `detener` | Apaga los servicios sin borrar nada |
| `estado` | Muestra el estado de cada servicio y si la app responde |
| `logs [servicio]` | Muestra/sigue los registros (ej: `logs caddy`) |
| `confiar-certificado` | Instala el certificado de Caddy como de confianza en este computador. **Necesario para que la aplicación funcione sin conexión**: el navegador no registra el Service Worker si el certificado no es de confianza, aunque se acepte la advertencia a mano. `-Quitar` / `--quitar` lo desinstala |
| `clave-nueva [correo]` | Pone una contraseña nueva a una cuenta que la olvidó. Lista las cuentas existentes, pregunta cuál y pide la contraseña nueva (oculta, mínimo 12 caracteres). No recupera la anterior — nadie puede: está guardada como hash. Cierra las sesiones abiertas de esa cuenta |
| `respaldar [--cifrar / -Cifrar]` | Respaldo de la base de datos a `instalacion/respaldos/`, con fecha. `--cifrar` lo cifra con `age` (opcional, requiere tener `age` instalado) |
| `restaurar [archivo]` | Restaura un respaldo (pide confirmación: borra los datos actuales) |
| `actualizar` | Aplica una versión nueva del proyecto (migraciones nuevas, app nueva) sin perder datos |
| `desinstalar` | Borra todo (contenedores, volúmenes, secretos). Pide confirmación dos veces |
| `levantar-dev` (solo equipo) | Igual que `levantar`, pero deja corriendo el servidor de Vite con recarga en caliente en `http://localhost:5173`. En Linux/macOS: `bash instalacion/scripts/levantar.sh --dev` |

Todos son **idempotentes**: puedes ejecutarlos más de una vez sin que se
rompa nada (por ejemplo, volver a correr `instalar` no genera secretos nuevos
si ya existe una instalación, ni te vuelve a pedir la cuenta Administradora si
ya existe una).

---

## 5. Modo red local (usar la app desde los celulares, por Wi-Fi)

El sistema está pensado para usarse desde celulares. Para que los celulares
de la pensión (conectados al mismo Wi-Fi que el computador) vean la app:

1. Encuentra la IP local del computador donde instalaste:
   - Windows: `ipconfig` (busca "Dirección IPv4", ejemplo `192.168.1.50`).
   - Linux/macOS: `ip addr` o `ifconfig` (o `hostname -I`).
2. En el navegador del celular, abre `https://<esa-IP>` (ejemplo:
   `https://192.168.1.50`). Va a salir la misma advertencia de certificado
   que en el computador — acéptala igual.
3. **Para que no vuelva a salir la advertencia** (recomendado, especialmente
   si vas a "instalar" la app como PWA en el celular): instala el
   certificado raíz que generó Caddy, que quedó guardado en
   `instalacion/certificado-raiz-caddy.crt` después de instalar.

   **Android**: copia ese archivo al celular (por USB, o súbelo a una nube y
   descárgalo ahí) y ábrelo. Android va a ofrecer instalarlo como certificado
   de confianza ("Ajustes" → "Seguridad" → "Más ajustes de seguridad" →
   "Cifrado y credenciales" → "Instalar un certificado" → "Certificado de
   CA" en algunas versiones, si no lo detecta solo). Una vez instalado, no
   vuelve a aparecer la advertencia al usar `https://<IP>`.

   **iPhone**: envíate el archivo (AirDrop, correo) y ábrelo; luego ve a
   "Ajustes" → "General" → "Perfiles descargados" para instalarlo, y después
   a "Ajustes" → "General" → "Información" → "Confianza de certificados" para
   activarlo como raíz de confianza.

> **Importante — no cambies la dirección después de empezar a usar la app**:
> la PWA guarda su base de datos local (SQLite) **por origen** (la
> combinación de `https://` + dirección). Si hoy usas `https://192.168.1.50`
> y la semana siguiente la IP del computador cambia (por ejemplo, el router
> asignó otra), el celular la va a tratar como una app distinta y va a
> empezar de cero sin ver los datos ya sincronizados. Para evitarlo:
> - Configura una IP fija para el computador en el router (reserva DHCP), o
> - Usa siempre el mismo nombre (por ejemplo, agregando esa IP a los
>   favoritos del navegador del celular, y evitando reinstalar la app si
>   cambia la IP).

No necesitas recompilar nada para que el modo red local funcione: la app
detecta sola si no está en `localhost` y usa la dirección por la que entraste.

---

## 6. Problemas comunes

| Problema | Causa probable | Qué hacer |
|---|---|---|
| "Docker no responde" / el instalador se detiene en el paso 1 | Docker Desktop no está abierto, o el servicio de Docker no está corriendo | Windows/macOS: abre Docker Desktop y espera a que diga "Running". Linux: `sudo systemctl start docker` |
| "El puerto 80/443/5432/... ya está en uso" | Otro programa (otro servidor web, otro Postgres, Skype, IIS, XAMPP) está usando ese puerto | Cierra ese programa, o revisa qué lo usa: Windows `Get-NetTCPConnection -LocalPort <puerto>`, Linux/macOS `sudo lsof -iTCP -sTCP:LISTEN -P \| grep <puerto>` |
| Docker Desktop pide habilitar WSL2 (Windows) | WSL2 no está instalado/activo | Abre PowerShell como administrador, ejecuta `wsl --install`, reinicia el computador |
| La instalación se cuelga o Docker se cierra solo, "memoria insuficiente" | Docker Desktop tiene poca memoria asignada (por defecto a veces 2 GB, puede no alcanzar) | Docker Desktop → Settings → Resources → sube la memoria a al menos 4 GB, y reinicia Docker Desktop |
| `npm install` o `npm run build` falla | Node.js muy antiguo, o sin conexión a internet la primera vez (necesita descargar paquetes) | Instala Node.js 20+ desde nodejs.org; asegúrate de tener internet la primera vez (las siguientes veces no es obligatorio si no cambia el código) |
| La app abre pero **no funciona sin conexión**, y en la consola del navegador (F12) aparece `Failed to register a ServiceWorker ... An SSL certificate error occurred when fetching the script` | El navegador **se niega a registrar el Service Worker cuando el certificado no es de confianza**, incluso si hiciste clic en "Continuar de todas formas". Aceptar la advertencia a mano sirve para ver la página, pero no para instalar la parte que hace andar la app sin señal | Ejecuta **`confiar-certificado.bat`** (o `bash instalacion/scripts/confiar-certificado.sh`) y después **cierra TODAS las ventanas del navegador** y vuelve a abrir `https://localhost`: los navegadores recuerdan el error anterior hasta que se reinician del todo |
| El navegador no deja "Continuar" en la advertencia de certificado | Algunos navegadores (o políticas corporativas) bloquean certificados no confiables | Instala el certificado de `instalacion/certificado-raiz-caddy.crt` como certificado de confianza del sistema (en Windows: doble clic → "Instalar certificado" → "Equipo local" → "Entidades de certificación raíz de confianza") |
| "Ya existe una cuenta Administradora" pero no recuerdo la contraseña | Las contraseñas no quedan guardadas en ningún archivo por diseño: están cifradas con un hash que nadie puede leer, ni el equipo de desarrollo | Ejecuta **`clave-nueva.bat`** (o `bash instalacion/scripts/clave-nueva.sh`): te muestra las cuentas que existen y te deja poner una contraseña nueva, sin perder ningún dato. Es el procedimiento manual que reemplaza al correo de recuperación, porque el sistema no tiene SMTP a propósito. Requiere estar frente a este computador |
| Olvidé el **correo** con el que se creó la cuenta | — | `clave-nueva.bat` empieza mostrando el rol, correo y nombre de todas las cuentas de este computador. Si solo dejaste el valor por omisión del instalador, es `admin@pension-local.test` |
| Quiero empezar de cero sin perder nada antes | — | Ejecuta `respaldar.bat` (o `bash instalacion/scripts/respaldar.sh`) ANTES de `desinstalar` |

---

## 7. Para el equipo: generar el ZIP de entrega

Esto lo usa el equipo de desarrollo, no quien instala.

```bash
bash instalacion/herramientas-equipo/empaquetar.sh        # Linux/macOS (necesita el comando "zip")
```
```powershell
instalacion\herramientas-equipo\empaquetar.bat                 # Windows
```

El script:
1. Copia el proyecto a una carpeta temporal, excluyendo `node_modules`,
   `.git`, cualquier `.env`, `app/dist`, los volúmenes/respaldos, y las
   carpetas con información real o de uso interno del equipo (`ev/`,
   `Evtitu/`, `docs/infoentr/`, los scripts de túnel personal, etc.).
2. Corre `instalacion/herramientas-equipo/verificar-paquete.sh` / `.ps1` sobre esa copia: si
   encuentra un archivo `.env` real, una llave privada, o cualquiera de esas
   carpetas, **no genera el ZIP** y te dice qué corregir.
3. Si todo está limpio, comprime la copia en
   `instalacion/_dist/pension-myriam-instalable-<fecha>.zip`.

El resultado es el ZIP que se le entrega al tercero: al descomprimirlo y
seguir la sección 2 de este documento, queda instalable sin tocar nada del
servidor ni de las cuentas del equipo de desarrollo.
