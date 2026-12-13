# Respaldo antes de aplicar las migraciones 0045 y 0046

Nota corta para Sebastián. El respaldo lo coordina y lo ejecuta él: acá
solo está el procedimiento y qué revisar después.

## Por qué conviene respaldar antes de estas dos

Ninguna de las dos borra datos ni cambia tablas. La `0045` reemplaza dos
funciones y la `0046` reemplaza dos funciones y mueve permisos. Aun así
conviene el respaldo, por dos razones concretas:

1. La `0046` **quita permisos de ejecución**. Si alguna llamada de la app
   quedara fuera de la lista de permitidos, deja de funcionar hasta que
   se corrija. Volver atrás es rápido, pero conviene tener de dónde.
2. La `0045` cambia el comportamiento de la cancelación de reservas. Si
   apareciera un caso de uso real que no previmos, el respaldo permite
   comparar el antes y el después.

## Procedimiento

Los scripts ya existen en el repositorio y no hay que escribir nada
nuevo.

1. Respaldo cifrado, sin detener la app. El volcado es consistente
   aunque las administradoras estén usando el sistema:

   ```bash
   bash instalacion/scripts/respaldar.sh --cifrar
   ```

   Queda en `<directorio de instalación>/respaldos/` con la fecha en el
   nombre. Necesita la clave `age` configurada. Si falta, el script
   avisa y conviene resolverlo antes y no respaldar sin cifrar, porque
   el volcado contiene nombres y RUT de trabajadores, que son datos
   personales bajo la Ley 21.719.

2. Confirmar que el archivo se puede leer antes de confiar en él. Un
   respaldo que nadie abrió no es un respaldo:

   ```bash
   ls -lh <directorio de instalación>/respaldos/
   ```

   El script ya verifica el volcado con `pg_restore --list` al generarlo
   y falla si sale corrupto.

3. Si además se usa la copia externa con `rclone`, verificar que el
   destino responde antes de aplicar:

   ```bash
   docker compose -f infra/docker-compose.yml exec respaldo \
     bash /opt/respaldo-diario.sh --probar-copia-externa
   ```

4. Aplicar las migraciones. El servicio `migrate` las aplica en orden al
   levantar, así que basta con actualizar y levantar:

   ```bash
   bash instalacion/scripts/actualizar.sh
   ```

## Qué revisar después de aplicar

Tres comprobaciones rápidas, en este orden:

1. **Que el mantenimiento nocturno siga vivo.** Es lo que más me
   preocuparía de la `0046`, porque toca autorización:

   ```sql
   select public.conciliar_periodo(
     (select id from contrato_empresa order by vigencia_desde desc limit 1),
     (now() at time zone 'America/Santiago')::date - 2,
     (now() at time zone 'America/Santiago')::date - 1
   );
   ```

   Ejecutado como `postgres` o `supabase_admin` debe devolver un número,
   no un error. Si devuelve 42501, la guarda quedó mal y hay que avisar.

2. **Que la app siga pudiendo hacer lo suyo.** Entrar con una cuenta de
   administradora y registrar un consumo, una compra y una conciliación.
   Si algo devuelve "No tienes permiso", es un permiso que quedó fuera
   de la lista de la `0046` y se agrega en una migración nueva.

3. **Que `anon` quedó cerrado.** Es la comprobación que justifica la
   migración:

   ```sql
   select p.oid::regprocedure
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and has_function_privilege('anon', p.oid, 'execute')
      and not exists (select 1 from pg_depend d
                       where d.objid = p.oid and d.deptype = 'e');
   ```

   Debe devolver cero filas. Es la misma consulta de
   `db/pgtap/45_anon_sin_ejecutar.sql`.

## Si hay que volver atrás

No hace falta restaurar el respaldo completo: las dos migraciones solo
reemplazan funciones y permisos. Volver atrás es aplicar a mano las
definiciones anteriores, que están en el historial de git
(`0044_ocupacion_y_prioridad_conflictos.sql` para la `0045`, y
`0012`, `0028` y `0041` para la `0046`).

La restauración completa es el último recurso y **es destructiva**:
reemplaza todos los datos actuales por los del respaldo.

```bash
bash instalacion/scripts/restaurar.sh
```
