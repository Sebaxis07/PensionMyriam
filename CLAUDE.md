# Sistema de Gestión – Pensión Señora Myriam (Paposo)

Proyecto de Título TIHI84 (Ingeniería en Informática). Cierre y defensa: 12/12/2026.
Equipo: Sebastián Vásquez (líder), Paolo Grassi, Benjamín Flores. Metodología: Scrum, sprints con Sprint Review alineados a las reuniones con la clienta.
Idioma: código y nombres de tablas en español (como el modelo de datos); commits y comentarios en español.

## Contexto de negocio
Microempresa familiar de hospedaje y alimentación. 12 habitaciones (9 dobles y 3 individuales), sin cantidad fija en el código ni en el esquema. Clientes: turistas (tarifa base configurable, por defecto $15.000/noche todo el año) y empresas contratistas mineras (tarifa especial cama + alimentación, estadías de meses a 2 años).
Dolor central: descuadre entre el cuaderno de consumos de la pensión y la nómina de la empresa contratista.
Usuarias: dos personas, ambas con el único rol `administradora`: María (Administradora) y la señora Myriam (dueña del negocio). Tienen el mismo acceso y cada acción queda registrada a nombre de su propia cuenta. No existe un rol de Encargada: lo definió el equipo en el diseño y se retiró. Ninguna prueba debe distinguir celulares por rol ni escribir `rol = 'encargada'`: el CHECK `usuario_rol_unico` lo rechaza. Las dos cuentas se distinguen por correo. Solo usan celulares (2). Alfabetización digital básica. NO hay computador.
Conectividad: Wi-Fi permanente en la casa, pero la señal móvil de Paposo se corta por horas o días.
=> Todo debe ser mobile-first, simple, con botones grandes, pocas pantallas y cero jerga técnica.

## Stack decidido (ES2, no cambiar sin consultar)
Cliente: PWA con React + Vite + TypeScript, vite-plugin-pwa (Workbox), Tailwind CSS, React Router, Zod, pdfmake (voucher y pre-factura), ExcelJS (Excel de 2 hojas), enlaces wa.me para WhatsApp (sin API de WhatsApp Business).
Offline-first: PowerSync Web SDK (@powersync/web, @powersync/react), SQLite local (WASM), cola de subida con reintentos. Optimistic UI.
Backend (autoalojado con Docker Compose): PostgreSQL (imagen Supabase, pg_cron), GoTrue (auth), PostgREST + Row Level Security, PowerSync Service (Open Edition, replicación lógica), Caddy (HTTPS automático).
Cliente de API/auth: supabase-js.
Infra: DigitalOcean Droplet 1 vCPU / 1 GiB (+2 GB swap), Ubuntu 24.04, respaldo diario cifrado con rclone + age. Cuidar el consumo de memoria.
Pruebas: Vitest (cliente), pgTAP (BD), Playwright (E2E, incluye emulación offline), k6 (carga), Lighthouse (PWA).
CI: GitHub Actions. Ramas por Sprint, PRs.

## Reglas de negocio (validadas con la Administradora en la reunión 2)
- SIN abono ni garantía de reserva. Si cancelan, no se cobra nada. No integrar pasarelas de pago (RNF-05). Pago por transferencia o efectivo.
- Turistas extranjeros: no se pide RUT, basta el nombre.
- Habitaciones con 4 estados por color: verde=Disponible, amarillo=Ocupada, rojo=En aseo, gris=En mantención.
- Nunca se puede pasar de Libre a Ocupada sin pasar por Aseo. Check-out => En aseo automático. "Aseo completado" => Disponible.
- Aseo DIARIO obligatorio para toda pieza ocupada (no cada 2–3 días).
- Facturación por CONTRATO COMPLETO: si la empresa contrata 30 personas paga por 30 aunque ese día coman 15. La conciliación detecta diferencias y pide una justificación tipificada (Turno Extra, Almuerzo en Mina, Corte de Ruta, Ausencia Justificada, Otro) + nombre del supervisor que autorizó, pero NO cambia el monto facturado ni bloquea el cierre del día.
- Sin firma digital: la nómina física firmada sigue siendo el respaldo legal.
- Consumos = libro contable inmutable (Ledger). Prohibido UPDATE/DELETE en `consumo`. Las correcciones son una nueva fila con `consumo_corregido_id` y justificación (RNF-03).
- Toda operación reintentable (aseo, consumo, sync) lleva `uuid_idempotente` (RNF-06).
- Ley 21.719 (datos personales, vigente desde el 15 de octubre de 2027): al terminar el contrato de una empresa y cerrarse su facturación mensual, más los días de gracia (7 días), `pg_cron` anonimiza `trabajador` (nombre, RUT) y el nombre del supervisor guardado en `justificacion_descuadre` (y desde `0039`, también anonimiza huéspedes turistas tras finalizar su estadía y los días de gracia). Nunca toca `consumo`: el ledger conserva sus filas y sus IDs, solo pierde el nombre legible aguas arriba. La nómina física firmada es el respaldo legal si se necesita el nombre después.
- Semáforo de margen: la Administradora estima $3–4 millones/mes de ganancia líquida por 30 personas con pensión completa (~50% margen neto). Usar como referencia para umbrales (ej. alerta bajo 15%; tarifa mínima sugerida con 30% de margen).
- Costeo de insumos por Promedio Móvil Ponderado, calculado sobre el histórico inmutable de `compra_insumo` (nunca un campo que se sobrescribe).
- Compra de insumos: la registra cualquiera de las dos administradoras (RLS da INSERT en `compra_insumo` al rol `administradora`, que es el único que existe).
- Sin tabla de pagos: el cobro (transferencia o efectivo) queda fuera de alcance del sistema, conforme RNF-05.
- Ocupación y choques entre celulares (decisión de diseño del equipo, no validada con la clienta): una reserva de turista ocupa la pieza completa y no se comparten piezas entre desconocidos. Si al sincronizar chocan una empresa y un turista sin check-in, prevalece la empresa: la reserva del turista se cancela con motivo y se crea un aviso rojo con su nombre y teléfono. Si el turista ya hizo check-in, se respeta su ocupación y se rechaza la asignación de la empresa. Entre turistas gana el primero que llega al servidor. Los trabajadores de una misma empresa pueden compartir pieza.
- Quien usa el segundo celular y el límite del modo Día a día: solo existen dos cuentas, las dos con rol `administradora` (María y la señora Myriam). Según el acta del 21/09/2026, el segundo celular lo usa además, según el día, quien hace el aseo (cuñada o sobrina). Esas personas NO tienen cuenta propia: si usan el celular, lo hacen con la sesión ya abierta. La app arranca siempre en modo Día a día, que oculta costos y márgenes en pantalla (`app/src/screens/Piezas.tsx`, estado inicial `operativo`, no se guarda entre sesiones). ESE OCULTAMIENTO ES DE INTERFAZ, NO DE SEGURIDAD: el interruptor a modo Gestión es un botón y no pide PIN (`app/src/components/Header.tsx`), así que cualquiera con el celular desbloqueado puede ver las ganancias. Es un límite conocido y aceptado, no un descuido. No agregar PIN ni otra barrera sin decisión expresa.
- Sesión: tokens de GoTrue de larga duración; la PWA debe seguir siendo utilizable offline aunque el token haya vencido (no bloquear la cola local por sesión expirada). Sin autorregistro ni SMTP: reseteo de contraseña es un procedimiento manual del equipo por SSH, documentado aparte.

## Modelo de datos (PostgreSQL)
usuario (auth_uid, rol: administradora — único rol del sistema, fijado por la migración 0047 con el CHECK `usuario_rol_unico`), habitacion (estado, motivo_mantencion, capacidad), cama (habitacion, numero), reserva (cama, empresa?/contrato_empresa?, creado_por, estado), checkin (realizado_por), aseo (habitacion, responsable, uuid_idempotente; migración 0027 añade registro OPCIONAL por cama y detallado — nada de esto es exigencia validada con la clienta, es una mejora propuesta por el equipo: cama? opcional con validación de que pertenezca a la habitación, modalidad rapido|detallado NO confundir con `tipo` diario|post_checkout que sigue gobernando sola la máquina de estados de habitación, tareas? JSON de claves libres, observaciones?, pendiente boolean default false solo si alguien lo marca explícito — la AUSENCIA de registro nunca implica pendiente ni sucio, responsable_declarado? texto libre para distinguir quién limpió de quién registra, aseo_corregido_id?/justificacion_correccion? — igual que consumo, append-only: policies de solo select/insert y triggers aseo_sin_update/aseo_sin_delete bloquean edición directa, las correcciones son una fila nueva), empresa (razón social, RUT, contacto), contrato_empresa (empresa, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida — versionado; headcount y tarifa nunca vivos en `empresa`), trabajador (contrato_empresa, cama asignada), consumo (tipo_consumo: cama_noche | desayuno | almuerzo | cena | colacion, producto_extra? solo si colacion, uuid_idempotente, consumo_corregido_id, append-only; registrado_por nullable SOLO para cama_noche, generada por pg_cron), producto_extra (nombre, precio_unitario — catálogo de colaciones/platos especiales con tarifa diferencial), tipo_consumo_config (qué tipos facturan por contrato completo vs por consumo real — colación es un supuesto marcado explícito, pendiente de confirmar con la Administradora), conciliacion_diaria (contrato_empresa, fecha, TIPO, esperado vs servido — esperado es siempre el headcount del contrato vigente, nunca el conteo de trabajadores asignados; recalculable e idempotente), justificacion_descuadre (motivo tipificado, supervisor — anonimizable), insumo (costo promedio, derivado del histórico), compra_insumo (categoría, monto, cantidad, rendimiento en raciones/camas-noche; desde la migración 0024 también proveedor, medio_pago, referencia_comprobante, monto_neto/monto_iva opcionales y observaciones — el costeo PMP siempre usa monto_total, nunca monto_neto; comprobantes de combustible no deben cargar monto_neto/monto_iva porque el Impuesto Específico a los Combustibles hace que no cuadren con un desglose neto+IVA simple), tarifa_general (migración 0025 — catálogo append-only de tarifas versionadas por vigencia, tipo + monto + iva_aplicable + vigencia_desde/hasta; referencia inicial cargada desde ev/precios.txt vía db/seed-tarifas-referencia.sh, NO desde la migración; no reemplaza contrato_empresa.tarifa_convenida ni config_negocio.tarifa_base_noche, que siguen siendo la fuente de verdad de sus propios cálculos).
RLS en todas las tablas según rol. Todo corte de "día" (ledger, conciliación) se calcula en zona horaria `America/Santiago`, nunca en la del servidor (NYC3, UTC).
`habitacion`/`cama` nunca asumen una cantidad fija (ni en el esquema ni en triggers): la UI no debe mostrar números de habitaciones hardcodeados — ver `docs/auditoria/mejoras-operativas.md` para la evidencia real (9 dobles + 3 individuales) vs. los "8" que quedaban en copys antiguos.

## Alcance funcional
42 historias de usuario (HU-01 a HU-42, 10 épicas EP-01 a EP-10, priorización MoSCoW, RNF-01 a RNF-06). Fuente oficial vigente: `docs/historia_v2/historias_usuario.csv` (el archivo `docs/Historia_de_usuarios_v2.md` conserva solo las 30 iniciales). Esquema vigente: 47 migraciones (`db/migrations/0001_init.sql` a `0047_rol_unico_administradora.sql`) y 46 archivos pgTAP (`db/pgtap/`), 438 aserciones en verde al 11/12/2026.
Cronograma por Sprint vigente en `docs/plan-sprints.md`.

## Cómo trabajar
1. Antes de programar, lee docs/ y propone un plan por sprints; espera mi OK.
2. Trabaja una historia de usuario a la vez, con sus criterios de aceptación como tests.
3. Cada tabla y regla crítica (Ledger inmutable, transición de estados, idempotencia, RLS, purga de datos) lleva test pgTAP.
4. Cada flujo offline lleva test Playwright que simula pérdida de red.
5. Prioriza simplicidad de UI sobre cantidad de funciones. Probar en viewport de celular de gama media.
6. Si algo contradice las reglas de este archivo, avísame en vez de decidir solo.
