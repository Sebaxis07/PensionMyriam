# Traspaso de trabajo: retiro del rol `encargada`

**Para la IA que continúa este trabajo.** Lo escribió la IA anterior el
9 de diciembre de 2026 a las 00:45, al quedarse sin margen de sesión.
Sebastián Vásquez (líder del proyecto) te va a entregar este documento.

Lee esto completo antes de tocar un archivo. Está ordenado para que lo
leas de arriba abajo: las reglas primero, el estado después, las trampas
al final. Las trampas te van a ahorrar varias horas, no las saltes.

---

## 0. Lo primero: cómo tienes que trabajar

Estas cuatro cosas son instrucciones explícitas de Sebastián sobre cómo
quiere que trabajes. No son sugerencias.

1. **Verifica, no supongas.** Todo lo que afirmes tiene que estar medido.
   Si dices "esto pasa", muestra la salida. Si dices "esto está
   protegido", pruébalo con la guarda puesta y con la guarda quitada. Yo
   me equivoqué dos veces por medir sobre la base equivocada y por
   escribir una prueba que pasaba por una razón accidental. Las dos están
   documentadas en la sección 5.
2. **Ten cuidado.** Esto es un proyecto de título con fecha de defensa y
   una clienta real. Hay un ledger contable inmutable y datos personales
   bajo la Ley 21.719. Un error acá no es un test rojo, es un dato que no
   se puede borrar.
3. **Confirma muchas cosas con él.** Sebastián toma todas las decisiones
   estructurales: numeración de migraciones, qué prueba se borra, qué
   texto ve la clienta, qué entra al merge. Cuando dudes, pregunta antes
   de hacer. La sección 4 tiene la lista de lo que está esperando
   respuesta ahora mismo.
4. **Al terminar, entrégale un informe** con el formato de la sección 7.
   Él lo va a copiar y pegar a la IA anterior para que retome con
   contexto. Escríbelo pensando en eso: alguien que conoce el proyecto
   pero no vio lo que tú hiciste.

---

## 1. Reglas del proyecto que no se negocian

Están en `CLAUDE.md` en la raíz del repositorio, que es la fuente
oficial. Léelo completo. Estas son las que más van a importar en lo que
te toca:

- **No edites migraciones existentes. El historial es inmutable.** Todo
  cambio de esquema va en una migración NUEVA. Esto aplica también a las
  migraciones `0044`, `0045` y `0046` que ya están commiteadas.
- **El numero de la migración lo decide Sebastián.** Ya hubo una colisión
  cuando dos sesiones tomaron el `0044` al mismo tiempo. Pregunta antes
  de crear.
- **No se debilita ninguna prueba para que pase.** Si una prueba estorba,
  el problema es el código o la prueba está mal escrita. Arreglarla
  cambiando la aserción a algo más flojo no es una opción. Si de verdad
  la prueba ya no tiene sentido, se explica y se pregunta.
- **Cada cambio de texto con prueba va en el mismo commit que su
  prueba.**
- **Nada se fusiona a `main` con una prueba en rojo.** Nunca.
- Código, nombres de tablas, commits y comentarios **en español**.
- Textos de interfaz: español claro, sin jerga técnica, **sin punto y
  coma y sin rayas como signo de puntuación**. Usa dos puntos.
- El negocio se escribe **Pensión Señora Myriam**, con Y. En nombres de
  archivo o identificadores técnicos no cambies grafías sin avisar.
- **No escribas correos reales ni datos personales reales** en
  documentación, seeds ni pruebas. Usa datos de ejemplo.
- Si algo contradice el `CLAUDE.md`, **avisas en vez de decidir solo**.

### La decisión de fondo de este trabajo

El sistema tenía dos roles, `administradora` y `encargada`. En la pensión
trabajan **dos personas y las dos son administradoras**: María (la
Administradora) y la señora Myriam (la dueña del negocio). El rol de
Encargada lo definió el equipo en el diseño, **nunca existió en la
operación real**, y se retira. No se crea ningún rol nuevo: "dueña" es
solo cómo se nombra a Myriam en prosa.

---

## 2. Dónde está el trabajo ahora

**Rama:** `feat/rol-unico-administradora`. **`main` no se ha tocado.**

Los tres commits que importan, de más nuevo a más viejo:

| Commit | Qué es |
|---|---|
| `a9c986e` | Migración `0046`: `anon` deja de poder ejecutar funciones propias |
| `c8d4359` | Migración `0045`: los tres arreglos de la Regla 8, base pgTAP en verde |
| `bdfdfe9` | Retiro del perfil del vocabulario de la interfaz, Vitest en verde |

### Estado de verificación, medido hoy

| Verificación | Resultado |
|---|---|
| Migraciones desde cero, dos veces | 46, limpias |
| pgTAP completo | **45 de 45 archivos, 430 aserciones** |
| `tsc --noEmit` | 0 |
| Vitest | 68 de 68 archivos, 480 de 480 pruebas |
| E2E con corte de red | **sin correr** |

**La base de datos está verde y es sobre esa base verde que tienes que
construir.** No empieces el rol único sin confirmar primero que sigue
verde en tu máquina, porque si algo se rompe después no vas a poder
distinguir tu falla de una heredada.

### Qué ya se hizo del retiro del rol

- Textos de interfaz: "Día a día" y "Gestión" dejaron de nombrar a la
  persona. **Siguen existiendo como los dos MODOS del interruptor**, que
  es otra cosa. No los elimines.
- `GestionCuentasTab.tsx`: se quitó el selector de dos tarjetas. Toda
  cuenta nueva se crea como `administradora`.
- `AvisoCoberturaEncargada.tsx` renombrado a `AvisoCoberturaRaciones.tsx`.
- Documentación y manuales alineados.
- `docs/historia_v2/propuesta-redaccion-rol-unico.md`: propuesta de
  redacción para las 16 historias de usuario que nombran a la Encargada.
  **El CSV oficial NO se tocó y no se toca sin su OK.**

---

## 3. Lo que falta: la migración 0047 y el Bloque 2

Sebastián fijó este orden y esta numeración:

```
0047_rol_unico_administradora.sql      pgTAP 46_rol_unico.sql
```

Las migraciones `0045` y `0046` y los pgTAP `44` y `45` ya existen. **No
reutilices esos números.**

### 3.1 La migración 0047

Contenido aprobado por él:

1. `update usuario set rol = 'administradora' where rol = 'encargada'`.
2. Un **CHECK constraint** `usuario_rol_unico (rol = 'administradora')`.
   **Decisión tomada: NO se recrea el enum.** En PostgreSQL no se puede
   quitar un valor de un enum, así que el valor `'encargada'` queda
   muerto en el tipo y el CHECK es lo que impide usarlo.
3. `create or replace function public.crear_cuenta_usuario` con
   `if p_rol not in ('administradora')`.
4. Comentario de cabecera explicando por qué el valor muerto del enum se
   queda.

**Advertencia importante medida hoy:** `app.es_administradora()` devuelve
**NULL, no falso**, cuando la cuenta no tiene fila en `usuario` o está
desactivada. Por eso un `if not app.es_administradora() then raise` queda
MUERTO: plpgsql trata `if NULL` como falso y nunca lanza. Esto ya causó
dos defectos reales en este proyecto (ver sección 5). **Si escribes
cualquier guarda nueva con esa función, usa
`coalesce(app.es_administradora(), false)`.**

### 3.2 Inventario pendiente, medido hoy

**pgTAP: 29 archivos** mencionan `encargada`. Con el CHECK puesto, los
que insertan `rol = 'encargada'` fallan en el INSERT, así que hay que
tocarlos todos:

```
01, 02, 03, 06, 07, 09, 11, 15, 16(6), 17, 18, 20, 22, 24, 25, 26, 27,
29(2), 30(3), 31, 32, 34(2), 35(3), 36(4), 37, 39, 40(2), 41(2), 42
```

El número entre paréntesis es cuántas veces aparece. Dos casos especiales:

- **`16_seguridad_cuentas.sql`** es el más delicado. Contiene la prueba
  de REGRESIÓN de un escalamiento de privilegios real (una Encargada
  podía crearse una cuenta de administradora porque la autorización se
  decidía con `current_user` dentro de un SECURITY DEFINER). Con un solo
  rol ese criterio pierde su sujeto. Lee el comentario de cabecera del
  archivo antes de cambiar nada ahí.
- **`34_contrasenas_filtradas.sql`** pasa `'encargada'` como argumento a
  `crear_cuenta_usuario` para probar **contraseñas, no roles**. Si no lo
  cambias a `'administradora'`, esas dos pruebas fallarían por el motivo
  equivocado y te vas a confundir.

**Decisión de Sebastián sobre las pruebas de denegación:** en las que
solo prueban que la encargada es denegada, **se borran las que solo
prueban eso**, se conservan las que prueban un usuario sin rol, y **no se
invierten**.

> **Esto tienes que plantearle antes de ejecutarlo.** Yo encontré algo
> que puede cambiar su decisión: con un solo rol, una cuenta desactivada
> queda detenida por la seguridad por fila ANTES de llegar al trigger o a
> la función, porque `app.rol()` devuelve NULL y las policies exigen
> `app.rol() is not null`. El UPDATE entonces no afecta filas y **no
> lanza ninguna excepción**, así que un `throws_ok` esperando 42501
> fallaría. O sea: convertir esas pruebas a "cuenta desactivada" no
> siempre funciona, y borrarlas todas deja a varias policies sin ninguna
> prueba de que nieguen a alguien. Muéstrale esto y que él decida.
> En `db/pgtap/44_arreglos_regla_8.sql` hay un ejemplo de cómo resolví un
> caso así: usé la vía del superusuario sin sesión, con el motivo
> explicado en el comentario.

**PowerSync, `infra/powersync/config.yaml`.** Esto es la barrera
financiera real, porque los buckets corren con `BYPASSRLS`. Hay que
quitar dos buckets y arreglar tres comentarios:

- línea 135: bucket `contrato_empresa_encargada`
- línea 159: bucket `usuario_propio_encargada`
- comentarios en las líneas 44, 114-115 y 182-184

**Cliente:**

- `app/src/features/usuarios/useGestionUsuarios.ts`: el tipo
  `RolUsuario`, la validación de la línea 77 y su mensaje de la línea 78.
  Ese mensaje lo afirma `gestionUsuarios.test.ts`.
- `desktop-corporativo/src/lib/tipos.ts:1`: el mismo tipo.
- `app/src/lib/schema.ts` y `app/src/features/costos/useUmbralesCostos.ts`:
  la columna `compras_encargada_habilitado`. **Decisión tomada: la
  columna SE QUEDA, con un comentario.** Lo que se quita es el
  interruptor de la interfaz en
  `app/src/screens/sprint4/ConfigUmbralesCostosModal.tsx`.
- `app/src/lib/aislamientoEncargada.test.ts`: **se conserva, renombrado**
  como prueba de aislamiento financiero. **Ojo: ese archivo escribe
  "Encargada" con mayúscula en sus 8 apariciones, así que un `grep`
  sensible a mayúsculas NO lo encuentra.** Usa `grep -i` para todo este
  inventario.
- Pruebas que lo mencionan: `recetas.test.ts`, `stockInsumos.test.ts`,
  `gestionUsuarios.test.ts`, `RevisionScreen.test.tsx`.

**E2E: 14 archivos.** `conflictos-offline-dos-celulares.spec.ts` tiene 38
apariciones y **se conserva**, porque prueba los dos celulares, que
siguen existiendo. `e2e/entorno.ts:33` define `EMAIL_ENCARGADA`, que es
de donde salen casi todas las demás. Ese renombre arrastra todo, hazlo
primero.

**Comentarios sueltos que dicen "la Encargada no ve costos"**, que él
pidió corregir en este bloque:

- `db/pgtap/29_movimiento_stock.sql` líneas 6, 94 y 102
- `e2e/seguridad-datos-financieros.spec.ts:58`
- `infra/powersync/config.yaml` líneas 114-115 y 182-184
- `docs/costos-stock-consumo.md:240`

**Documentación a actualizar al final**, cuando el código ya esté:
`docs/entrega-final/03-manual-tecnico.md`,
`04-documentacion-base-de-datos.md`, `06-informe-de-pruebas.md`, y la
sección 4 de `ARQUITECTURA_CONTEXTO.md`, que todavía describe los 7
buckets con los dos de Encargada. Varios de esos documentos tienen
conteos desactualizados (dicen 36 o 37 migraciones cuando hay 46).

---

## 4. Decisiones que están esperando respuesta de Sebastián

**Pregúntale estas antes de avanzar en lo que dependa de ellas.**

1. **Event trigger para la `0046`.** Medí y documenté que el arreglo del
   privilegio por defecto **no alcanza** para que una función futura
   quede cerrada a `anon`: PostgreSQL mezcla el valor de fábrica (que da
   EXECUTE a PUBLIC en las funciones) con lo guardado en
   `pg_default_acl`, y una ACL solo guarda permisos positivos, así que el
   `revoke ... from public` no queda registrado. La red de seguridad
   actual es la prueba `45`, que barre el esquema y se pone roja. La
   alternativa en la base sería un event trigger `ddl_command_end`. **No
   lo agregué porque es maquinaria nueva y él no la decidió.**
2. **`docs/historia_v2/propuesta-redaccion-rol-unico.md`.** Las 16
   historias, y sobre todo **HU-35**, que pierde su criterio de
   escalamiento de privilegios. Está esperando su OK desde hace días.
3. **Las pruebas de denegación pgTAP.** Lo explicado en la sección 3.2.
4. **La prueba del diálogo de cierre mensual.** Le agregué el texto
   "Este cierre no se puede deshacer." a `CierreMensualModal.tsx` y
   descubrí que **ese diálogo no tiene ninguna prueba**, ni unitaria ni
   E2E. Le ofrecí escribirla y no ha respondido.
5. **`db/dev-run.sh` da un falso verde.** Imprime "pgTAP OK" **con
   pruebas en rojo**, porque solo detecta archivos abortados: un `not ok`
   no cambia el código de salida de psql. Si el CI se apoya en ese
   código, puede dar verde con pruebas fallando. **No lo toqué porque no
   estaba en el encargo.** Mientras no se arregle, **no confíes en su
   mensaje final**: usa el analizador de la sección 6.
6. **Código muerto en `Reservar.tsx`.** Filtra por
   `estado in ('confirmada', 'en_curso')` y el enum `estado_reserva` solo
   tiene `confirmada`, `cancelada` y `finalizada`. Es inofensivo porque
   consulta SQLite local. Reportado, no corregido.
7. **El bloque B.1 de la `0044` tenía otro problema que ya corregí**, pero
   hay una decisión de negocio detrás que conviene que él confirme con la
   clienta: ahora dos contratos de la MISMA empresa pueden compartir una
   pieza doble, y dos empresas distintas siguen sin poder.

---

## 5. Trampas que me costaron horas

Lee esta sección entera. Cada una me costó tiempo real.

### 5.1 La base de Compose está sucia. Mide en sala limpia.

Medí los permisos de `anon` contra `pension-myriam-postgres-1`, el
Postgres que levanta Docker Compose, y me dio un resultado **falso**:
decía que `eliminar_habitacion` estaba abierta a `anon` cuando la
migración `0028` sí le revoca el permiso. Esa base probablemente viene de
un volumen anterior a esa migración. **Reporté un número equivocado y lo
tuve que corregir.**

Para cualquier medición de esquema o de permisos, usa una base construida
desde cero con todas las migraciones. Tengo un script para eso en la
sección 6.

### 5.2 La lógica de tres valores mata las guardas

Este es el defecto que más daño hizo en este proyecto y apareció **dos
veces**, en dos archivos distintos, escrito por dos autores distintos.

```sql
-- MAL: current_setting(..., true) devuelve NULL si nadie lo fijó.
-- NULL = '1' da NULL, not NULL da NULL, y la condición nunca es
-- verdadera. La guarda queda muerta.
v_bandera boolean := current_setting('app.algo', true) = '1';
if not v_bandera and <otra cosa> then raise ... end if;

-- MAL: app.es_administradora() devuelve NULL (no falso) cuando la
-- cuenta no tiene fila en usuario o está desactivada.
if not app.es_administradora() then raise ... end if;

-- BIEN
v_bandera boolean := coalesce(current_setting('app.algo', true) = '1', false);
if not coalesce(app.es_administradora(), false) then raise ... end if;
```

**En las policies de RLS NO es un problema**, porque ahí NULL se trata
como falso y la policy niega. El peligro está solo en los `if` de
plpgsql, donde NULL se trata como falso y **se salta el `raise`**.

Lo que esto permitía, medido y confirmado:

- Una administradora podía cancelar una reserva poniendo el nombre de la
  otra en `cancelada_por`, en todas las cancelaciones manuales.
- **Una cuenta DESACTIVADA, con su token de GoTrue todavía vigente,
  eliminaba habitaciones.** Eso anulaba el propósito completo de la
  migración `0037`, que existe justamente para cortar el acceso de un
  celular perdido.

Las dos están corregidas en la `0045` y la `0046`. Si escribes una guarda
nueva, revisa este patrón.

### 5.3 Una prueba puede pasar por la razón equivocada

Escribí una prueba para el primer defecto de arriba. **Pasaba con el
código defectuoso instalado.** El motivo: el bloque que desplaza reservas
deja el ajuste de sesión en `'0'` al terminar, y un `'0'` no es NULL, así
que **repara por accidente la guarda durante el resto de la
transacción**. Mi montaje insertaba una reserva de empresa antes de la
prueba y eso bastaba.

**Regla que saqué de ahí, y te la paso: toda prueba nueva de un arreglo
se valida en los dos sentidos.** Instalas la versión defectuosa, corres
la prueba, y tiene que FALLAR. Después instalas el arreglo y tiene que
PASAR. Si pasa en los dos casos, tu prueba no prueba nada. Hay un ejemplo
de cómo hacerlo en el commit `c8d4359`.

### 5.4 Detalles de pgTAP en este repositorio

- **`set local role` NO cambia `session_user`.** Dentro de pgTAP,
  `session_user` sigue siendo `postgres`, así que cualquier guarda que
  distinga el mantenimiento con `session_user in ('postgres',
  'supabase_admin')` va a tomar el camino de mantención. Para ejercitar
  una guarda de rol tienes que fijar un JWT con `set_config`.
- **Los UUID de prueba tienen que ser hexadecimales.** Perdí un intento
  escribiendo `...0ar001`: la `r` no es un dígito hex. Usa letras de la
  `a` a la `f`.
- **Cada archivo pgTAP es su propia transacción** con `rollback` al
  final, así que los números de habitación solo tienen que ser únicos
  dentro del archivo.
- Las funciones de pgTAP viven en el esquema `public` en esa imagen. Si
  escribes una consulta que barra `public`, filtra las que pertenecen a
  una extensión con `pg_depend` y `deptype = 'e'`, o vas a contar 1274
  funciones de pgTAP. Hay un ejemplo en
  `db/pgtap/45_anon_sin_ejecutar.sql`.

### 5.5 Detalles de Vitest en este repositorio

- **No hay archivo de setup global.** Cada prueba de componente tiene que
  importar y llamar `cleanup()` en su `afterEach`. Si no, la segunda
  prueba ve dos árboles en el DOM y los selectores fallan con "Found
  multiple elements". Eso parece un problema de selector y no lo es.
- El entorno jsdom se declara por archivo con
  `// @vitest-environment jsdom`.
- **No hay herramientas de lint.** `tsc --noEmit` hace ese papel.

### 5.6 Reglas de negocio que te van a sorprender

- **Una reserva de turista ocupa la PIEZA COMPLETA.** No se comparten
  piezas entre desconocidos. Trabajadores de la misma empresa sí pueden
  compartir. Esto es de la migración `0044` y rompió cinco archivos pgTAP
  que asumían lo contrario. Ya están arreglados.
- Una reserva de empresa **con** `cupo_numero` obliga a que sus fechas
  coincidan exactamente con la vigencia del contrato. **Sin**
  `cupo_numero` las fechas son libres. Eso cambia por completo qué
  escenarios se pueden construir en una prueba.
- Dos contratos de la misma empresa **no pueden traslapar vigencias**
  (hay un EXCLUDE), pero sus reservas sí pueden traslaparse.
- `consumo` y `aseo` son **append-only** con triggers que bloquean UPDATE
  y DELETE. Las correcciones son una fila nueva.
- Todo corte de día se calcula en `America/Santiago`, nunca en la zona
  del servidor.
- `habitacion` y `cama` **nunca** asumen una cantidad fija. Son 12 piezas
  reales (9 dobles y 3 individuales) pero eso no va en el código.

---

## 6. Herramientas

### Sala limpia reutilizable

Me escribí este script porque `db/dev-run.sh` levanta y destruye el
contenedor en cada corrida, y para iterar necesitas uno que se quede
arriba. Guárdalo donde quieras (yo lo tenía fuera del repositorio, en el
directorio temporal de la sesión).

```bash
#!/usr/bin/env bash
# crear | sql "<sql>" | migrar <archivo> | pgtap <archivo>
set -uo pipefail
C=pension_myriam_sala
P=devpassword
cd /d/programacion/PensionMyriam
case "${1:-}" in
  crear)
    docker rm -f "$C" >/dev/null 2>&1 || true
    docker run -d --name "$C" -e POSTGRES_PASSWORD="$P" supabase/postgres:15.8.1.049 >/dev/null
    for i in $(seq 1 90); do docker exec "$C" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1 && break; sleep 1; done
    for m in db/migrations/*.sql; do
      tr -d '\r' < "$m" | docker exec -i -e PGPASSWORD="$P" "$C" \
        psql -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f /dev/stdin >/dev/null 2>&1 \
        || echo "FALLO MIGRACION $m"
    done
    docker exec -e PGPASSWORD="$P" "$C" psql -q -U postgres -c "create extension if not exists pgtap;" >/dev/null
    echo "sala lista" ;;
  sql)     docker exec -i -e PGPASSWORD="$P" "$C" psql -U postgres -tA -F'|' -c "$2" ;;
  migrar)  tr -d '\r' < "$2" | docker exec -i -e PGPASSWORD="$P" "$C" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f /dev/stdin ;;
  pgtap)   tr -d '\r' < "$2" | docker exec -i -e PGPASSWORD="$P" "$C" psql -U postgres -tA -v ON_ERROR_STOP=1 -f /dev/stdin ;;
esac
```

El `tr -d '\r'` no es decorativo: en Windows con `core.autocrlf=true` los
`.sql` quedan con CRLF y Postgres rompe al parsear un cuerpo plpgsql
entre `$$`.

### Analizador de la suite completa

`db/dev-run.sh` da un falso verde (sección 4, punto 5). Esto lee su log y
te dice la verdad, incluidos los archivos que **abortan** sin imprimir
`not ok`:

```bash
bash db/dev-run.sh > /tmp/pgtap.log 2>&1
python -I - /tmp/pgtap.log <<'PY'
import sys,re
t=open(sys.argv[1],encoding='utf-8',errors='replace').read()
p=re.split(r'^--- (db/pgtap/\S+) ---$',t,flags=re.M)
ok=mal=ab=0; tot=0
for i in range(1,len(p),2):
    n=p[i].replace('db/pgtap/','');c=p[i+1]
    err=[l for l in c.splitlines() if l.startswith('psql:') and 'ERROR' in l]
    nok=c.count('not ok'); tot+=len(re.findall(r'\bok \d+ -',c))
    if err: ab+=1;print("ABORTADO ",n,"->",err[0][:110])
    elif nok: mal+=1;print(f"FALLA({nok}) ",n)
    else: ok+=1
print(f"\n{len(p)//2} archivos: {ok} verdes, {mal} con rojas, {ab} abortados")
print(f"aserciones que pasaron: {tot}")
PY
```

### Resto de comandos

```bash
cd app && npx tsc --noEmit            # tipos, hace de lint
cd app && npx vitest run              # 480 pruebas, ~30 s
npm run test:e2e                      # desde la raíz, necesita el stack arriba
```

---

## 7. El informe que tienes que entregar al terminar

Sebastián lo va a copiar y pegar a la IA anterior. Escríbelo para alguien
que conoce el proyecto pero no vio tu trabajo. En español, sin jerga
innecesaria.

Incluye, en este orden:

1. **Qué hiciste**, commit por commit: el hash, el mensaje y los archivos
   tocados.
2. **Resultado de cada verificación, con números reales**: cuántos
   archivos pgTAP verdes de cuántos, cuántas aserciones, el estado de
   `tsc`, cuántas pruebas de Vitest, y si corriste E2E o no. **Si no
   corriste algo, dilo.** No lo omitas.
3. **Qué decisiones te confirmó Sebastián** y cuáles quedaron sin
   responder.
4. **Qué decidiste tú solo** y por qué. Sé explícito acá: es lo que la IA
   siguiente necesita para no deshacer tu criterio sin darse cuenta.
5. **Hallazgos nuevos**: cualquier defecto, inconsistencia o riesgo que
   hayas encontrado, con la evidencia. Di también si lo arreglaste o lo
   dejaste.
6. **Lo que NO hiciste** y por qué. Si te quedaste a medias en algo, di
   exactamente dónde quedó.
7. **Trampas nuevas** que encontraste, en el formato de la sección 5 de
   este documento, para que la siguiente no las repita.
8. **Estado de la rama** al cerrar: commits, qué falta, si se puede
   fusionar o no.

Y una cosa más, importante: **si algo quedó en rojo, dilo en la primera
línea del informe.** No lo entierres en el punto 2. Nada se fusiona a
`main` con una prueba en rojo, así que un rojo cambia el plan completo y
Sebastián necesita saberlo de inmediato.

---

## 8. Resumen en cinco líneas

1. La base está verde: 45 de 45 archivos pgTAP, 430 aserciones, 46
   migraciones limpias. Confírmalo antes de empezar.
2. Falta la migración `0047` del rol único y el Bloque 2 completo, con el
   inventario de la sección 3.2 ya medido.
3. Hay siete decisiones esperando respuesta de Sebastián, en la sección 4.
4. Lee la sección 5 antes de escribir código. Sobre todo 5.1, 5.2 y 5.3.
5. Verifica todo, ten cuidado, pregúntale mucho, y entrégale el informe
   de la sección 7.
