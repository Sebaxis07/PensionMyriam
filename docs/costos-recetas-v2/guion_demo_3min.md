# Guion de Demo (3 minutos) — Costos, Stock, Recetas y Márgenes

**Preparación previa (en desarrollo local, nunca en producción):**
1. Levantar stack local (`levantar-dev.bat`).
2. Cargar los datos de demostración protegidos:
   ```powershell
   .\scripts\cargar-seed-demo-costos.ps1
   ```
3. Tener abierta la app en modo móvil (`390×844` o celular conectado a la red local), logueado como **Administradora**.

---

## Minuto 0:00 – 0:40 · Comprar y crear/revisar un plato con receta
1. **Anotar compra** (*Costos → Compras → + Anotar compra*):
   - Elegir `Arroz grado 1 (Demo)`, tocar el botón grande **Kilos**, ingresar `5` kg y monto `\$8.000`.
   - Mostrar que el sistema convierte automáticamente a unidad base y actualiza el precio promedio sin jerga técnica.
2. **Crear o duplicar plato con receta** (*Costos → Platos*):
   - Abrir `Arroz con pollo (Demo)` (o tocar **+ Nuevo plato** / **Duplicar**) y mostrar la receta: `150 g Arroz`, `200 g Pechuga de pollo (10% merma)`, `15 ml Aceite`.
   - Señalar el **costo por ración en vivo** y el campo *"Aplicar desde"* (acepta fechas pasadas, rechaza futuras).

## Minuto 0:40 – 1:25 · Elegir menú del día y registrar consumo
3. **Elegir menú del día** (*Consumos*):
   - En la barra superior compacta **Menú del día**, tocar **Almuerzo** y elegir `Arroz con pollo (Demo)` (2 toques; mostrar también el botón *"Repetir el de ayer"*).
   - *(Opcional)* Mencionar que la **Encargada** ve exactamente este selector para marcar qué se cocinó, pero sin ver ningún precio ni costo.
4. **Registrar un consumo**:
   - Registrar 2 almuerzos a trabajadores de `Minera Paposo Demo SpA` (funciona igual con modo avión activado).

## Minuto 1:25 – 2:15 · Ver bajar el stock, contar y revisar varianza
5. **Ver bajar el stock** (*Costos → Stock*):
   - Buscar `Arroz grado 1 (Demo)`: mostrar cómo el **stock estimado** bajó automáticamente según las raciones servidas × `150 g`, y mostrar la **cobertura en días**.
   - Señalar la tarjeta de **varianza roja sostenida** (2 períodos consecutivos sobre 20%) y la sugerencia automática **"Revisar la receta de Arroz con pollo (Demo)"**.
   - Mostrar el aviso de cobertura del día que quedó sin menú elegido (`hoy - 2`).
6. **Registrar un conteo físico** (*Costos → Contar*):
   - Mostrar el selector simple *"¿Contaste antes de empezar el día o al terminar?"* y guardar un conteo rápido (sin salir del módulo de Costos).

## Minuto 2:15 – 3:00 · Margen por contrato B2B, semáforo e insignia de confiabilidad
7. **Resumen del mes** (*Dashboard de la Administradora*):
   - Bajar a **"Ganancia por empresa contratista"**.
   - Señalar:
     - **Insignia de confiabilidad** (Alta / Media / Parcial) y el desglose `"X% por receta, Y% por rendimiento, Z% por supuesto"`.
     - **Ganancia real a la fecha** (gas y aseo cargados completos) vs **Ganancia proyectada del mes** (indirectos prorrateados).
     - En la tarjeta de `Minera Paposo Demo SpA`: el semáforo de color, la ganancia neta, el **"Ingreso por contratados que no consumieron"** (los 2 trabajadores que no comieron pero sí se facturan por contrato completo) y la verificación contra la **tarifa mínima sugerida**.
     - El bloque **Turistas** al pie, marcado honestamente como **"Margen parcial"**.
     - El botón **`?`** que explica el PMP vigente y que las metas son editables en **Metas**.
