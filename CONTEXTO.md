# CONTEXTO.md — Estado Técnico del Proyecto CAFEtin

> Última actualización: 2026-12-15 · Rama: `main` (`https://github.com/KP3D23/CAFEtin.git`) · Backend: Supabase (`https://rdoecgupwqhzrxfbrbrf.supabase.co`)

## 1. Estructura de Archivos
- **`index.html`**: Interfaz única (SPA estática) con pantalla de login, Hub Super Usuario (`#superadmin-hub`), Módulo 1 **Cafetín** (`#nav-admin`, `#panel-*`), Módulo 2 **Bolsas** (`#bolsas-wrapper`, `#nav-bolsas`, `.b-panel`), Módulo 3 **Espacio Personal** (`#personal-wrapper`, `#nav-personal`, `.p-panel`) y modales.
- **`app.js`** *(v27)*: Cliente Supabase (`db`), autenticación por roles (`SUPERADMIN`, `ADMIN`, `PASTOR`, `COBRADOR`, `BOLSAS`, `BOLSAS_VENDEDOR`, `PERSONAL_PEDIDOS`), selector de espacios del Super Usuario (`#btn-superadmin-hub`, `seleccionarEspacioSuperAdmin`, `volverAlHubSuperAdmin`, toggle de clase `body.personal-glass-mode`), utilidades de modales/Consola SQL y toda la lógica del módulo **Cafetín**.
- **`bolsas.js`** *(v12)*: Lógica exclusiva del módulo **Bolsas** (roles `BOLSAS` y `BOLSAS_VENDEDOR`), conversión BCV/USDT, POS con tarifas y facturas históricas, inventario con guardado masivo, deudores FIFO, flujo de aprobación de cobros, exportación a Excel (`.csv`), WhatsApp y generador de Nota de Entrega en imagen PNG (`<canvas>`).
- **`personal.js`** *(v10)*: Lógica exclusiva del **Espacio Personal (Kawa)** y **Pedidos Pendientes (Kawa + Leidy)**, interfaz **Glassy Dashboard V2 (Verde Turquesa Cristal Espejo)** con saludo dinámico, gráficos SVG en vivo, 3 bloques separados en BCV/USDT (**💵 Mi Dinero Disponible**, **📥 Me Deben**, **📤 Debo**) con **fórmulas tipo Excel** (`=(3992-6+13-1)`), ventas/gastos diarios diferenciados por negocio (**KP3D**, **Bolsas**, **Otro**) con vistas calendario `Hoy / Semana (Lun–Dom) / Mes (1–30/31 con selector) / Año / Todo`, capturas históricas con Excel, cálculo semanal del **10% Diezmos separado por negocio** y pestaña **🖨️ Pedidos** sincronizada automáticamente con **📥 Me Deben**.
- **`style.css`** *(v10)*: Estilos oscuros responsivos para Cafetín, Bolsas y Hub Super Usuario + tema **Glassy Dashboard V2 Verde Turquesa Cristal Espejo** estrictamente aislado bajo `body.personal-glass-mode` para Espacio Personal y tarjetas de Pedidos, badges de moneda/estado y tarjeta blanca `.recibo-preview-card`.

---

## 2. Roles y Permisos (tabla `roles`: `user_id`, `rol`)
| Rol | Módulo | Vistas y permisos |
|---|---|---|
| `SUPERADMIN` | Todos | Índice inicial con 4 espacios (`Cafetín Admin`, `Bolsas Vendedor`, `Bolsas Admin`, `Espacio Personal`) + botón `🏠 Espacios` en el header para alternar sin cerrar sesión (`kawa@cafetin.com`). |
| `ADMIN` | Cafetín | Dashboard, Punto de Venta, Inventario, Deudores, Fondo Pastor, Libro Mayor, Consola SQL. |
| `PASTOR` | Cafetín | Dashboard, Fondo Pastor, Libro Mayor. |
| `COBRADOR` | Cafetín | Solo Deudores. |
| `BOLSAS` (Jefe) | Bolsas | `📊 Menú`, `🧾 Facturación`, `📦 Inventario`, `👥 Deudores`, `⏳ Por Aprobar`, `📒 Historial`. Puede aprobar/rechazar cobros, anular facturas, eliminar movimientos y registrar compras/abonos a proveedor. **Sin Consola SQL visible.** |
| `BOLSAS_VENDEDOR` | Bolsas | `📊 Menú`, `🧾 Facturación`, `👥 Deudores`, `📒 Historial`. Puede facturar (contado/crédito), registrar **solo Gastos Operativos**, y **reportar cobros** de deudas (quedan `PENDIENTE` hasta aprobación del jefe). No ve Inventario, Por Aprobar ni botones de Anular/Eliminar. |
| `PERSONAL_PEDIDOS` | Personal (solo Pedidos) | Acceso exclusivo a la pestaña `🖨️ Pedidos` en tema Glassy turquesa (`leidy@cafetin.com`): puede crear, editar, marcar pagado/listo y eliminar pedidos 3D (descripción, foto, URL MakerWorld, precio, pago). Sin acceso a Balance, Diario, Diezmos, Capturas, Cafetín ni Bolsas. |

---

## 3. Tablas de Supabase

### Módulo Cafetín *(EN PRODUCCIÓN — no tocar datos sin autorización)*
- `caja_principal` (`id=1`): `banco`, `efectivo`, `usdt` (legacy), `usdt_francisco`, `usdt_carlos`. *(Si `usdt` legacy > 0 se muestra aparte y sigue sumando a Caja Total).*
- `inventario`: `id`, `nombre`, `costo_compra`, `precio_venta`, `stock`.
- `ventas_registro`: `id`, `fecha`, `producto`, `ganancia_neta`, `cliente`, `total`, `metodo_pago` (`BANCO`, `EFECTIVO`, `USDT_FRANCISCO`, `USDT_CARLOS`, `CREDITO`), `referencia`, `monto_bs`, `cerrado`.
- `deudores`: `id`, `nombre`, `deuda_acumulada`. *(Fechas de crédito cruzadas en lectura desde `ventas_registro`).*
- `historial_deudores`: `id`, `fecha`, `deudor_nombre`, `monto`, `metodo_pago`, `referencia`, `monto_bs`, `usuario`.
- `movimientos_caja`: `id`, `fecha`, `tipo`, `monto`, `bolsillo`, `concepto`, `usuario`.
- `cuenta_pastor` (`id=1`): `saldo_acumulado`.
- `cierres_semanales`: `id`, `fecha`, `ganancia_total`, `porcion_pastor`, `venta_total` *(opcional con cálculo histórico en lectura)*.
- `historial_pastor`: `id`, `fecha`, `monto`, `concepto`, `usuario`.

### Módulo Bolsas *(100% aislado de Cafetín)*
- `bolsas_caja` (`id=1`): usada **solo** para guardar tasas (`tasa_usdt`, `tasa_bcv`). **No se usa saldo automático de caja.**
- `bolsas_inventario`: `id`, `orden`, `categoria`, `nombre`, `costo` (USDT), `precio_venta` (Normal BCV), `precio_especial` (Especial BCV), `cantidad` (en millares; `0.1` = 1 paquete), `updated_at`. *(35 productos en orden Excel).*
- `bolsas_facturas`: `id`, `fecha`, `cliente`, `productos` (incluye tags `[Esp.]`, `[Divisa +5%]`, `[Hist.]`), `total_original`, `saldo_pendiente`, `ganancia` (USDT), `metodo_pago` (`CONTADO`/`CREDITO`), `monto_bs_ref`, `nota_ref`, `pagada`, y columnas opcionales `moneda` / `vendedor` *(con respaldo automático en tags)*.
- `bolsas_abonos`: `id`, `fecha`, `cliente`, `monto_usd`, `monto_bs_ref`, `nota_ref`, y columnas opcionales `estado` (`PENDIENTE`/`APROBADO`/`RECHAZADO`), `cobrado_por`, `moneda`, `motivo_rechazo` *(con respaldo automático en `nota_ref`)*.
- `bolsas_movimientos`: `id`, `fecha`, `tipo` (`GASTO`, `COMPRA`, `PAGO_PROVEEDOR`), `concepto`, `monto`, y columnas opcionales `moneda`, `registrado_por` *(con respaldo en `concepto`)*.
- `bolsas_por_cobrar`: `id`, `concepto`, `monto`, `updated_at`, opcional `moneda` *(respaldo `[USDT]`/`[BCV]` en `concepto`)*.
- `bolsas_proveedores`: `id`, `nombre`, `deuda`, `updated_at`, opcional `moneda` *(respaldo `[USDT]`/`[BCV]` en `nombre`)*.
- `bolsas_clientes_especiales`: `id`, `nombre` (tarifa Especial ×1.65 BCV; actualmente incluye `Rincón del Grano`).
- `bolsas_inventario_historial`: `id`, `fecha`, `total_inventario`, `total_me_deben`, `total_debo`, `capital_total`, `ganancia_operativa`, `variacion_capital`, `detalle_json`.

### Módulo Espacio Personal (`personal_*`, exclusivo `SUPERADMIN`)
- `personal_config` (`id=1`): `tasa_usdt`, `tasa_bcv`, `saldo_diezmos`, `saldo_diezmos_kp3d`, `saldo_diezmos_bolsas`, `saldo_diezmos_otro`.
- `personal_cuentas`: `id`, `tipo` (`MI_DINERO`/`ME_DEBEN`/`DEBO`, con respaldo automático `[DISPONIBLE]`), `descripcion`, `monto`, `moneda` (`BCV`/`USDT`), `orden`, `updated_at`, opcional `formula` *(con respaldo automático `[FX:...]` en `descripcion` sin SQL obligatorio)*.
- `personal_ventas`: `id`, `fecha`, `negocio` (`KP3D`/`BOLSAS`/`OTRO`), `descripcion`, `costo`, `venta`, `ganancia`, `moneda`, `cerrado`.
- `personal_gastos`: `id`, `fecha`, `negocio` (`KP3D`/`BOLSAS`/`OTRO`), `concepto`, `monto`, `moneda`, `cerrado`.
- `personal_cierres`: `id`, `fecha`, `tasa_usdt`, `tasa_bcv`, `total_me_deben`, `total_debo`, `balance_neto`, `variacion_balance`, `ventas_periodo`, `ganancia_periodo`, `gastos_periodo`, `detalle_json`.
- `personal_diezmos_cierres`: `id`, `fecha`, `negocio` (`KP3D`/`BOLSAS`/`OTRO`), `ventas_total`, `ganancia_bruta`, `gastos_total`, `ganancia_neta`, `monto_diezmo`.
- `personal_diezmos_pagos`: `id`, `fecha`, `negocio` (`KP3D`/`BOLSAS`/`OTRO`), `monto`, `nota`.
- `personal_pedidos`: `id`, `fecha`, `descripcion`, `imagen_url` (Data URL JPEG comprimida), `makerworld_url`, `precio`, `moneda` (`BCV`/`USDT`), `estado_pago` (`PAGADO`/`PENDIENTE`), `cuando_paga`, `estado_pedido` (`PENDIENTE`/`IMPRIMIENDO`/`LISTO`), `creado_por`, `updated_at`. *(Acceso RLS vía función `SECURITY DEFINER` `puede_gestionar_personal_pedidos()` + trigger `trg_sync_pedido_a_medeben` que agrega/actualiza/quita automáticamente pedidos pendientes de pago en `personal_cuentas` como `ME_DEBEN` con tag interno `[PED:id]`).*

---

## 4. Reglas de Negocio Clave

### Bolsas
1. **Consolidación en USDT sin Caja automática:**
   - `Capital Total (USDT) = Inventario (USDT) + Por Cobrar y Saldos (USDT) − Por Pagar (USDT)`.
   - Cobrar o abonar una factura **no** suma a ninguna caja automática; solo cancela/descuenta la deuda. Saldos reales (`BANCO`, `BINANCE`, `EFECTIVO`, `FRANELAS` en USDT; `TINAS` en BCV) se actualizan manualmente en *Por Cobrar y Saldos*.
   - Conversión en balance: `monto_BCV × (tasa_bcv / tasa_usdt)`. En **Deudores** cada cliente muestra solo su moneda original (`BCV` o `USDT`), sin conversión.
2. **Tasas (`tasa_usdt`, `tasa_bcv`):** solo actualizan costos/balances; **nunca sobrescriben precios de venta** (los precios se editan manualmente y se guardan en lote con `💾 Guardar Cambios`).
3. **Tarifas POS y candado Carlos Alberto:**
   - `NORMAL` (BCV) y `ESPECIAL` (BCV, auto-activada para clientes en `bolsas_clientes_especiales`).
   - `DIVISA (+5% USDT)` está **bloqueada exclusivamente para `Carlos Alberto`** (se activa solo al escribir ese nombre, se desactiva al cambiarlo y bloquea el cobro si el cliente no coincide).
4. **Cobros FIFO y Aprobación de Vendedores:**
   - El jefe (`BOLSAS`) abona directo (FIFO a la factura más antigua de la misma moneda).
   - El vendedor (`BOLSAS_VENDEDOR`) crea un registro `PENDIENTE` en `bolsas_abonos` con su nombre (`cobrado_por`) sin descontar deuda; el cliente muestra franja amarilla `⏳ Cobro reportado` para evitar cobro doble, y el jefe aprueba (aplica FIFO) o rechaza en `⏳ Por Aprobar`.
5. **Facturas históricas y recibos:** el POS permite fecha manual y casilla *Factura histórica (no descontar inventario)*. Al facturar (y en Historial) abre **Nota de Entrega** con exportación a PNG (`<canvas>`) o texto WhatsApp.
6. **Teléfonos WhatsApp:** guardados localmente en `localStorage` (`bolsas_wa_telefonos_v1` y `cafetin_wa_telefonos_v1`), con normalización venezolana (`0412...` → `58412...`).

### Cafetín
1. **Caja separada en USDT:** `banco`, `efectivo`, `usdt_francisco`, `usdt_carlos` (+ soporte legacy `usdt`).
2. **Deudores:** ordenables por alfabético, monto o fecha (cruzada desde `ventas_registro`) + cobro individual por WhatsApp (`"Buen día hermano, le recordamos su cuenta pendiente de $XX.XX en el cafetín CDO"`).
3. **Fondo Pastor:** 25% de la ganancia neta de ventas con `cerrado = false`, todos los montos a 2 decimales, mostrando `Venta Total`, `Ganancia Neta` y `25% Pastor` por cierre + vista en curso sin cerrar.

---

## 5. Estado Actual de Datos Cargados (Corte 10 Dic 2026 — Bolsas)
- **Inventario (`bolsas_inventario`):** 35 productos (incluyendo `2 KG PREMIUN`, `10 KG PREMIUN`, `15 KG PREMIUN`) = **`$6,551.71` USDT**.
- **Por Cobrar externo (`bolsas_por_cobrar`):** `BANCO $105 USDT`, `BINANCE $267 USDT`, `EFECTIVO $1,502 USDT`, `FRANELAS $75 USDT`, `TINAS $330 BCV`.
- **Por Pagar (`bolsas_proveedores`):** `CEDIPLAST $4,072.20 USDT`, `VENTA LOCAL $4,000.00 USDT`.
- **Deudores (`bolsas_facturas` históricas, `ganancia = 0`):** 55 facturas pendientes de 36 clientes = **`$1,754.94` BCV + `$127.51` USDT (`Carlos Alberto`)** (total nominal `$1,882.45`).
- **Capital consolidado al 10/12:** **`$2,319.61` USDT**.
