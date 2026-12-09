# Propuesta de redacción para las 16 historias que nombran a la Encargada

**Estado: propuesta. Nada de esto está aplicado.**
`docs/historia_v2/historias_usuario.csv` sigue intacto y es la fuente oficial
vigente. Este archivo existe para que la revises y decidas. Si lo apruebas, se
aplica al CSV en un commit aparte.

**Por qué.** El sistema tenía dos roles, `administradora` y `encargada`. En la
pensión trabajan dos personas y las dos son administradoras: María y la señora
Myriam, la dueña del negocio. El rol de Encargada lo definió el equipo en el
diseño, no surgió en las reuniones con la clienta, y se retiró.

**Criterio de reescritura.** Donde la historia solo nombraba al actor, se
cambia el actor y nada más: la funcionalidad no cambia. Donde el criterio de
aceptación **era** que la Encargada fuera denegada, la historia cambia de
sentido y no de redacción. Esas van marcadas y explicadas.

---

## Grupo 1: solo cambia quién habla (11 historias)

Son historias donde "Encargada de Registro" era el actor y la función es la
misma para las dos administradoras. Se usa **"Como Administradora"**, con
mayúscula, para mantener consistencia con el resto del CSV oficial, el informe
y la presentación.

| HU | Historia actual (inicio) | Redacción propuesta |
|---|---|---|
| HU-05 | Como Encargada de Registro, quiero ver todas las habitaciones numeradas con un color según su estado… | Como Administradora, quiero ver todas las habitaciones numeradas con un color según su estado… |
| HU-06 | Como Encargada de Registro, quiero indicar si el huésped es Turista Particular o Contratista B2B… | Como Administradora, quiero indicar si el huésped es Turista Particular o Contratista B2B… |
| HU-07 | Como Encargada de Registro, quiero marcar la salida de un huésped… | Como Administradora, quiero marcar la salida de un huésped… |
| HU-09 | Como Encargada de Registro, quiero marcar con un solo toque que terminé de limpiar una habitación… | Como Administradora, quiero marcar con un solo toque que terminé de limpiar una habitación… |
| HU-13 | Como Encargada de Registro, quiero marcar qué trabajadores recibieron desayuno, almuerzo o cena… | Como Administradora, quiero marcar qué trabajadores recibieron desayuno, almuerzo o cena… |
| HU-14 | Como Encargada de Registro, quiero marcar desayunos, almuerzos o cenas de varios trabajadores a la vez… | Como Administradora, quiero marcar desayunos, almuerzos o cenas de varios trabajadores a la vez… |
| HU-15 | Como Encargada de Registro, quiero registrar una colación de terreno o un plato especial… | Como Administradora, quiero registrar una colación de terreno o un plato especial… |
| HU-27 | Como Encargada de Registro, quiero que la app funcione con normalidad aunque no haya señal… | Como Administradora, quiero que la app funcione con normalidad aunque no haya señal… |
| HU-28 | Como Encargada de Registro, quiero que lo guardado offline se envíe solo cuando vuelva la señal… | Como Administradora, quiero que lo guardado offline se envíe solo cuando vuelva la señal… |
| HU-38 | Como Encargada de Registro, quiero ver el estado de las raciones del día con letra grande… | Como Administradora, quiero ver el estado de las raciones del día con letra grande… |
| HU-42 | Como Encargada de Registro, quiero ser avisada cuando una operación hecha sin señal fue rechazada… | Como Administradora, quiero ser avisada cuando una operación hecha sin señal fue rechazada… |

En estas once, los criterios de aceptación **no cambian** y las pruebas que las
cubren siguen valiendo tal cual.

---

## Grupo 2: el actor era "Encargada o alguien más" (2 historias)

| HU | Historia actual | Redacción propuesta | Comentario |
|---|---|---|---|
| HU-40 | Como Encargada **o nueva colaboradora**, quiero un recorrido interactivo por las pantallas… | Como Administradora **o nueva colaboradora**, quiero un recorrido interactivo por las pantallas… | "Nueva colaboradora" se conserva: el recorrido guiado sirve para enseñar a alguien que recién llega, aunque hoy no tenga cuenta propia. |
| HU-41 | Como Encargada **o Administradora**, quiero dar de alta productos o servicios extra… | Como Administradora, quiero dar de alta productos o servicios extra… | La disyuntiva existía solo para decir "las dos pueden". Con un rol, sobra. |

---

## Grupo 3: la historia cambia de sentido (3 historias)

Aquí no basta cambiar el actor. El criterio de aceptación era que la Encargada
fuera **denegada**, y eso ya no puede pasar.

### HU-35 — la más delicada

**Título actual:** dar de alta cuentas con rol «Encargada» o «Administradora».

**Historia actual:** Como Administradora, quiero dar de alta cuentas con rol
«Encargada» o «Administradora», para incorporar colaboradoras sin depender de
soporte externo y sin que se cierre mi sesión.

**Qué pasa.** Esta historia no menciona el rol de paso: **elegir el rol es la
historia**. El título lo dice y uno de sus criterios es una prueba de
seguridad, la de escalamiento de privilegios: que una Encargada no pueda
crearse una cuenta de administradora. Con un solo rol, ese criterio desaparece
porque no hay privilegio que escalar, y además desaparece la pantalla que lo
cumplía: el selector de dos tarjetas que el Bloque 1 ya retiró.

**Redacción propuesta:**

> **Título:** dar de alta cuentas de administradora.
>
> **Historia:** Como Administradora, quiero dar de alta cuentas de
> administradora, para que la otra persona de la pensión entre con su propio
> correo y su propia contraseña, sin depender de soporte externo y sin que se
> cierre mi sesión.
>
> **Criterios propuestos:**
> - Dado el formulario de alta, cuando lo completo con nombre, correo y
>   contraseña, entonces la cuenta nueva queda creada con rol administradora y
>   mi sesión sigue abierta.
> - Dado el formulario, cuando escribo una contraseña de menos de 12
>   caracteres o una contraseña común, entonces el sistema la rechaza y
>   explica por qué.
> - Dado que no soy administradora, cuando intento crear una cuenta, entonces
>   el sistema me lo bloquea, también si invoco el procedimiento directamente
>   sin pasar por la pantalla.
> - Dado que el sistema tiene un único rol, cuando se intenta crear una
>   cuenta con cualquier otro rol, entonces el sistema la rechaza.

**Lo que se gana y lo que se pierde.** Se gana una historia que describe lo que
el sistema hace de verdad. Se pierde el criterio de escalamiento de
privilegios, que era una prueba de seguridad real. Los dos últimos criterios
que propongo lo reemplazan en parte: siguen verificando que una cuenta sin rol,
por ejemplo una desactivada, no cree cuentas, y que el rol retirado no vuelva
por la puerta de atrás. **Esta es la decisión que te pido mirar con más
cuidado.**

### HU-34 — supresión de datos (Ley 21.719)

**Historia actual:** no cambia. El actor ya es la Administradora.

**Qué cambia:** su segundo criterio dice "Dado un usuario con rol «Encargada»,
cuando intenta usar la supresión, entonces el sistema le bloquea el acceso".

**Criterio propuesto en su lugar:**

> Dado un usuario sin rol válido, por ejemplo una cuenta desactivada, cuando
> intenta usar la supresión, entonces el sistema le bloquea el acceso, también
> si invoca el procedimiento directamente.

La protección sigue existiendo y sigue siendo comprobable: lo que cambia es a
quién se le niega. Ya no a un segundo rol, sino a quien no tenga rol.

### HU-36 — listado de personas autorizadas

**Historia actual:** Como Administradora, quiero consultar el listado de
personas autorizadas con sus roles, para controlar quién accede al registro de
consumos y quién a la administración.

**Qué cambia:** el "para" ya no aplica, porque las dos acceden a lo mismo. Y su
segundo criterio dice "Dado un usuario «Encargada», cuando entra a su perfil,
entonces la pestaña de gestión de cuentas está oculta".

**Redacción propuesta:**

> **Historia:** Como Administradora, quiero consultar el listado de personas
> autorizadas, para saber quién tiene acceso al sistema y desde cuándo, y poder
> cortar el acceso de un celular perdido.
>
> **Criterios propuestos:**
> - Dado la pestaña «Cuentas», cuando carga la lista, entonces veo nombre,
>   correo y fecha de registro de cada cuenta, y si está activa o
>   desactivada.
> - Dado una cuenta desactivada, cuando intenta entrar, entonces no accede ni
>   recibe datos, aunque su sesión anterior siguiera vigente.

*(Verificado en `app/src/features/usuarios/GestionCuentasTab.tsx`: la lista
muestra efectivamente los cuatro datos: `u.nombre` (L309), `u.email` (L329),
`Desde {formatearFechaRegistro(u.created_at)}` (L342), e insignia/estado
activa o `"Desactivada"` (L292, L316–L320)).*

---

## Respaldo de pruebas por criterio nuevo (HU-34, HU-35 y HU-36)

| HU | Criterio nuevo | Pruebas que lo cubren hoy | Brecha / aviso |
|---|---|---|---|
| **HU-34** | Usuario sin rol válido (ej. cuenta desactivada) intenta usar la supresión → bloqueado incluso vía RPC directo | pgTAP `15_supresion_arco.sql` (cuenta desactivada → `42501`, dato intacto) | Cubierto en verde |
| **HU-35 (1)** | Alta con nombre, correo y contraseña → queda como `administradora` y la sesión propia sigue abierta | Vitest `gestionUsuarios.test.ts` (validación) + E2E `sprint5-cuentas-seguridad.spec.ts` (alta real + sesión vigente) | E2E pendiente de corrida contra stack real |
| **HU-35 (2)** | Contraseña < 12 caracteres o filtrada → rechaza y explica por qué | pgTAP `16_seguridad_cuentas.sql`, `34_contrasenas_filtradas.sql` (12 aserciones) + Vitest `gestionUsuarios.test.ts` | Cubierto en verde |
| **HU-35 (3)** | Sin rol administradora (ej. desactivada) → bloqueado incluso vía RPC directo | pgTAP `16_seguridad_cuentas.sql`, `46_rol_unico.sql` (`42501`, 0 filas creadas, `anon` sin `EXECUTE`) | Cubierto en verde |
| **HU-35 (4)** | Cualquier rol distinto del único rol → rechazado | pgTAP `16_seguridad_cuentas.sql`, `46_rol_unico.sql` (`23514` en tabla y `22023` en RPC) + Vitest `gestionUsuarios.test.ts` | Cubierto en verde |
| **HU-36 (1)** | Pestaña «Cuentas» muestra nombre, correo, fecha de registro y estado activa/desactivada | pgTAP `16_seguridad_cuentas.sql` (`email`), `36_desactivar_cuenta.sql` (`activa`) + Vitest `gestionUsuarios.test.ts` (`formatearFechaRegistro`), `cuentaActiva.test.ts` (`estaActiva`) | **Sin prueba de renderizado de componente (`GestionCuentasTab.test.tsx`)** que afirme los 4 textos juntos en el DOM |
| **HU-36 (2)** | Cuenta desactivada no accede ni recibe datos aunque su sesión anterior siga vigente | pgTAP `36_desactivar_cuenta.sql`, `02_rls_insumo_compra.sql`, `11_seguridad_tarifa.sql`, `18_cierre_facturacion.sql` + Vitest `aislamientoFinanciero.test.ts`, `cuentaActiva.test.ts` + E2E `desactivar-cuenta.spec.ts` | pgTAP y Vitest en verde; E2E pendiente de corrida contra stack real |

El segundo criterio aprovecha algo que ya existe y que la historia no cubría:
la desactivación de cuentas de la migración `0037`. Con un solo rol, controlar
el acceso dejó de ser "quién ve qué" y pasó a ser "quién puede entrar".

---

## Resumen de lo que te pido

| Grupo | Historias | Qué decido yo | Qué decides tú |
|---|---|---|---|
| 1 | 11 | Nada: es cambiar el actor | Aprobado `"Como Administradora"` con mayúscula |
| 2 | 2 | Nada | Si en HU-40 se conserva "o nueva colaboradora" |
| 3 | 3 | Nada | **HU-35**: aceptar que pierde el criterio de escalamiento de privilegios. **HU-34** y **HU-36**: aceptar los criterios de reemplazo |

Ninguna de las 42 historias se elimina y ninguna épica cambia. El alcance sigue
siendo HU-01 a HU-42.
