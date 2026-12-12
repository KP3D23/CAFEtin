# CONTEXTO.md — Estado Técnico del Proyecto CAFEtin

> Última actualización: 2026-12-12 · Rama: `main` (`https://github.com/KP3D23/CAFEtin.git`) · Backend: Supabase (`https://rdoecgupwqhzrxfbrbrf.supabase.co`)

## 1. Estructura de Archivos
- **`index.html`**: Interfaz única (SPA estática) con pantalla de login, Módulo 1 **Cafetín** (`#nav-admin`, `#panel-*`), Módulo 2 **Bolsas** (`#bolsas-wrapper`, `#nav-bolsas`, `.b-panel`) y modales compartidos/específicos (incluyendo `#modal-recibo-bolsas`, `#modal-wa-cafetin`, `#modal-wa-individual`, `#modal-wa-centro`, `#modal-abono-prov-bolsas`, `#modal-nuevo-prod-bolsas`, `#modal-editar-cuenta-bolsas`, `#modal-eliminar-prod-bolsas`).
- **`app.js`** *(v24)*: Cliente Supabase (`db`), autenticación por roles (`ADMIN`, `PASTOR`, `COBRADOR`, `BOLSAS`, `BOLSAS_VENDEDOR`), utilidades de modales y Consola SQL (`ejecutar_sql_admin`), y toda la lógica del módulo **Cafetín**.
- **`bolsas.js`** *(v12)*: Lógica exclusiva del módulo **Bolsas** (roles `BOLSAS` y `BOLSAS_VENDEDOR`), conversión BCV/USDT, POS con tarifas y facturas históricas, inventario con guardado masivo, deudores FIFO, flujo de aprobación de cobros, exportación a Excel (`.csv`), WhatsApp y generador de Nota de Entrega en imagen PNG (`<canvas>`).
- **`style.css`** *(v6)*: Estilos oscuros responsivos para ambos módulos + badges de moneda/estado, filas modificadas de inventario y tarjeta blanca imprimible/compartible `.recibo-preview-card`.

---

## 2. Roles y Permisos (tabla `roles`: `user_id`, `rol`)
| Rol | Módulo | Vistas y permisos |
|---|---|---|
| `ADMIN` | Cafetín | Dashboard, Punto de Venta, Inventario, Deudores, Fondo Pastor, Libro Mayor, Consola SQL. |
| `PASTOR` | Cafetín | Dashboard, Fondo Pastor, Libro Mayor. |
| `COBRADOR` | Cafetín | Solo Deudores. |
| `BOLSAS` (Jefe) | Bolsas | `📊 Menú`, `🧾 Facturación`, `📦 Inventario`, `👥 Deudores`, `⏳ Por Aprobar`, `📒 Historial`. Puede aprobar/rechazar cobros, anular facturas, eliminar movimientos y registrar compras/abonos a proveedor. **Sin Consola SQL visible.** |
| `BOLSAS_VENDEDOR` | Bolsas | `📊 Menú`, `🧾 Facturación`, `👥 Deudores`, `📒 Historial`. Puede facturar (contado/crédito), registrar **solo Gastos Operativos**, y **reportar cobros** de deudas (quedan `PENDIENTE` hasta aprobación del jefe). No ve Inventario, Por Aprobar ni botones de Anular/Eliminar. |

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
