/* =========================================================
   MODULO EXCLUSIVO: SISTEMA DE BOLSAS (ROL 'BOLSAS')
   - Sin caja automatica (saldos manuales en Por Cobrar/Saldos)
   - Consolidacion contable en USDT con soporte BCV / USDT
   - Tarifa Divisa (+5% USDT) bloqueada solo para Carlos Alberto
   - Soporte de facturas historicas, guardado masivo e historial
   ========================================================= */

let bolsasInventario = [];
let bolsasCarrito = [];
let bolsasProveedores = [];
let bolsasPorCobrarExterno = [];
let bolsasFacturasPendientes = [];
let bolsasTodasFacturas = [];
let bolsasTodosMovimientos = [];
let bolsasTodosAbonos = [];
let bolsasCortesHistorial = [];
let bolsasClientesEspeciales = [];

let tasaUsdtActual = 1090;
let tasaBcvActual = 922;
let tarifaActivaBolsas = 'NORMAL';
let vistaGananciasActual = 'cierre';
let periodoResumenActual = 'semana';
let subtabHistorialBolsas = 'facturas';

let bAbonoClienteActual = '';
let bAbonoMaxActual = 0;
let bAbonoMonedaActual = 'BCV';

let bAbonoProvIdActual = null;
let bAbonoProvNombreActual = '';
let bAbonoProvMaxActual = 0;
let bAbonoProvMonedaActual = 'USDT';

let bEditCuentaTipo = '';
let bEditCuentaId = null;

const dirtyInventoryIds = new Set();
const tablasSinColumnaMoneda = {};

/* =========================================================
   0. UTILIDADES GENERALES Y MONEDA (BCV / USDT)
   ========================================================= */
function escHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function parseNum(val) {
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    if (!val) return 0;
    const n = parseFloat(String(val).replace(',', '.'));
    return isNaN(n) ? 0 : n;
}

function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
}

function hoyLocalYYYYMMDD() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
}

function esCarlosAlberto(nombre) {
    return (nombre || '').trim().toLowerCase() === 'carlos alberto';
}

function convertirAUsdt(monto, moneda) {
    const m = parseNum(monto);
    if (moneda === 'USDT') return round2(m);
    const ratio = (tasaUsdtActual > 0) ? (tasaBcvActual / tasaUsdtActual) : 1;
    return round2(m * ratio);
}

function convertirDesdeUsdt(montoUsdt, monedaDestino) {
    const m = parseNum(montoUsdt);
    if (monedaDestino === 'USDT') return round2(m);
    const ratio = (tasaBcvActual > 0) ? (tasaUsdtActual / tasaBcvActual) : 1;
    return round2(m * ratio);
}

function badgeMonedaHtml(moneda) {
    if (moneda === 'USDT') {
        return '<span class="badge-moneda badge-usdt">USDT</span>';
    }
    return '<span class="badge-moneda badge-bcv">BCV</span>';
}

function extraerInfoMoneda(texto, columnaMoneda, defecto) {
    const raw = String(texto || '').trim();
    const tieneTagBcv = /\s*\[BCV\]$/i.test(raw);
    const tieneTagUsdt = /\s*\[USDT\]$/i.test(raw);
    const textoLimpio = raw.replace(/\s*\[(BCV|USDT)\]$/i, '').trim();

    let moneda = defecto || 'USDT';
    if (columnaMoneda === 'USDT' || columnaMoneda === 'BCV') {
        moneda = columnaMoneda;
    } else if (tieneTagBcv) {
        moneda = 'BCV';
    } else if (tieneTagUsdt) {
        moneda = 'USDT';
    }
    return { textoLimpio: textoLimpio, moneda: moneda };
}

function obtenerMonedaFactura(fac) {
    if (fac && (fac.moneda === 'USDT' || fac.moneda === 'BCV')) {
        return fac.moneda;
    }
    const prod = String((fac && fac.productos) || '');
    if (prod.indexOf('[Divisa') !== -1 || prod.indexOf('[USDT]') !== -1) {
        return 'USDT';
    }
    return 'BCV';
}

function esErrorColumnaMoneda(error) {
    if (!error) return false;
    const msg = String(error.message || '') + ' ' + String(error.details || '');
    return error.code === 'PGRST204' || msg.toLowerCase().indexOf('moneda') !== -1;
}

async function dbInsertConMoneda(tabla, payload, campoTexto, moneda, omitirTagFallback) {
    if (!tablasSinColumnaMoneda[tabla]) {
        const conMoneda = Object.assign({}, payload, { moneda: moneda });
        const res = await db.from(tabla).insert([conMoneda]);
        if (!res.error) return res;
        if (!esErrorColumnaMoneda(res.error)) return res;
        tablasSinColumnaMoneda[tabla] = true;
    }

    const fallbackPayload = Object.assign({}, payload);
    if (!omitirTagFallback && campoTexto && fallbackPayload[campoTexto]) {
        const limpio = String(fallbackPayload[campoTexto]).replace(/\s*\[(BCV|USDT)\]$/i, '').trim();
        fallbackPayload[campoTexto] = limpio + ' [' + moneda + ']';
    }
    return await db.from(tabla).insert([fallbackPayload]);
}

async function dbUpdateConMoneda(tabla, id, payload, campoTexto, moneda, omitirTagFallback) {
    if (!tablasSinColumnaMoneda[tabla]) {
        const conMoneda = Object.assign({}, payload, { moneda: moneda });
        const res = await db.from(tabla).update(conMoneda).eq('id', id);
        if (!res.error) return res;
        if (!esErrorColumnaMoneda(res.error)) return res;
        tablasSinColumnaMoneda[tabla] = true;
    }

    const fallbackPayload = Object.assign({}, payload);
    if (!omitirTagFallback && campoTexto && fallbackPayload[campoTexto]) {
        const limpio = String(fallbackPayload[campoTexto]).replace(/\s*\[(BCV|USDT)\]$/i, '').trim();
        fallbackPayload[campoTexto] = limpio + ' [' + moneda + ']';
    }
    return await db.from(tabla).update(fallbackPayload).eq('id', id);
}

function formatearMillaresYPaquetes(cantMillares) {
    const m = round2(cantMillares);
    const paq = Math.round(m * 10);
    if (m === 1) return '1 millar (10 paq.)';
    if (m === 0.5) return '1/2 millar (5 paq.)';
    if (m < 1) return m + ' millar (' + paq + ' paq.)';
    return m + ' millares (' + paq + ' paq.)';
}

function setBtnLoading(btnId, loading, textoCargando) {
    const btn = typeof btnId === 'string' ? document.getElementById(btnId) : btnId;
    if (!btn) return;
    if (loading) {
        if (!btn.dataset.origText) btn.dataset.origText = btn.innerText;
        btn.disabled = true;
        if (textoCargando) btn.innerText = textoCargando;
    } else {
        btn.disabled = false;
        if (btn.dataset.origText) {
            btn.innerText = btn.dataset.origText;
            delete btn.dataset.origText;
        }
    }
}

/* =========================================================
   1. INICIALIZACION, ROLES Y NAVEGACION
   ========================================================= */
function esVendedorBolsas() {
    return typeof currentRole !== 'undefined' && currentRole === 'BOLSAS_VENDEDOR';
}

function esJefeBolsas() {
    return !esVendedorBolsas();
}

function obtenerNombreUsuarioBolsas() {
    if (typeof currentUser !== 'undefined' && currentUser && currentUser.email) {
        return currentUser.email.split('@')[0];
    }
    return 'Usuario';
}

function parsearMetaAbono(abono) {
    const rawNota = String((abono && abono.nota_ref) || '');
    let estado = (abono && abono.estado) ? String(abono.estado).toUpperCase() : '';
    let cobradoPor = (abono && abono.cobrado_por) ? String(abono.cobrado_por).trim() : '';
    let moneda = (abono && (abono.moneda === 'USDT' || abono.moneda === 'BCV')) ? abono.moneda : '';
    let motivoRechazo = (abono && abono.motivo_rechazo) ? String(abono.motivo_rechazo).trim() : '';

    if (!estado) {
        if (/\[PENDIENTE\]/i.test(rawNota)) estado = 'PENDIENTE';
        else if (/\[RECHAZADO\]/i.test(rawNota)) estado = 'RECHAZADO';
        else estado = 'APROBADO';
    }

    if (!cobradoPor) {
        const mPor = rawNota.match(/\[Por:\s*([^\]]+)\]/i);
        if (mPor) cobradoPor = mPor[1].trim();
    }

    if (!moneda) {
        if (/\[USDT\]/i.test(rawNota)) moneda = 'USDT';
        else moneda = 'BCV';
    }

    if (!motivoRechazo) {
        const mMot = rawNota.match(/\[Motivo:\s*([^\]]+)\]/i);
        if (mMot) motivoRechazo = mMot[1].trim();
    }

    const notaLimpia = rawNota
        .replace(/\s*\[(PENDIENTE|APROBADO|RECHAZADO|BCV|USDT)\]/gi, '')
        .replace(/\s*\[Por:\s*[^\]]+\]/gi, '')
        .replace(/\s*\[Motivo:\s*[^\]]+\]/gi, '')
        .trim();

    return {
        estado: estado,
        cobradoPor: cobradoPor,
        moneda: moneda,
        motivoRechazo: motivoRechazo,
        notaLimpia: notaLimpia
    };
}

function obtenerVendedorFactura(fac) {
    if (fac && fac.vendedor) return String(fac.vendedor).trim();
    const rawNota = String((fac && fac.nota_ref) || '');
    const m = rawNota.match(/\[Vend:\s*([^\]]+)\]/i);
    return m ? m[1].trim() : '';
}

function limpiarNotaFactura(nota) {
    return String(nota || '').replace(/\s*\[Vend:\s*[^\]]+\]/gi, '').trim();
}

function extraerMetaMovimiento(m) {
    const raw = String((m && m.concepto) || '');
    const infoMon = extraerInfoMoneda(raw, m ? m.moneda : null, 'USDT');
    let registradoPor = (m && m.registrado_por) ? String(m.registrado_por).trim() : '';
    let limpio = infoMon.textoLimpio;
    const matchPor = limpio.match(/\s*\[Por:\s*([^\]]+)\]/i);
    if (matchPor) {
        if (!registradoPor) registradoPor = matchPor[1].trim();
        limpio = limpio.replace(/\s*\[Por:\s*[^\]]+\]/gi, '').trim();
    }
    return {
        textoLimpio: limpio,
        moneda: infoMon.moneda,
        registradoPor: registradoPor
    };
}

function aplicarPermisosRolBolsas() {
    const esVend = esVendedorBolsas();
    const btnInv = document.getElementById('btn-nav-b-inventario');
    const btnAprob = document.getElementById('btn-nav-b-aprobaciones');
    const accJefe = document.getElementById('b-dash-acciones-jefe');
    const btnDrawer = document.getElementById('btn-toggle-drawer-bolsas');
    const selTipoMov = document.getElementById('b-mov-tipo');
    const alertaAprob = document.getElementById('b-alerta-aprobaciones');

    if (btnInv) btnInv.style.display = esVend ? 'none' : '';
    if (btnAprob) btnAprob.style.display = esVend ? 'none' : '';
    if (accJefe) accJefe.style.display = 'block';
    if (btnDrawer) {
        btnDrawer.innerText = esVend
            ? '💸 Registrar Gasto ▼'
            : '💸 Registrar Gasto / Compra / Abono Proveedor ▼';
    }
    if (selTipoMov) {
        Array.from(selTipoMov.options).forEach(function (opt) {
            if (opt.value !== 'GASTO') {
                opt.hidden = esVend;
                opt.disabled = esVend;
            }
        });
        if (esVend) selTipoMov.value = 'GASTO';
    }
    if (esVend && alertaAprob) alertaAprob.style.display = 'none';
}

window.iniciarModuloBolsas = function () {
    aplicarPermisosRolBolsas();
    inicializarFechaPosBolsas();
    mostrarPanelBolsas('b-dashboard');
    cargarTodoBolsas();
};

function inicializarFechaPosBolsas() {
    const elFecha = document.getElementById('b-pos-fecha');
    if (elFecha && !elFecha.value) {
        elFecha.value = hoyLocalYYYYMMDD();
    }
}

window.mostrarPanelBolsas = function (panelId) {
    if (esVendedorBolsas() && (panelId === 'b-inventario' || panelId === 'b-aprobaciones')) {
        panelId = 'b-dashboard';
    }

    document.querySelectorAll('.b-panel').forEach(function (p) {
        p.style.display = 'none';
    });
    const target = document.getElementById(panelId);
    if (target) {
        target.style.display = 'block';
    }

    document.querySelectorAll('#nav-bolsas .btn-sec').forEach(function (btn) {
        btn.classList.remove('active');
    });
    const activeBtn = document.getElementById('btn-nav-' + panelId);
    if (activeBtn) {
        activeBtn.classList.add('active');
    }

    if (panelId === 'b-pos') {
        inicializarFechaPosBolsas();
        actualizarEstadoBotonDivisa();
    }
    if (panelId === 'b-aprobaciones') {
        renderAprobacionesBolsas();
    }
    if (panelId === 'b-historial') {
        renderHistorialBolsas();
    }
};

window.cargarTodoBolsas = async function () {
    aplicarPermisosRolBolsas();
    await cargarConfigTasasBolsas();
    await Promise.all([
        cargarInventarioBolsas(),
        cargarPorCobrarExterno(),
        cargarProveedoresBolsas(),
        cargarDeudoresBolsas(),
        cargarClientesEspeciales()
    ]);
    recalcularCapitalBolsas(false);
    await cargarCortesInventario();
    await cargarDashboardBolsas();
    renderDeudoresBolsas();
    renderAprobacionesBolsas();
    renderHistorialBolsas();
};

async function cargarConfigTasasBolsas() {
    try {
        const res = await db.from('bolsas_caja').select('tasa_usdt, tasa_bcv').eq('id', 1).maybeSingle();
        const cfg = res.data;
        if (cfg) {
            tasaUsdtActual = parseNum(cfg.tasa_usdt) || 1090;
            tasaBcvActual = parseNum(cfg.tasa_bcv) || 922;
            const elUsdt = document.getElementById('b-tasa-usdt');
            const elBcv = document.getElementById('b-tasa-bcv');
            if (elUsdt) elUsdt.value = tasaUsdtActual;
            if (elBcv) elBcv.value = tasaBcvActual;
        }
    } catch (e) {
        console.error('Error cargando tasas:', e);
    }
}

/* =========================================================
   2. DASHBOARD SEMANAL, MOVIMIENTOS Y GANANCIAS (USDT)
   ========================================================= */
window.toggleDrawerBolsas = function () {
    const drawer = document.getElementById('b-dash-drawer');
    if (drawer) {
        drawer.classList.toggle('open');
        const elFechaMov = document.getElementById('b-mov-fecha');
        if (elFechaMov && !elFechaMov.value) elFechaMov.value = hoyLocalYYYYMMDD();
        toggleTipoMovimientoBolsas();
    }
};

window.toggleTipoMovimientoBolsas = function () {
    const tipoEl = document.getElementById('b-mov-tipo');
    const conceptoEl = document.getElementById('b-mov-concepto');
    const provSelEl = document.getElementById('b-mov-proveedor-select');
    if (!tipoEl || !conceptoEl || !provSelEl) return;

    if (tipoEl.value === 'PAGO_PROVEEDOR') {
        conceptoEl.style.display = 'none';
        provSelEl.style.display = 'block';
        poblarSelectProveedoresMovimiento();
    } else {
        conceptoEl.style.display = 'block';
        provSelEl.style.display = 'none';
    }
};

function poblarSelectProveedoresMovimiento() {
    const sel = document.getElementById('b-mov-proveedor-select');
    if (!sel) return;
    sel.innerHTML = '';

    if (bolsasProveedores.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.innerText = 'No hay proveedores registrados';
        sel.appendChild(opt);
        return;
    }

    const opt0 = document.createElement('option');
    opt0.value = '';
    opt0.innerText = 'Selecciona un proveedor...';
    sel.appendChild(opt0);

    bolsasProveedores.forEach(function (p) {
        const info = extraerInfoMoneda(p.nombre, p.moneda, 'USDT');
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.innerText = info.textoLimpio + ' (Deuda: $' + parseNum(p.deuda).toFixed(2) + ' ' + info.moneda + ')';
        sel.appendChild(opt);
    });
}

window.cambiarPeriodoResumenBolsas = function (periodo) {
    periodoResumenActual = periodo;
    ['semana', 'mes', 'anio'].forEach(function (p) {
        const btn = document.getElementById('btn-res-' + p);
        if (btn) {
            btn.style.background = (p === periodo) ? '#38bdf8' : '#334155';
            btn.style.color = (p === periodo) ? '#0f172a' : '#f8fafc';
        }
    });
    renderResumenPeriodoDashboard();
};

function renderResumenPeriodoDashboard() {
    const ahora = new Date();
    let fechaInicio = new Date(ahora);
    let titulo = '';
    let sufijo = '';

    if (periodoResumenActual === 'semana') {
        fechaInicio.setDate(ahora.getDate() - 7);
        titulo = 'RESUMEN DE ESTA SEMANA (Últimos 7 días · USDT)';
        sufijo = 'Semana';
    } else if (periodoResumenActual === 'mes') {
        fechaInicio = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
        const nombresMes = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        titulo = 'RESUMEN DEL MES (' + nombresMes[ahora.getMonth()] + ' ' + ahora.getFullYear() + ' · USDT)';
        sufijo = 'Mes';
    } else {
        fechaInicio = new Date(ahora.getFullYear(), 0, 1);
        titulo = 'RESUMEN DEL AÑO ' + ahora.getFullYear() + ' (USDT)';
        sufijo = 'Año';
    }

    const elTit = document.getElementById('b-resumen-titulo');
    const elLblV = document.getElementById('b-lbl-res-ventas');
    const elLblC = document.getElementById('b-lbl-res-compras');
    const elLblG = document.getElementById('b-lbl-res-gastos');
    if (elTit) elTit.innerText = titulo;
    if (elLblV) elLblV.innerText = 'Ventas ' + sufijo + ' (USDT)';
    if (elLblC) elLblC.innerText = 'Compras ' + sufijo + ' (USDT)';
    if (elLblG) elLblG.innerText = 'Gastos ' + sufijo + ' (USDT)';

    let totalVentasUsdt = 0;
    let ventasBcv = 0;
    let ventasDivisa = 0;
    bolsasTodasFacturas.forEach(function (v) {
        if (new Date(v.fecha) >= fechaInicio) {
            const mon = obtenerMonedaFactura(v);
            const tot = parseNum(v.total_original);
            totalVentasUsdt = round2(totalVentasUsdt + convertirAUsdt(tot, mon));
            if (mon === 'USDT') ventasDivisa = round2(ventasDivisa + tot);
            else ventasBcv = round2(ventasBcv + tot);
        }
    });

    const elSemVentas = document.getElementById('b-sem-ventas');
    const elSemDetalle = document.getElementById('b-sem-ventas-detalle');
    if (elSemVentas) elSemVentas.innerText = totalVentasUsdt.toFixed(2);
    if (elSemDetalle) {
        const partes = [];
        if (ventasBcv > 0) partes.push('$' + ventasBcv.toFixed(2) + ' BCV');
        if (ventasDivisa > 0) partes.push('$' + ventasDivisa.toFixed(2) + ' USDT');
        elSemDetalle.innerText = partes.length > 0 ? partes.join(' + ') : ('Sin ventas en este período');
    }

    let totalCompras = 0;
    let totalGastos = 0;
    bolsasTodosMovimientos.forEach(function (m) {
        if (new Date(m.fecha) >= fechaInicio) {
            const info = extraerInfoMoneda(m.concepto, m.moneda, 'USDT');
            const montoUsdt = convertirAUsdt(m.monto, info.moneda);
            if (m.tipo === 'COMPRA') totalCompras = round2(totalCompras + montoUsdt);
            if (m.tipo === 'GASTO') totalGastos = round2(totalGastos + montoUsdt);
        }
    });

    const elSemCompras = document.getElementById('b-sem-compras');
    const elSemGastos = document.getElementById('b-sem-gastos');
    if (elSemCompras) elSemCompras.innerText = totalCompras.toFixed(2);
    if (elSemGastos) elSemGastos.innerText = totalGastos.toFixed(2);
}

window.cambiarVistaGanancias = function (vista) {
    vistaGananciasActual = vista;
    ['cierre', 'semanal', 'mensual', 'anual'].forEach(function (v) {
        const btn = document.getElementById('btn-gan-' + v);
        if (btn) {
            btn.style.background = (v === vista) ? '#38bdf8' : '#334155';
            btn.style.color = (v === vista) ? '#0f172a' : '#f8fafc';
        }
    });
    renderGananciasDashboard();
};

async function cargarDashboardBolsas() {
    try {
        const resultados = await Promise.all([
            db.from('bolsas_facturas').select('*').order('fecha', { ascending: false }),
            db.from('bolsas_movimientos').select('*').order('fecha', { ascending: false }),
            db.from('bolsas_abonos').select('*').order('fecha', { ascending: false })
        ]);

        bolsasTodasFacturas = resultados[0].data || [];
        bolsasTodosMovimientos = resultados[1].data || [];
        bolsasTodosAbonos = resultados[2].data || [];

        renderResumenPeriodoDashboard();
        renderGananciasDashboard();

        const cont = document.getElementById('b-lista-movimientos');
        if (!cont) return;
        cont.innerHTML = '';
        const ultMovs = bolsasTodosMovimientos.slice(0, 15);

        if (ultMovs.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; text-align:center;">Sin movimientos registrados a&uacute;n.</p>';
            return;
        }

        ultMovs.forEach(function (m) {
            const fechaStr = new Date(m.fecha).toLocaleDateString('es-VE');
            const info = extraerMetaMovimiento(m);
            const montoOrig = parseNum(m.monto);
            const equivHtml = info.moneda === 'BCV'
                ? '<small style="display:block; color:#94a3b8; font-size:0.76rem;">&approx; $' + convertirAUsdt(montoOrig, 'BCV').toFixed(2) + ' USDT</small>'
                : '';
            const quienTxt = info.registradoPor ? (' &middot; <small style="color:#cbd5e1;">👤 ' + escHtml(info.registradoPor) + '</small>') : '';

            let badgeColor = '#f87171';
            let etiqueta = 'GASTO';
            if (m.tipo === 'COMPRA') { badgeColor = '#facc15'; etiqueta = 'COMPRA'; }
            if (m.tipo === 'PAGO_PROVEEDOR') { badgeColor = '#38bdf8'; etiqueta = 'ABONO PROVEEDOR'; }

            cont.innerHTML +=
                '<div class="historial-item" style="border-left-color: ' + badgeColor + '; display:flex; justify-content:space-between; align-items:center; gap:10px;">' +
                    '<div>' +
                        '<small style="color:' + badgeColor + '; font-weight:bold;">' + etiqueta + '</small> &middot; ' +
                        '<small style="color:#94a3b8;">' + fechaStr + '</small>' + quienTxt + ' ' +
                        badgeMonedaHtml(info.moneda) + '<br>' +
                        '<strong style="color:#fff;">' + escHtml(info.textoLimpio) + '</strong>' +
                    '</div>' +
                    '<div style="text-align:right; white-space:nowrap;">' +
                        '<b style="color:#f87171; font-size:1.08rem;">-$' + montoOrig.toFixed(2) + '</b>' +
                        equivHtml +
                    '</div>' +
                '</div>';
        });
    } catch (e) {
        console.error('Error cargando dashboard bolsas:', e);
    }
}

function renderGananciasDashboard() {
    const ultimoCorte = bolsasCortesHistorial.length > 0 ? bolsasCortesHistorial[0] : null;
    const fechaCorte = ultimoCorte ? new Date(ultimoCorte.fecha) : new Date(0);

    let ganEnCurso = 0;
    let gastosEnCurso = 0;

    bolsasTodasFacturas.forEach(function (f) {
        if (new Date(f.fecha) > fechaCorte) {
            ganEnCurso = round2(ganEnCurso + parseNum(f.ganancia));
        }
    });
    bolsasTodosMovimientos.forEach(function (m) {
        if (m.tipo === 'GASTO' && new Date(m.fecha) > fechaCorte) {
            const info = extraerInfoMoneda(m.concepto, m.moneda, 'USDT');
            gastosEnCurso = round2(gastosEnCurso + convertirAUsdt(m.monto, info.moneda));
        }
    });

    const netaEnCurso = round2(ganEnCurso - gastosEnCurso);
    const elEnCurso = document.getElementById('b-ganancia-en-curso');
    if (elEnCurso) {
        elEnCurso.innerText = netaEnCurso.toFixed(2);
        elEnCurso.style.color = netaEnCurso >= 0 ? '#4ade80' : '#f87171';
    }

    const cont = document.getElementById('b-lista-ganancias');
    if (!cont) return;
    cont.innerHTML = '';

    if (vistaGananciasActual === 'cierre') {
        if (bolsasCortesHistorial.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; font-size:0.9rem;">A&uacute;n no has guardado cortes de inventario. Usa "Guardar Corte de Hoy" en Inventario para cerrar per&iacute;odo.</p>';
            return;
        }

        bolsasCortesHistorial.forEach(function (c, idx) {
            const fechaStr = new Date(c.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
            const ganOp = parseNum(c.ganancia_operativa);
            const varCap = parseNum(c.variacion_capital);
            const esUltimo = (idx === bolsasCortesHistorial.length - 1);
            const colorGan = ganOp >= 0 ? '#4ade80' : '#f87171';
            const signoCap = varCap >= 0 ? '+' : '';
            const detalleCap = esUltimo ? '(Corte inicial)' : ('| Var. Capital: ' + signoCap + '$' + varCap.toFixed(2));

            cont.innerHTML +=
                '<div class="historial-item" style="border-left-color: ' + colorGan + '; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
                    '<div>' +
                        '<strong style="color:#38bdf8;">Cierre ' + fechaStr + '</strong><br>' +
                        '<small style="color:#94a3b8;">Capital al cierre: $' + parseNum(c.capital_total).toFixed(2) + ' USDT ' + detalleCap + '</small>' +
                    '</div>' +
                    '<div style="text-align:right;">' +
                        '<small style="color:#94a3b8; display:block;">Ganancia Neta (USDT)</small>' +
                        '<strong style="font-size:1.15rem; color:' + colorGan + ';">$' + ganOp.toFixed(2) + '</strong>' +
                    '</div>' +
                '</div>';
        });
        return;
    }

    if (vistaGananciasActual === 'semanal') {
        const semanas = {};
        const getClaveSemana = function (fechaIso) {
            const d = new Date(fechaIso);
            const day = d.getDay();
            const diffLunes = d.getDate() - day + (day === 0 ? -6 : 1);
            const lunes = new Date(d.getFullYear(), d.getMonth(), diffLunes);
            const domingo = new Date(lunes);
            domingo.setDate(lunes.getDate() + 6);

            const key = lunes.getFullYear() + '-' + String(lunes.getMonth() + 1).padStart(2, '0') + '-' + String(lunes.getDate()).padStart(2, '0');
            const label = 'Del ' + lunes.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' }) + ' al ' + domingo.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' });
            return { key: key, label: label };
        };

        bolsasTodasFacturas.forEach(function (f) {
            const info = getClaveSemana(f.fecha);
            if (!semanas[info.key]) semanas[info.key] = { key: info.key, label: info.label, ventasUsdt: 0, ganBruta: 0, gastos: 0 };
            const mon = obtenerMonedaFactura(f);
            semanas[info.key].ventasUsdt = round2(semanas[info.key].ventasUsdt + convertirAUsdt(f.total_original, mon));
            semanas[info.key].ganBruta = round2(semanas[info.key].ganBruta + parseNum(f.ganancia));
        });

        bolsasTodosMovimientos.forEach(function (m) {
            if (m.tipo === 'GASTO') {
                const info = getClaveSemana(m.fecha);
                if (!semanas[info.key]) semanas[info.key] = { key: info.key, label: info.label, ventasUsdt: 0, ganBruta: 0, gastos: 0 };
                const minfo = extraerInfoMoneda(m.concepto, m.moneda, 'USDT');
                semanas[info.key].gastos = round2(semanas[info.key].gastos + convertirAUsdt(m.monto, minfo.moneda));
            }
        });

        const listaSem = Object.values(semanas).sort(function (a, b) { return b.key.localeCompare(a.key); }).slice(0, 12);
        if (listaSem.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; font-size:0.9rem;">No hay registros semanales a&uacute;n.</p>';
            return;
        }

        listaSem.forEach(function (s) {
            const neta = round2(s.ganBruta - s.gastos);
            const colorNeta = neta >= 0 ? '#4ade80' : '#f87171';
            cont.innerHTML +=
                '<div class="historial-item" style="border-left-color: ' + colorNeta + '; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
                    '<div>' +
                        '<strong style="color:#fff;">Semana ' + s.label + '</strong><br>' +
                        '<small style="color:#94a3b8;">Vendido: $' + s.ventasUsdt.toFixed(2) + ' USDT | Gan. Ventas: $' + s.ganBruta.toFixed(2) + ' | Gastos: -$' + s.gastos.toFixed(2) + '</small>' +
                    '</div>' +
                    '<div style="text-align:right;">' +
                        '<small style="color:#94a3b8; display:block;">Ganancia Neta (USDT)</small>' +
                        '<strong style="font-size:1.15rem; color:' + colorNeta + ';">$' + neta.toFixed(2) + '</strong>' +
                    '</div>' +
                '</div>';
        });
        return;
    }

    if (vistaGananciasActual === 'mensual') {
        const meses = {};
        const nombresMes = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

        const getClaveMes = function (fechaIso) {
            const d = new Date(fechaIso);
            const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
            const label = nombresMes[d.getMonth()] + ' ' + d.getFullYear();
            return { key: key, label: label };
        };

        bolsasTodasFacturas.forEach(function (f) {
            const info = getClaveMes(f.fecha);
            if (!meses[info.key]) meses[info.key] = { key: info.key, label: info.label, ventasUsdt: 0, ganBruta: 0, gastos: 0 };
            const mon = obtenerMonedaFactura(f);
            meses[info.key].ventasUsdt = round2(meses[info.key].ventasUsdt + convertirAUsdt(f.total_original, mon));
            meses[info.key].ganBruta = round2(meses[info.key].ganBruta + parseNum(f.ganancia));
        });

        bolsasTodosMovimientos.forEach(function (m) {
            if (m.tipo === 'GASTO') {
                const info = getClaveMes(m.fecha);
                if (!meses[info.key]) meses[info.key] = { key: info.key, label: info.label, ventasUsdt: 0, ganBruta: 0, gastos: 0 };
                const minfo = extraerInfoMoneda(m.concepto, m.moneda, 'USDT');
                meses[info.key].gastos = round2(meses[info.key].gastos + convertirAUsdt(m.monto, minfo.moneda));
            }
        });

        const listaMes = Object.values(meses).sort(function (a, b) { return b.key.localeCompare(a.key); }).slice(0, 12);
        if (listaMes.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; font-size:0.9rem;">No hay registros mensuales a&uacute;n.</p>';
            return;
        }

        listaMes.forEach(function (m) {
            const neta = round2(m.ganBruta - m.gastos);
            const colorNeta = neta >= 0 ? '#4ade80' : '#f87171';
            cont.innerHTML +=
                '<div class="historial-item" style="border-left-color: ' + colorNeta + '; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
                    '<div>' +
                        '<strong style="color:#facc15;">' + m.label + '</strong><br>' +
                        '<small style="color:#94a3b8;">Vendido: $' + m.ventasUsdt.toFixed(2) + ' USDT | Gan. Ventas: $' + m.ganBruta.toFixed(2) + ' | Gastos: -$' + m.gastos.toFixed(2) + '</small>' +
                    '</div>' +
                    '<div style="text-align:right;">' +
                        '<small style="color:#94a3b8; display:block;">Ganancia Neta (USDT)</small>' +
                        '<strong style="font-size:1.15rem; color:' + colorNeta + ';">$' + neta.toFixed(2) + '</strong>' +
                    '</div>' +
                '</div>';
        });
        return;
    }

    if (vistaGananciasActual === 'anual') {
        const anios = {};

        bolsasTodasFacturas.forEach(function (f) {
            const y = String(new Date(f.fecha).getFullYear());
            if (!anios[y]) anios[y] = { key: y, ventasUsdt: 0, ganBruta: 0, gastos: 0, compras: 0 };
            const mon = obtenerMonedaFactura(f);
            anios[y].ventasUsdt = round2(anios[y].ventasUsdt + convertirAUsdt(f.total_original, mon));
            anios[y].ganBruta = round2(anios[y].ganBruta + parseNum(f.ganancia));
        });

        bolsasTodosMovimientos.forEach(function (m) {
            const y = String(new Date(m.fecha).getFullYear());
            if (!anios[y]) anios[y] = { key: y, ventasUsdt: 0, ganBruta: 0, gastos: 0, compras: 0 };
            const minfo = extraerInfoMoneda(m.concepto, m.moneda, 'USDT');
            const mUsdt = convertirAUsdt(m.monto, minfo.moneda);
            if (m.tipo === 'GASTO') anios[y].gastos = round2(anios[y].gastos + mUsdt);
            if (m.tipo === 'COMPRA') anios[y].compras = round2(anios[y].compras + mUsdt);
        });

        const listaAnios = Object.values(anios).sort(function (a, b) { return b.key.localeCompare(a.key); });
        if (listaAnios.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; font-size:0.9rem;">No hay registros anuales a&uacute;n.</p>';
            return;
        }

        listaAnios.forEach(function (a) {
            const neta = round2(a.ganBruta - a.gastos);
            const colorNeta = neta >= 0 ? '#4ade80' : '#f87171';
            cont.innerHTML +=
                '<div class="historial-item" style="border-left-color: ' + colorNeta + '; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
                    '<div>' +
                        '<strong style="color:#38bdf8;">A&ntilde;o ' + a.key + '</strong><br>' +
                        '<small style="color:#94a3b8;">Vendido: $' + a.ventasUsdt.toFixed(2) + ' | Compras: $' + a.compras.toFixed(2) + ' | Gastos: -$' + a.gastos.toFixed(2) + '</small>' +
                    '</div>' +
                    '<div style="text-align:right;">' +
                        '<small style="color:#94a3b8; display:block;">Ganancia Neta (USDT)</small>' +
                        '<strong style="font-size:1.15rem; color:' + colorNeta + ';">$' + neta.toFixed(2) + '</strong>' +
                    '</div>' +
                '</div>';
        });
    }
}

window.registrarMovimientoBolsas = async function () {
    const tipo = esVendedorBolsas() ? 'GASTO' : document.getElementById('b-mov-tipo').value;
    const monto = parseNum(document.getElementById('b-mov-monto').value);
    const moneda = document.getElementById('b-mov-moneda') ? document.getElementById('b-mov-moneda').value : 'USDT';
    const fechaInput = document.getElementById('b-mov-fecha') ? document.getElementById('b-mov-fecha').value : '';
    const usuarioActual = obtenerNombreUsuarioBolsas();

    let concepto = '';
    let provSeleccionado = null;

    if (tipo === 'PAGO_PROVEEDOR') {
        const provId = document.getElementById('b-mov-proveedor-select').value;
        if (!provId) return alert('Selecciona un proveedor de la lista.');
        provSeleccionado = bolsasProveedores.find(function (p) { return String(p.id) === String(provId); });
        if (!provSeleccionado) return alert('Proveedor no encontrado.');
        const pInfo = extraerInfoMoneda(provSeleccionado.nombre, provSeleccionado.moneda, 'USDT');
        concepto = 'Abono a ' + pInfo.textoLimpio;
    } else {
        concepto = document.getElementById('b-mov-concepto').value.trim();
    }

    if (!concepto || monto <= 0) {
        return alert('Ingresa un concepto y un monto v\u00e1lido mayor a 0.');
    }

    setBtnLoading('btn-guardar-mov-bolsas', true, 'Guardando...');
    try {
        const payloadMov = { tipo: tipo, concepto: concepto, monto: monto };
        if (fechaInput && fechaInput !== hoyLocalYYYYMMDD()) {
            payloadMov.fecha = fechaInput + 'T12:00:00';
        }

        let resMov = await dbInsertConMoneda(
            'bolsas_movimientos',
            Object.assign({}, payloadMov, { registrado_por: usuarioActual }),
            'concepto',
            moneda,
            false
        );
        if (resMov.error && (resMov.error.code === 'PGRST204' || String(resMov.error.message || '').toLowerCase().indexOf('registrado_por') !== -1)) {
            resMov = await dbInsertConMoneda(
                'bolsas_movimientos',
                Object.assign({}, payloadMov, { concepto: concepto + ' [Por: ' + usuarioActual + ']' }),
                'concepto',
                moneda,
                false
            );
        }
        if (resMov.error) throw resMov.error;

        if (tipo === 'PAGO_PROVEEDOR' && provSeleccionado) {
            const pInfo = extraerInfoMoneda(provSeleccionado.nombre, provSeleccionado.moneda, 'USDT');
            let descuentoEnMonedaProv = monto;
            if (moneda !== pInfo.moneda) {
                const enUsdt = convertirAUsdt(monto, moneda);
                descuentoEnMonedaProv = convertirDesdeUsdt(enUsdt, pInfo.moneda);
            }
            const nuevaDeudaProv = Math.max(0, round2(parseNum(provSeleccionado.deuda) - descuentoEnMonedaProv));
            const resProv = await db
                .from('bolsas_proveedores')
                .update({ deuda: nuevaDeudaProv, updated_at: new Date().toISOString() })
                .eq('id', provSeleccionado.id);
            if (resProv.error) throw resProv.error;
        }

        document.getElementById('b-mov-concepto').value = '';
        document.getElementById('b-mov-monto').value = '';
        alert('Movimiento guardado correctamente.');
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error al guardar movimiento: ' + e.message);
    } finally {
        setBtnLoading('btn-guardar-mov-bolsas', false);
    }
};

/* =========================================================
   3. PUNTO DE VENTA (NORMAL / ESPECIAL / DIVISA EXCLUSIVO CARLOS ALBERTO)
   ========================================================= */
function esFacturaHistorica() {
    const chk = document.getElementById('b-pos-historica');
    return Boolean(chk && chk.checked);
}

window.toggleFacturaHistoricaBolsas = function () {
    filtrarCatalogoBolsas();
};

function obtenerPrecioProductoSegunTarifa(prod) {
    if (tarifaActivaBolsas === 'DIVISA') {
        const costoUsdt = parseNum(prod.costo);
        if (costoUsdt > 0) return round2(costoUsdt * 1.05);
        return parseNum(prod.precio_especial) || parseNum(prod.precio_venta);
    }
    if (tarifaActivaBolsas === 'ESPECIAL') {
        const esp = parseNum(prod.precio_especial);
        return esp > 0 ? esp : parseNum(prod.precio_venta);
    }
    return parseNum(prod.precio_venta);
}

function actualizarEstadoBotonDivisa() {
    const inputCli = document.getElementById('b-pos-cliente');
    const btnDiv = document.getElementById('btn-tarifa-divisa');
    if (!btnDiv) return;

    const esCarlos = esCarlosAlberto(inputCli ? inputCli.value : '');
    if (esCarlos) {
        btnDiv.classList.remove('btn-locked');
        btnDiv.innerText = '💵 Divisa +5% (USDT)';
    } else {
        btnDiv.classList.add('btn-locked');
        btnDiv.innerText = '🔒 Divisa +5% (Carlos A.)';
    }
}

window.cambiarTarifaBolsas = function (tarifa) {
    const inputCli = document.getElementById('b-pos-cliente');
    const nombreCliente = inputCli ? inputCli.value : '';

    if (tarifa === 'DIVISA' && !esCarlosAlberto(nombreCliente)) {
        alert('La tarifa Divisa (+5% USDT) es exclusiva de Carlos Alberto.\nEscribe "Carlos Alberto" en el campo Cliente para activarla.');
        return;
    }

    tarifaActivaBolsas = tarifa;
    actualizarEstadoBotonDivisa();

    const btnNorm = document.getElementById('btn-tarifa-normal');
    const btnEsp = document.getElementById('btn-tarifa-especial');
    const btnDiv = document.getElementById('btn-tarifa-divisa');
    const lblTot = document.getElementById('b-pos-total-lbl');

    if (btnNorm && btnEsp && btnDiv) {
        btnNorm.style.background = (tarifa === 'NORMAL') ? '#38bdf8' : '#334155';
        btnNorm.style.color = (tarifa === 'NORMAL') ? '#0f172a' : '#f8fafc';

        btnEsp.style.background = (tarifa === 'ESPECIAL') ? '#facc15' : '#334155';
        btnEsp.style.color = (tarifa === 'ESPECIAL') ? '#0f172a' : '#f8fafc';

        btnDiv.style.background = (tarifa === 'DIVISA') ? '#4ade80' : '#334155';
        btnDiv.style.color = (tarifa === 'DIVISA') ? '#0f172a' : '#f8fafc';
    }

    if (lblTot) {
        lblTot.innerText = (tarifa === 'DIVISA') ? 'TOTAL (USDT · Divisa +5%):' : 'TOTAL (BCV):';
    }

    bolsasCarrito.forEach(function (item) {
        const prod = bolsasInventario.find(function (p) { return p.id === item.id; });
        if (prod) {
            item.precio = obtenerPrecioProductoSegunTarifa(prod);
        }
    });

    filtrarCatalogoBolsas();
    renderCarritoBolsas();
};

window.verificarClienteEspecialAuto = function (nombreEscrito) {
    actualizarEstadoBotonDivisa();
    const limpio = (nombreEscrito || '').trim().toLowerCase();

    if (esCarlosAlberto(limpio)) {
        if (tarifaActivaBolsas !== 'DIVISA') cambiarTarifaBolsas('DIVISA');
        return;
    }

    const esEspecial = bolsasClientesEspeciales.some(function (c) {
        return c.nombre.trim().toLowerCase() === limpio;
    });

    if (tarifaActivaBolsas === 'DIVISA') {
        cambiarTarifaBolsas(esEspecial ? 'ESPECIAL' : 'NORMAL');
        return;
    }

    if (esEspecial && tarifaActivaBolsas === 'NORMAL') {
        cambiarTarifaBolsas('ESPECIAL');
    }
};

function renderCatalogoBolsas(lista) {
    const cont = document.getElementById('b-pos-catalogo');
    if (!cont) return;
    cont.innerHTML = '';

    const historica = esFacturaHistorica();
    const disponibles = (lista || []).filter(function (p) {
        return historica || parseNum(p.cantidad) > 0;
    });

    if (disponibles.length === 0) {
        cont.innerHTML = '<p style="color:#94a3b8; grid-column:1/-1; text-align:center; padding:20px;">No hay bolsas con existencia. Agr&eacute;galas en Inventario o marca "Factura hist&oacute;rica".</p>';
        return;
    }

    let colorPrecio = '#4ade80';
    if (tarifaActivaBolsas === 'ESPECIAL') colorPrecio = '#facc15';
    if (tarifaActivaBolsas === 'DIVISA') colorPrecio = '#38bdf8';

    let categoriaActual = '';

    disponibles.forEach(function (p) {
        const cat = p.categoria || 'GENERAL';
        if (cat !== categoriaActual) {
            categoriaActual = cat;
            const divCat = document.createElement('div');
            divCat.className = 'pos-cat-divider';
            divCat.innerText = cat;
            cont.appendChild(divCat);
        }

        const precioMostrar = obtenerPrecioProductoSegunTarifa(p);
        const stockActual = parseNum(p.cantidad);
        const stockLabel = historica
            ? ('Stock: ' + stockActual + ' M (Hist.)')
            : ('Hay: ' + stockActual + ' M');

        const tile = document.createElement('div');
        tile.className = 'prod-tile';
        tile.innerHTML =
            '<div class="p-name">' + escHtml(p.nombre) + '</div>' +
            '<div>' +
                '<div class="p-price" style="color:' + colorPrecio + ';">$' + precioMostrar.toFixed(2) + '</div>' +
                '<div class="p-stock">' + stockLabel + '</div>' +
            '</div>';
        tile.onclick = function () {
            agregarAlCarritoBolsas(p.id);
        };
        cont.appendChild(tile);
    });
}

window.filtrarCatalogoBolsas = function () {
    const inputBuscar = document.getElementById('b-pos-buscar');
    const q = (inputBuscar ? inputBuscar.value : '').toLowerCase();
    const filtrados = bolsasInventario.filter(function (p) {
        return p.nombre.toLowerCase().includes(q);
    });
    renderCatalogoBolsas(filtrados);
};

function agregarAlCarritoBolsas(id) {
    const prod = bolsasInventario.find(function (p) { return p.id === id; });
    if (!prod) return;

    const historica = esFacturaHistorica();
    const stockMax = parseNum(prod.cantidad);
    const existente = bolsasCarrito.find(function (item) { return item.id === id; });
    const precioActual = obtenerPrecioProductoSegunTarifa(prod);

    if (existente) {
        if (historica) {
            existente.cantidad = round2(existente.cantidad + 1);
            existente.precio = precioActual;
        } else {
            const paso = (existente.cantidad + 1 <= stockMax) ? 1 : 0.1;
            if (round2(existente.cantidad + paso) > stockMax) {
                return alert('Solo quedan ' + stockMax + ' millares de "' + prod.nombre + '".');
            }
            existente.cantidad = round2(existente.cantidad + paso);
            existente.precio = precioActual;
        }
    } else {
        if (!historica && stockMax <= 0) return alert('Producto agotado.');
        const inicial = historica ? 1 : (stockMax >= 1 ? 1 : (stockMax >= 0.5 ? 0.5 : stockMax));
        bolsasCarrito.push({
            id: prod.id,
            nombre: prod.nombre,
            precio: precioActual,
            costo: parseNum(prod.costo),
            stock: stockMax,
            cantidad: inicial
        });
    }
    renderCarritoBolsas();
}

window.sumarUnidadBolsas = function (index, delta) {
    const item = bolsasCarrito[index];
    if (!item) return;

    const historica = esFacturaHistorica();
    const nueva = round2(item.cantidad + delta);
    if (nueva <= 0) {
        bolsasCarrito.splice(index, 1);
    } else if (!historica && nueva > item.stock) {
        return alert('Solo hay ' + item.stock + ' millares disponibles de ' + item.nombre + '.');
    } else {
        item.cantidad = nueva;
    }
    renderCarritoBolsas();
};

window.editarCantManualBolsas = function (index, valor) {
    const item = bolsasCarrito[index];
    if (!item) return;

    const historica = esFacturaHistorica();
    const nueva = round2(parseNum(valor));
    if (nueva <= 0) {
        bolsasCarrito.splice(index, 1);
    } else if (!historica && nueva > item.stock) {
        alert('Solo hay ' + item.stock + ' millares disponibles.');
        item.cantidad = item.stock;
    } else {
        item.cantidad = nueva;
    }
    renderCarritoBolsas();
};

function renderCarritoBolsas() {
    const cont = document.getElementById('b-pos-carrito');
    const totalEl = document.getElementById('b-pos-total');
    if (!cont || !totalEl) return;

    if (bolsasCarrito.length === 0) {
        cont.innerHTML = '<p style="color: #64748b; text-align: center; padding: 15px;">Toca un producto para empezar</p>';
        totalEl.innerText = '0.00';
        return;
    }

    cont.innerHTML = '';
    let total = 0;

    bolsasCarrito.forEach(function (item, idx) {
        const sub = round2(item.precio * item.cantidad);
        total = round2(total + sub);
        const equivTexto = formatearMillaresYPaquetes(item.cantidad);

        cont.innerHTML +=
            '<div class="cart-row">' +
                '<div class="cart-row-top">' +
                    '<div>' +
                        '<strong style="color:#38bdf8; font-size:1rem;">' + escHtml(item.nombre) + '</strong>' +
                        '<small style="display:block; color:#94a3b8;">' + equivTexto + ' &times; $' + item.precio.toFixed(2) + '</small>' +
                    '</div>' +
                    '<strong style="color:#4ade80; font-size:1.15rem;">$' + sub.toFixed(2) + '</strong>' +
                '</div>' +
                '<div class="cart-row-controls">' +
                    '<div class="qty-pill-group">' +
                        '<button class="qty-pill qty-pill-minus" onclick="sumarUnidadBolsas(' + idx + ', -0.1)">-Paq</button>' +
                        '<button class="qty-pill" onclick="sumarUnidadBolsas(' + idx + ', 0.1)">+1 Paq</button>' +
                        '<button class="qty-pill" onclick="sumarUnidadBolsas(' + idx + ', 0.5)">+1/2 M</button>' +
                        '<button class="qty-pill" onclick="sumarUnidadBolsas(' + idx + ', 1)">+1 M</button>' +
                    '</div>' +
                    '<input type="number" step="0.1" value="' + item.cantidad + '" onchange="editarCantManualBolsas(' + idx + ', this.value)" style="width:64px; text-align:center; margin-bottom:0; padding:6px; font-weight:bold; font-size:0.95rem;">' +
                '</div>' +
            '</div>';
    });

    totalEl.innerText = total.toFixed(2);
}

window.toggleRefPosBolsas = function () {
    const metodo = document.getElementById('b-pos-metodo').value;
    const box = document.getElementById('b-pos-ref-box');
    if (box) {
        box.style.display = (metodo === 'CONTADO') ? 'block' : 'none';
    }
};

window.procesarVentaBolsas = async function () {
    if (bolsasCarrito.length === 0) {
        return alert('Agrega al menos un producto al pedido.');
    }

    const metodo = document.getElementById('b-pos-metodo').value;
    let cliente = document.getElementById('b-pos-cliente').value.trim();
    const bsRef = parseNum(document.getElementById('b-pos-bs').value);
    const notaRef = document.getElementById('b-pos-nota').value.trim();
    const fechaInput = document.getElementById('b-pos-fecha') ? document.getElementById('b-pos-fecha').value : '';
    const historica = esFacturaHistorica();

    if (tarifaActivaBolsas === 'DIVISA' && !esCarlosAlberto(cliente)) {
        return alert('Bloqueado: La tarifa Divisa (+5% USDT) solo puede facturarse a Carlos Alberto.');
    }

    if (metodo === 'CREDITO' && !cliente) {
        return alert('Para ventas a cr\u00e9dito debes escribir el nombre del cliente.');
    }
    if (!cliente) cliente = 'Cliente General';

    let totalVenta = 0;
    let totalGananciaUsdt = 0;
    const resumenProductos = [];
    const ratioBcvAUsdt = (tasaUsdtActual > 0) ? (tasaBcvActual / tasaUsdtActual) : 1;
    const monedaFactura = (tarifaActivaBolsas === 'DIVISA') ? 'USDT' : 'BCV';

    setBtnLoading('btn-procesar-venta-bolsas', true, 'Guardando factura...');
    try {
        for (let i = 0; i < bolsasCarrito.length; i++) {
            const item = bolsasCarrito[i];
            const sub = round2(item.precio * item.cantidad);
            const costoSubUsdt = item.costo * item.cantidad;
            const ventaEquivUsdt = (monedaFactura === 'USDT') ? sub : (sub * ratioBcvAUsdt);

            totalVenta = round2(totalVenta + sub);
            totalGananciaUsdt = round2(totalGananciaUsdt + (ventaEquivUsdt - costoSubUsdt));

            const paq = Math.round(item.cantidad * 10);
            resumenProductos.push(item.cantidad + 'M (' + paq + 'p) ' + item.nombre);

            if (!historica) {
                const resProd = await db
                    .from('bolsas_inventario')
                    .select('cantidad')
                    .eq('id', item.id)
                    .single();

                if (resProd.data) {
                    const nuevaCant = Math.max(0, round2(parseNum(resProd.data.cantidad) - item.cantidad));
                    await db
                        .from('bolsas_inventario')
                        .update({ cantidad: nuevaCant, updated_at: new Date().toISOString() })
                        .eq('id', item.id);
                }
            }
        }

        const esCredito = (metodo === 'CREDITO');
        let etiquetaTarifa = '';
        if (tarifaActivaBolsas === 'ESPECIAL') etiquetaTarifa = ' [Esp.]';
        if (tarifaActivaBolsas === 'DIVISA') etiquetaTarifa = ' [Divisa +5%]';
        if (historica) etiquetaTarifa += ' [Hist.]';

        const vendedorActual = obtenerNombreUsuarioBolsas();
        const payloadFactura = {
            cliente: cliente,
            productos: resumenProductos.join(', ') + etiquetaTarifa,
            total_original: totalVenta,
            saldo_pendiente: esCredito ? totalVenta : 0,
            ganancia: totalGananciaUsdt,
            metodo_pago: metodo,
            monto_bs_ref: bsRef,
            nota_ref: notaRef || null,
            pagada: !esCredito
        };

        if (fechaInput && fechaInput !== hoyLocalYYYYMMDD()) {
            payloadFactura.fecha = fechaInput + 'T12:00:00';
        }

        let resFac = await dbInsertConMoneda(
            'bolsas_facturas',
            Object.assign({}, payloadFactura, { vendedor: vendedorActual }),
            'productos',
            monedaFactura,
            true
        );
        if (resFac.error && (resFac.error.code === 'PGRST204' || String(resFac.error.message || '').toLowerCase().indexOf('vendedor') !== -1)) {
            const notaConVend = (notaRef ? (notaRef + ' ') : '') + '[Vend: ' + vendedorActual + ']';
            resFac = await dbInsertConMoneda(
                'bolsas_facturas',
                Object.assign({}, payloadFactura, { nota_ref: notaConVend }),
                'productos',
                monedaFactura,
                true
            );
        }
        if (resFac.error) throw resFac.error;

        const itemsRecibo = bolsasCarrito.map(function (it) {
            return {
                cantidad: it.cantidad,
                paquetes: Math.round(it.cantidad * 10),
                nombre: it.nombre,
                precio: it.precio,
                subtotal: round2(it.precio * it.cantidad)
            };
        });

        const fechaRecibo = (fechaInput && fechaInput !== hoyLocalYYYYMMDD())
            ? new Date(fechaInput + 'T12:00:00')
            : new Date();

        const datosRecibo = {
            cliente: cliente,
            fecha: fechaRecibo,
            pagada: !esCredito,
            moneda: monedaFactura,
            total: totalVenta,
            saldoPendiente: esCredito ? totalVenta : 0,
            vendedor: vendedorActual,
            notaRef: notaRef,
            montoBsRef: bsRef,
            historica: historica,
            items: itemsRecibo
        };

        bolsasCarrito = [];
        document.getElementById('b-pos-cliente').value = '';
        document.getElementById('b-pos-bs').value = '';
        document.getElementById('b-pos-nota').value = '';
        const chkHist = document.getElementById('b-pos-historica');
        if (chkHist) chkHist.checked = false;
        const elFecha = document.getElementById('b-pos-fecha');
        if (elFecha) elFecha.value = hoyLocalYYYYMMDD();

        cambiarTarifaBolsas('NORMAL');
        await cargarTodoBolsas();
        mostrarReciboFacturaBolsas(datosRecibo);
    } catch (e) {
        alert('Error al guardar la venta: ' + e.message);
    } finally {
        setBtnLoading('btn-procesar-venta-bolsas', false);
    }
};

/* =========================================================
   4. INVENTARIO (GUARDADO MASIVO) + POR COBRAR + POR PAGAR
   ========================================================= */
window.actualizarTasasBolsas = async function () {
    const nuevaUsdt = parseNum(document.getElementById('b-tasa-usdt').value);
    const nuevaBcv = parseNum(document.getElementById('b-tasa-bcv').value);

    if (nuevaUsdt <= 0 || nuevaBcv <= 0) {
        return alert('Ingresa tasas v\u00e1lidas mayores a 0.');
    }

    setBtnLoading('btn-guardar-tasas-bolsas', true, 'Guardando...');
    try {
        const resCaja = await db.from('bolsas_caja').update({
            tasa_usdt: nuevaUsdt,
            tasa_bcv: nuevaBcv
        }).eq('id', 1);
        if (resCaja.error) throw resCaja.error;

        tasaUsdtActual = nuevaUsdt;
        tasaBcvActual = nuevaBcv;

        recalcularCapitalBolsas(dirtyInventoryIds.size > 0);
        renderPorCobrarExterno();
        renderProveedoresBolsas();
        renderResumenPeriodoDashboard();
        renderGananciasDashboard();

        alert('Tasas guardadas (USDT=' + nuevaUsdt + ' / BCV=' + nuevaBcv + ').\nTus precios de venta no fueron modificados.');
    } catch (e) {
        alert('Error guardando tasas: ' + e.message);
    } finally {
        setBtnLoading('btn-guardar-tasas-bolsas', false);
    }
};

async function cargarInventarioBolsas() {
    try {
        const res = await db
            .from('bolsas_inventario')
            .select('*')
            .order('orden', { ascending: true })
            .order('nombre', { ascending: true });

        bolsasInventario = res.data || [];
        dirtyInventoryIds.clear();
        actualizarBotonGuardarTodosInv();
        renderTablaInventarioBolsas();
        renderCatalogoBolsas(bolsasInventario);
    } catch (e) {
        console.error('Error cargando inventario bolsas:', e);
    }
}

function actualizarBotonGuardarTodosInv() {
    const btn = document.getElementById('btn-guardar-todos-inv');
    if (!btn) return;
    const n = dirtyInventoryIds.size;
    if (n > 0) {
        btn.disabled = false;
        btn.style.background = '#4ade80';
        btn.style.color = '#0f172a';
        btn.innerText = '💾 Guardar Cambios (' + n + ')';
    } else {
        btn.disabled = true;
        btn.style.background = '#334155';
        btn.style.color = '#94a3b8';
        btn.innerText = '💾 Sin cambios';
    }
}

function renderTablaInventarioBolsas() {
    const tbody = document.getElementById('b-tabla-inventario');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (bolsasInventario.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding:16px;">No hay productos. Presiona "+ Producto".</td></tr>';
        return;
    }

    let catActual = '';

    bolsasInventario.forEach(function (p) {
        const cat = p.categoria || 'GENERAL';
        if (cat !== catActual) {
            catActual = cat;
            const trCat = document.createElement('tr');
            trCat.className = 'inv-cat-row';
            trCat.dataset.cat = cat;
            trCat.innerHTML = '<td colspan="6">' + escHtml(cat) + '</td>';
            tbody.appendChild(trCat);
        }

        const costo = parseNum(p.costo);
        const venta = parseNum(p.precio_venta);
        const especial = parseNum(p.precio_especial);
        const cant = parseNum(p.cantidad);
        const total = round2(costo * cant);

        const tr = document.createElement('tr');
        tr.dataset.id = p.id;
        tr.dataset.cat = cat;
        tr.innerHTML =
            '<td><input type="text" class="inv-edit-nombre" value="' + escHtml(p.nombre) + '" oninput="marcarFilaDirtyInventario(this)"></td>' +
            '<td><input type="number" step="0.01" class="inv-edit-costo" value="' + costo + '" oninput="recalcularFilaInventario(this)"></td>' +
            '<td><input type="number" step="0.01" class="inv-edit-venta" value="' + venta + '" oninput="marcarFilaDirtyInventario(this)"></td>' +
            '<td><input type="number" step="0.01" class="inv-edit-especial" value="' + especial + '" oninput="marcarFilaDirtyInventario(this)"></td>' +
            '<td><input type="number" step="0.1" class="inv-edit-cant" value="' + cant + '" oninput="recalcularFilaInventario(this)"></td>' +
            '<td><strong class="inv-row-total" style="color:#38bdf8;">$' + total.toFixed(2) + '</strong></td>';

        tbody.appendChild(tr);
    });

    filtrarTablaInventarioBolsas();
}

window.filtrarTablaInventarioBolsas = function () {
    const input = document.getElementById('b-inv-buscar');
    const q = (input ? input.value : '').trim().toLowerCase();
    const tbody = document.getElementById('b-tabla-inventario');
    if (!tbody) return;

    const filasProd = tbody.querySelectorAll('tr[data-id]');
    const catsVisibles = new Set();

    filasProd.forEach(function (tr) {
        const nombreInput = tr.querySelector('.inv-edit-nombre');
        const nombre = (nombreInput ? nombreInput.value : '').toLowerCase();
        const cat = (tr.dataset.cat || '').toLowerCase();
        const visible = !q || nombre.indexOf(q) !== -1 || cat.indexOf(q) !== -1;
        tr.style.display = visible ? '' : 'none';
        if (visible) catsVisibles.add(tr.dataset.cat || '');
    });

    tbody.querySelectorAll('tr.inv-cat-row').forEach(function (trCat) {
        trCat.style.display = (!q || catsVisibles.has(trCat.dataset.cat || '')) ? '' : 'none';
    });
};

window.marcarFilaDirtyInventario = function (inputEl) {
    const tr = inputEl.closest('tr');
    if (!tr || !tr.dataset.id) return;
    tr.classList.add('inv-row-dirty');
    dirtyInventoryIds.add(String(tr.dataset.id));
    actualizarBotonGuardarTodosInv();
};

window.recalcularFilaInventario = function (inputEl) {
    const tr = inputEl.closest('tr');
    if (!tr) return;
    marcarFilaDirtyInventario(inputEl);
    const costo = parseNum(tr.querySelector('.inv-edit-costo').value);
    const cant = parseNum(tr.querySelector('.inv-edit-cant').value);
    const total = round2(costo * cant);
    tr.querySelector('.inv-row-total').innerText = '$' + total.toFixed(2);
    recalcularCapitalBolsas(true);
};

window.guardarFilaInventario = async function (id, btnEl) {
    const tr = btnEl.closest('tr');
    const nombre = tr.querySelector('.inv-edit-nombre').value.trim();
    const costo = parseNum(tr.querySelector('.inv-edit-costo').value);
    const precio_venta = parseNum(tr.querySelector('.inv-edit-venta').value);
    const precio_especial = parseNum(tr.querySelector('.inv-edit-especial').value);
    const cantidad = parseNum(tr.querySelector('.inv-edit-cant').value);

    if (!nombre) return alert('El nombre no puede quedar vac\u00edo.');

    setBtnLoading(btnEl, true, '...');
    try {
        const res = await db.from('bolsas_inventario').update({
            nombre: nombre,
            costo: costo,
            precio_venta: precio_venta,
            precio_especial: precio_especial,
            cantidad: cantidad,
            updated_at: new Date().toISOString()
        }).eq('id', id);
        if (res.error) throw res.error;

        const itemMem = bolsasInventario.find(function (p) { return String(p.id) === String(id); });
        if (itemMem) {
            itemMem.nombre = nombre;
            itemMem.costo = costo;
            itemMem.precio_venta = precio_venta;
            itemMem.precio_especial = precio_especial;
            itemMem.cantidad = cantidad;
        }

        tr.classList.remove('inv-row-dirty');
        dirtyInventoryIds.delete(String(id));
        actualizarBotonGuardarTodosInv();
        recalcularCapitalBolsas(true);
        filtrarCatalogoBolsas();

        setBtnLoading(btnEl, false);
        btnEl.innerText = '✓';
        setTimeout(function () { btnEl.innerText = 'OK'; }, 1000);
    } catch (e) {
        setBtnLoading(btnEl, false);
        alert('Error guardando fila: ' + e.message);
    }
};

window.guardarTodosCambiosInventario = async function () {
    if (dirtyInventoryIds.size === 0) return;

    const btn = document.getElementById('btn-guardar-todos-inv');
    if (btn) btn.disabled = true;

    const ids = Array.from(dirtyInventoryIds);
    let guardados = 0;

    try {
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            const tr = document.querySelector('#b-tabla-inventario tr[data-id="' + id + '"]');
            if (!tr) continue;

            const nombre = tr.querySelector('.inv-edit-nombre').value.trim();
            if (!nombre) continue;

            const costo = parseNum(tr.querySelector('.inv-edit-costo').value);
            const precio_venta = parseNum(tr.querySelector('.inv-edit-venta').value);
            const precio_especial = parseNum(tr.querySelector('.inv-edit-especial').value);
            const cantidad = parseNum(tr.querySelector('.inv-edit-cant').value);

            const res = await db.from('bolsas_inventario').update({
                nombre: nombre,
                costo: costo,
                precio_venta: precio_venta,
                precio_especial: precio_especial,
                cantidad: cantidad,
                updated_at: new Date().toISOString()
            }).eq('id', id);
            if (res.error) throw res.error;

            tr.classList.remove('inv-row-dirty');
            dirtyInventoryIds.delete(id);
            guardados++;
        }

        actualizarBotonGuardarTodosInv();
        alert('Se guardaron ' + guardados + ' producto(s) correctamente.');
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error guardando cambios masivos: ' + e.message);
    } finally {
        if (btn) btn.disabled = false;
    }
};

window.abrirModalNuevoProductoBolsas = function () {
    const dl = document.getElementById('b-categorias-dl');
    if (dl) {
        dl.innerHTML = '';
        const cats = new Set();
        bolsasInventario.forEach(function (p) {
            if (p.categoria) cats.add(p.categoria);
        });
        if (cats.size === 0) cats.add('ASEO, PAPEL Y VARIOS');
        Array.from(cats).sort().forEach(function (c) {
            const opt = document.createElement('option');
            opt.value = c;
            dl.appendChild(opt);
        });
    }

    document.getElementById('b-new-nombre').value = '';
    document.getElementById('b-new-categoria').value = '';
    document.getElementById('b-new-costo').value = '0';
    document.getElementById('b-new-cant').value = '0';
    document.getElementById('b-new-venta').value = '0';
    document.getElementById('b-new-especial').value = '0';
    abrirModal('modal-nuevo-prod-bolsas');
};

window.recalcularSugeridosNuevoProd = function () {
    const costo = parseNum(document.getElementById('b-new-costo').value);
    const ratio = (tasaBcvActual > 0) ? (tasaUsdtActual / tasaBcvActual) : 1;
    document.getElementById('b-new-venta').value = round2(costo * ratio * 2).toFixed(2);
    document.getElementById('b-new-especial').value = round2(costo * ratio * 1.65).toFixed(2);
};

window.crearProductoBolsas = async function () {
    const nombre = document.getElementById('b-new-nombre').value.trim();
    const categoria = (document.getElementById('b-new-categoria').value.trim() || 'GENERAL').toUpperCase();
    const costo = parseNum(document.getElementById('b-new-costo').value);
    const cantidad = parseNum(document.getElementById('b-new-cant').value);
    const venta = parseNum(document.getElementById('b-new-venta').value);
    const especial = parseNum(document.getElementById('b-new-especial').value);

    if (!nombre) return alert('Escribe el nombre del producto.');

    const maxOrden = bolsasInventario.reduce(function (m, p) {
        return Math.max(m, parseInt(p.orden) || 0);
    }, 0);

    setBtnLoading('btn-crear-prod-bolsas', true, 'Guardando...');
    try {
        const res = await db.from('bolsas_inventario').insert([{
            orden: maxOrden + 1,
            categoria: categoria,
            nombre: nombre,
            costo: costo,
            precio_venta: venta,
            precio_especial: especial,
            cantidad: cantidad
        }]);
        if (res.error) throw res.error;
        cerrarModal('modal-nuevo-prod-bolsas');
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error agregando producto: ' + e.message);
    } finally {
        setBtnLoading('btn-crear-prod-bolsas', false);
    }
};

window.abrirModalEliminarProductoBolsas = function () {
    const sel = document.getElementById('b-del-prod-select');
    if (!sel) return;
    sel.innerHTML = '';

    if (bolsasInventario.length === 0) {
        return alert('No hay productos en el inventario.');
    }

    const opt0 = document.createElement('option');
    opt0.value = '';
    opt0.innerText = 'Selecciona un producto...';
    sel.appendChild(opt0);

    bolsasInventario.forEach(function (p) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.innerText = '[' + (p.categoria || 'GENERAL') + '] ' + p.nombre + ' (Stock: ' + parseNum(p.cantidad) + ' M)';
        sel.appendChild(opt);
    });

    abrirModal('modal-eliminar-prod-bolsas');
};

window.confirmarEliminarProductoBolsas = async function () {
    const sel = document.getElementById('b-del-prod-select');
    const id = sel ? sel.value : '';
    if (!id) return alert('Selecciona el producto que deseas eliminar.');

    const prod = bolsasInventario.find(function (p) { return String(p.id) === String(id); });
    const nombre = prod ? prod.nombre : 'este producto';

    if (!confirm('¿Seguro que deseas ELIMINAR definitivamente "' + nombre + '" del inventario?')) return;

    setBtnLoading('btn-confirmar-del-prod', true, 'Eliminando...');
    try {
        const res = await db.from('bolsas_inventario').delete().eq('id', id);
        if (res.error) throw res.error;
        dirtyInventoryIds.delete(String(id));
        cerrarModal('modal-eliminar-prod-bolsas');
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error eliminando producto: ' + e.message);
    } finally {
        setBtnLoading('btn-confirmar-del-prod', false);
    }
};

/* Cuadro POR COBRAR Y SALDOS (USDT / BCV) */
async function cargarPorCobrarExterno() {
    try {
        const res = await db.from('bolsas_por_cobrar').select('*').order('concepto');
        if (res.error) throw res.error;
        bolsasPorCobrarExterno = res.data || [];
        renderPorCobrarExterno();
    } catch (e) {
        console.error('Error cargando por cobrar externo:', e.message);
        bolsasPorCobrarExterno = [];
        renderPorCobrarExterno();
    }
}

function renderPorCobrarExterno() {
    const cont = document.getElementById('b-lista-por-cobrar');
    if (!cont) return;
    cont.innerHTML = '';

    bolsasPorCobrarExterno.forEach(function (item) {
        const info = extraerInfoMoneda(item.concepto, item.moneda, 'USDT');
        const monto = parseNum(item.monto);
        const equivHtml = info.moneda === 'BCV'
            ? '<small style="display:block; color:#94a3b8; font-size:0.74rem;">&approx; $' + convertirAUsdt(monto, 'BCV').toFixed(2) + ' USDT</small>'
            : '';

        const row = document.createElement('div');
        row.className = 'side-ledger-row';
        row.innerHTML =
            '<div>' +
                '<strong style="color:#fff;">' + escHtml(info.textoLimpio) + '</strong> ' + badgeMonedaHtml(info.moneda) +
                equivHtml +
            '</div>' +
            '<div style="display:flex; align-items:center; gap:6px; white-space:nowrap;">' +
                '<b style="color:#4ade80;">$' + monto.toFixed(2) + '</b>' +
                '<button class="btn-edit-pc" style="background:#334155; color:#fff; padding:5px 8px; font-size:0.82rem;">Edit</button>' +
                '<button class="btn-del-pc" style="background:#ef4444; color:#fff; padding:5px 8px; font-size:0.82rem;">X</button>' +
            '</div>';

        row.querySelector('.btn-edit-pc').onclick = function () {
            abrirModalEditarCuentaBolsas('POR_COBRAR', item.id, info.textoLimpio, monto, info.moneda);
        };
        row.querySelector('.btn-del-pc').onclick = function () {
            eliminarPorCobrarExterno(item.id);
        };
        cont.appendChild(row);
    });
}

window.agregarPorCobrarExterno = async function () {
    const concepto = document.getElementById('b-pc-concepto').value.trim();
    const montoRaw = document.getElementById('b-pc-monto').value;
    const monto = parseNum(montoRaw);
    const moneda = document.getElementById('b-pc-moneda') ? document.getElementById('b-pc-moneda').value : 'USDT';

    if (!concepto || montoRaw === '' || monto < 0) {
        return alert('Escribe el concepto y un monto v\u00e1lido.');
    }

    try {
        const res = await dbInsertConMoneda(
            'bolsas_por_cobrar',
            { concepto: concepto, monto: monto },
            'concepto',
            moneda,
            false
        );
        if (res.error) throw res.error;

        document.getElementById('b-pc-concepto').value = '';
        document.getElementById('b-pc-monto').value = '';
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error agregando cuenta por cobrar: ' + e.message);
    }
};

window.eliminarPorCobrarExterno = async function (id) {
    if (!confirm('Eliminar esta cuenta por cobrar?')) return;
    try {
        const res = await db.from('bolsas_por_cobrar').delete().eq('id', id);
        if (res.error) throw res.error;
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error eliminando cuenta: ' + e.message);
    }
};

/* Cuadro POR PAGAR (Proveedores - USDT por defecto / BCV opcional) */
async function cargarProveedoresBolsas() {
    try {
        const res = await db.from('bolsas_proveedores').select('*').order('nombre');
        if (res.error) throw res.error;
        bolsasProveedores = res.data || [];
        renderProveedoresBolsas();
        poblarSelectProveedoresMovimiento();
    } catch (e) {
        console.error('Error cargando proveedores:', e.message);
    }
}

function renderProveedoresBolsas() {
    const cont = document.getElementById('b-lista-proveedores');
    if (!cont) return;
    cont.innerHTML = '';

    if (bolsasProveedores.length === 0) {
        cont.innerHTML = '<p style="color:#94a3b8; font-size:0.88rem;">Sin cuentas por pagar.</p>';
        return;
    }

    bolsasProveedores.forEach(function (p) {
        const info = extraerInfoMoneda(p.nombre, p.moneda, 'USDT');
        const deuda = parseNum(p.deuda);
        const equivHtml = info.moneda === 'BCV'
            ? '<small style="display:block; color:#94a3b8; font-size:0.74rem;">&approx; $' + convertirAUsdt(deuda, 'BCV').toFixed(2) + ' USDT</small>'
            : '';

        const row = document.createElement('div');
        row.className = 'side-ledger-row';
        row.innerHTML =
            '<div>' +
                '<strong style="color:#fff;">' + escHtml(info.textoLimpio) + '</strong> ' + badgeMonedaHtml(info.moneda) +
                equivHtml +
            '</div>' +
            '<div style="display:flex; align-items:center; gap:5px; white-space:nowrap;">' +
                '<b style="color:#f87171;">$' + deuda.toFixed(2) + '</b>' +
                '<button class="btn-abonar-prov" style="background:#4ade80; color:#0f172a; padding:5px 8px; font-size:0.8rem;" title="Registrar abono y descontar deuda">Abonar</button>' +
                '<button class="btn-edit-prov" style="background:#334155; color:#fff; padding:5px 7px; font-size:0.8rem;" title="Corregir deuda manualmente">Edit</button>' +
                '<button class="btn-del-prov" style="background:#ef4444; color:#fff; padding:5px 7px; font-size:0.8rem;" title="Eliminar">X</button>' +
            '</div>';

        row.querySelector('.btn-abonar-prov').onclick = function () {
            abrirModalAbonoProveedor(p.id, info.textoLimpio, deuda, info.moneda);
        };
        row.querySelector('.btn-edit-prov').onclick = function () {
            abrirModalEditarCuentaBolsas('PROVEEDOR', p.id, info.textoLimpio, deuda, info.moneda);
        };
        row.querySelector('.btn-del-prov').onclick = function () {
            eliminarProveedorBolsas(p.id, info.textoLimpio);
        };
        cont.appendChild(row);
    });
}

function abrirModalAbonoProveedor(id, nombre, deudaActual, moneda) {
    bAbonoProvIdActual = id;
    bAbonoProvNombreActual = nombre;
    bAbonoProvMaxActual = parseNum(deudaActual);
    bAbonoProvMonedaActual = moneda || 'USDT';

    document.getElementById('b-aprov-nombre').innerText = nombre;
    document.getElementById('b-aprov-max').innerText = bAbonoProvMaxActual.toFixed(2);
    document.getElementById('b-aprov-monto').value = '';
    document.getElementById('b-aprov-nota').value = '';
    document.getElementById('b-aprov-moneda').value = bAbonoProvMonedaActual;
    document.getElementById('b-aprov-fecha').value = hoyLocalYYYYMMDD();

    const badge = document.getElementById('b-aprov-moneda-badge');
    const lbl = document.getElementById('b-aprov-moneda-lbl');
    if (badge) {
        badge.innerText = bAbonoProvMonedaActual;
        badge.className = 'badge-moneda ' + (bAbonoProvMonedaActual === 'USDT' ? 'badge-usdt' : 'badge-bcv');
    }
    if (lbl) lbl.innerText = bAbonoProvMonedaActual;

    abrirModal('modal-abono-prov-bolsas');
}

window.llenarAbonoTotalProveedor = function () {
    document.getElementById('b-aprov-moneda').value = bAbonoProvMonedaActual;
    document.getElementById('b-aprov-monto').value = bAbonoProvMaxActual.toFixed(2);
};

window.confirmarAbonoProveedor = async function () {
    const monto = parseNum(document.getElementById('b-aprov-monto').value);
    const monedaPago = document.getElementById('b-aprov-moneda').value;
    const fechaInput = document.getElementById('b-aprov-fecha').value;
    const nota = document.getElementById('b-aprov-nota').value.trim();

    if (monto <= 0) return alert('Ingresa un monto v\u00e1lido mayor a 0.');

    let descuentoEnMonedaProv = monto;
    if (monedaPago !== bAbonoProvMonedaActual) {
        const enUsdt = convertirAUsdt(monto, monedaPago);
        descuentoEnMonedaProv = convertirDesdeUsdt(enUsdt, bAbonoProvMonedaActual);
    }

    const nuevaDeuda = Math.max(0, round2(bAbonoProvMaxActual - descuentoEnMonedaProv));
    const concepto = 'Abono a ' + bAbonoProvNombreActual + (nota ? (' (' + nota + ')') : '');

    setBtnLoading('btn-confirmar-abono-prov', true, 'Guardando...');
    try {
        const payloadMov = {
            tipo: 'PAGO_PROVEEDOR',
            concepto: concepto,
            monto: monto
        };
        if (fechaInput && fechaInput !== hoyLocalYYYYMMDD()) {
            payloadMov.fecha = fechaInput + 'T12:00:00';
        }

        const resMov = await dbInsertConMoneda(
            'bolsas_movimientos',
            payloadMov,
            'concepto',
            monedaPago,
            false
        );
        if (resMov.error) throw resMov.error;

        const resProv = await db
            .from('bolsas_proveedores')
            .update({ deuda: nuevaDeuda, updated_at: new Date().toISOString() })
            .eq('id', bAbonoProvIdActual);
        if (resProv.error) throw resProv.error;

        alert('Abono de $' + monto.toFixed(2) + ' ' + monedaPago + ' registrado a ' + bAbonoProvNombreActual + '.');
        cerrarModal('modal-abono-prov-bolsas');
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error registrando abono al proveedor: ' + e.message);
    } finally {
        setBtnLoading('btn-confirmar-abono-prov', false);
    }
};

window.guardarProveedorBolsas = async function () {
    const nombre = document.getElementById('b-prov-nombre').value.trim();
    const montoRaw = document.getElementById('b-prov-monto').value;
    const monto = parseNum(montoRaw);
    const moneda = document.getElementById('b-prov-moneda') ? document.getElementById('b-prov-moneda').value : 'USDT';

    if (!nombre || montoRaw === '' || monto < 0) return alert('Escribe el nombre del proveedor y el monto.');

    try {
        const existente = bolsasProveedores.find(function (p) {
            const info = extraerInfoMoneda(p.nombre, p.moneda, 'USDT');
            return info.textoLimpio.toLowerCase() === nombre.toLowerCase() && info.moneda === moneda;
        });

        if (existente) {
            const res = await dbUpdateConMoneda(
                'bolsas_proveedores',
                existente.id,
                {
                    nombre: nombre,
                    deuda: round2(parseNum(existente.deuda) + monto),
                    updated_at: new Date().toISOString()
                },
                'nombre',
                moneda,
                false
            );
            if (res.error) throw res.error;
        } else {
            const res = await dbInsertConMoneda(
                'bolsas_proveedores',
                { nombre: nombre, deuda: monto },
                'nombre',
                moneda,
                false
            );
            if (res.error) throw res.error;
        }

        document.getElementById('b-prov-nombre').value = '';
        document.getElementById('b-prov-monto').value = '';
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error guardando proveedor: ' + e.message);
    }
};

window.eliminarProveedorBolsas = async function (id, nombre) {
    if (!confirm('Eliminar al proveedor "' + nombre + '"?')) return;
    try {
        const res = await db.from('bolsas_proveedores').delete().eq('id', id);
        if (res.error) throw res.error;
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error eliminando proveedor: ' + e.message);
    }
};

/* Modal unificado para editar Por Cobrar externo o Proveedor (nombre, monto y moneda) */
function abrirModalEditarCuentaBolsas(tipo, id, nombreActual, montoActual, monedaActual) {
    bEditCuentaTipo = tipo;
    bEditCuentaId = id;
    document.getElementById('b-edit-cuenta-titulo').innerText =
        (tipo === 'POR_COBRAR') ? '📥 Editar Cuenta Por Cobrar' : '📤 Editar Deuda Proveedor';
    document.getElementById('b-edit-cuenta-nombre').value = nombreActual;
    document.getElementById('b-edit-cuenta-monto').value = parseNum(montoActual).toFixed(2);
    document.getElementById('b-edit-cuenta-moneda').value = monedaActual || 'USDT';
    abrirModal('modal-editar-cuenta-bolsas');
}

window.guardarEdicionCuentaBolsas = async function () {
    const nombre = document.getElementById('b-edit-cuenta-nombre').value.trim();
    const monto = Math.max(0, parseNum(document.getElementById('b-edit-cuenta-monto').value));
    const moneda = document.getElementById('b-edit-cuenta-moneda').value;

    if (!nombre) return alert('El nombre/concepto no puede quedar vac\u00edo.');

    setBtnLoading('btn-guardar-edit-cuenta', true, 'Guardando...');
    try {
        if (bEditCuentaTipo === 'POR_COBRAR') {
            const res = await dbUpdateConMoneda(
                'bolsas_por_cobrar',
                bEditCuentaId,
                { concepto: nombre, monto: monto, updated_at: new Date().toISOString() },
                'concepto',
                moneda,
                false
            );
            if (res.error) throw res.error;
        } else if (bEditCuentaTipo === 'PROVEEDOR') {
            const res = await dbUpdateConMoneda(
                'bolsas_proveedores',
                bEditCuentaId,
                { nombre: nombre, deuda: monto, updated_at: new Date().toISOString() },
                'nombre',
                moneda,
                false
            );
            if (res.error) throw res.error;
        }
        cerrarModal('modal-editar-cuenta-bolsas');
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error actualizando cuenta: ' + e.message);
    } finally {
        setBtnLoading('btn-guardar-edit-cuenta', false);
    }
};

/* Clientes Especiales */
async function cargarClientesEspeciales() {
    try {
        const res = await db.from('bolsas_clientes_especiales').select('*').order('nombre');
        bolsasClientesEspeciales = res.data || [];

        const dl = document.getElementById('lista-clientes-especiales-dl');
        const cont = document.getElementById('b-lista-clientes-especiales');
        if (dl) dl.innerHTML = '';
        if (cont) cont.innerHTML = '';

        if (dl) {
            const optCarlos = document.createElement('option');
            optCarlos.value = 'Carlos Alberto';
            dl.appendChild(optCarlos);
        }

        bolsasClientesEspeciales.forEach(function (c) {
            if (dl && !esCarlosAlberto(c.nombre)) {
                const opt = document.createElement('option');
                opt.value = c.nombre;
                dl.appendChild(opt);
            }
            if (cont) {
                const badge = document.createElement('span');
                badge.style.cssText = 'background:#0f172a; border:1px solid #facc15; color:#facc15; padding:5px 10px; border-radius:20px; display:inline-flex; align-items:center; gap:6px; font-size:0.85rem;';
                badge.innerHTML = escHtml(c.nombre) + ' <button style="background:none; color:#f87171; padding:0; font-size:0.9rem;">X</button>';
                badge.querySelector('button').onclick = function () {
                    eliminarClienteEspecial(c.id);
                };
                cont.appendChild(badge);
            }
        });
    } catch (e) {
        console.error('Error cargando clientes especiales:', e);
    }
}

window.agregarClienteEspecial = async function () {
    const nombre = document.getElementById('b-esp-cliente-nombre').value.trim();
    if (!nombre) return alert('Escribe el nombre del cliente.');
    if (esCarlosAlberto(nombre)) {
        return alert('Carlos Alberto ya tiene su tarifa exclusiva Divisa (+5% USDT) configurada.');
    }

    try {
        const res = await db.from('bolsas_clientes_especiales').insert([{ nombre: nombre }]);
        if (res.error) throw res.error;
        document.getElementById('b-esp-cliente-nombre').value = '';
        await cargarClientesEspeciales();
    } catch (e) {
        alert('Error agregando cliente especial: ' + e.message);
    }
};

window.eliminarClienteEspecial = async function (id) {
    try {
        const res = await db.from('bolsas_clientes_especiales').delete().eq('id', id);
        if (res.error) throw res.error;
        await cargarClientesEspeciales();
    } catch (e) {
        alert('Error eliminando cliente especial: ' + e.message);
    }
};

/* Calculo de Capital Total Consolidado en USDT (Inventario + Por Cobrar/Saldos - Por Pagar) */
function recalcularCapitalBolsas(desdeInputs) {
    let totalInv = 0;

    if (desdeInputs) {
        document.querySelectorAll('#b-tabla-inventario tr[data-id]').forEach(function (tr) {
            const c = parseNum(tr.querySelector('.inv-edit-costo').value);
            const q = parseNum(tr.querySelector('.inv-edit-cant').value);
            totalInv = round2(totalInv + (c * q));
        });
    } else {
        bolsasInventario.forEach(function (p) {
            totalInv = round2(totalInv + (parseNum(p.costo) * parseNum(p.cantidad)));
        });
    }

    let facClientesBcv = 0;
    let facClientesUsdt = 0;
    bolsasFacturasPendientes.forEach(function (f) {
        const mon = obtenerMonedaFactura(f);
        const pend = parseNum(f.saldo_pendiente);
        if (mon === 'USDT') facClientesUsdt = round2(facClientesUsdt + pend);
        else facClientesBcv = round2(facClientesBcv + pend);
    });

    const totalFacturasClientesUsdt = round2(convertirAUsdt(facClientesBcv, 'BCV') + facClientesUsdt);

    let totalExternosUsdt = 0;
    bolsasPorCobrarExterno.forEach(function (pc) {
        const info = extraerInfoMoneda(pc.concepto, pc.moneda, 'USDT');
        totalExternosUsdt = round2(totalExternosUsdt + convertirAUsdt(pc.monto, info.moneda));
    });

    const totalPorCobrarUsdt = round2(totalFacturasClientesUsdt + totalExternosUsdt);

    let totalPorPagarUsdt = 0;
    bolsasProveedores.forEach(function (pr) {
        const info = extraerInfoMoneda(pr.nombre, pr.moneda, 'USDT');
        totalPorPagarUsdt = round2(totalPorPagarUsdt + convertirAUsdt(pr.deuda, info.moneda));
    });

    const capitalUsdt = round2(totalInv + totalPorCobrarUsdt - totalPorPagarUsdt);

    const elInv = document.getElementById('b-cap-inv');
    const elMeDeben = document.getElementById('b-cap-medeben');
    const elDebo = document.getElementById('b-cap-debo');
    const elTotal = document.getElementById('b-cap-total');

    if (elInv) elInv.innerText = totalInv.toFixed(2);
    if (elMeDeben) elMeDeben.innerText = totalPorCobrarUsdt.toFixed(2);
    if (elDebo) elDebo.innerText = totalPorPagarUsdt.toFixed(2);
    if (elTotal) elTotal.innerText = capitalUsdt.toFixed(2);

    const elDashCap = document.getElementById('b-dash-capital');
    const elDashDesglose = document.getElementById('b-dash-desglose');
    if (elDashCap) elDashCap.innerText = capitalUsdt.toFixed(2);
    if (elDashDesglose) {
        elDashDesglose.innerText =
            'Inv: $' + totalInv.toFixed(2) +
            '  +  Por cobrar/saldos: $' + totalPorCobrarUsdt.toFixed(2) +
            '  \u2212  Por pagar: $' + totalPorPagarUsdt.toFixed(2);
    }

    const elFacClientes = document.getElementById('b-facturas-clientes-total');
    const elFacDetalle = document.getElementById('b-facturas-clientes-detalle');
    const elBoxPcTotal = document.getElementById('b-box-porcobrar-total');
    const elBoxPpTotal = document.getElementById('b-box-porpagar-total');

    if (elFacClientes) elFacClientes.innerText = totalFacturasClientesUsdt.toFixed(2);
    if (elFacDetalle) {
        const partes = [];
        if (facClientesBcv > 0) partes.push('$' + facClientesBcv.toFixed(2) + ' BCV');
        if (facClientesUsdt > 0) partes.push('$' + facClientesUsdt.toFixed(2) + ' USDT');
        elFacDetalle.innerText = partes.length > 0 ? partes.join(' + ') : 'Sin facturas pendientes';
    }
    if (elBoxPcTotal) elBoxPcTotal.innerText = totalPorCobrarUsdt.toFixed(2);
    if (elBoxPpTotal) elBoxPpTotal.innerText = totalPorPagarUsdt.toFixed(2);

    return {
        totalInv: totalInv,
        totalMeDeben: totalPorCobrarUsdt,
        totalDebo: totalPorPagarUsdt,
        capital: capitalUsdt
    };
}

window.guardarCorteInventario = async function () {
    if (!confirm('Guardar una copia hist\u00f3rica del inventario y calcular la ganancia de este cierre (en USDT)?')) return;

    const filas = document.querySelectorAll('#b-tabla-inventario tr[data-id]');
    const detalleSnapshot = [];

    setBtnLoading('btn-guardar-corte-bolsas', true, 'Guardando corte...');
    try {
        for (let i = 0; i < filas.length; i++) {
            const tr = filas[i];
            const id = tr.dataset.id;
            const nombre = tr.querySelector('.inv-edit-nombre').value.trim();
            const costo = parseNum(tr.querySelector('.inv-edit-costo').value);
            const precio_venta = parseNum(tr.querySelector('.inv-edit-venta').value);
            const precio_especial = parseNum(tr.querySelector('.inv-edit-especial').value);
            const cantidad = parseNum(tr.querySelector('.inv-edit-cant').value);

            await db.from('bolsas_inventario').update({
                nombre: nombre,
                costo: costo,
                precio_venta: precio_venta,
                precio_especial: precio_especial,
                cantidad: cantidad,
                updated_at: new Date().toISOString()
            }).eq('id', id);

            detalleSnapshot.push({
                nombre: nombre,
                costo: costo,
                precio_venta: precio_venta,
                precio_especial: precio_especial,
                cantidad: cantidad,
                total: round2(costo * cantidad)
            });
        }

        await cargarInventarioBolsas();
        const capInfo = recalcularCapitalBolsas(false);

        const resUlt = await db
            .from('bolsas_inventario_historial')
            .select('fecha, capital_total')
            .order('fecha', { ascending: false })
            .limit(1)
            .maybeSingle();

        const ultimoCorte = resUlt.data;
        let queryFacturas = db.from('bolsas_facturas').select('ganancia');
        let queryGastos = db.from('bolsas_movimientos').select('*').eq('tipo', 'GASTO');

        if (ultimoCorte) {
            queryFacturas = queryFacturas.gt('fecha', ultimoCorte.fecha);
            queryGastos = queryGastos.gt('fecha', ultimoCorte.fecha);
        }

        const resPeriodo = await Promise.all([queryFacturas, queryGastos]);
        const facsPeriodo = resPeriodo[0].data || [];
        const gastosPeriodo = resPeriodo[1].data || [];

        let ganVentas = 0;
        facsPeriodo.forEach(function (f) { ganVentas = round2(ganVentas + parseNum(f.ganancia)); });

        let gastosTotal = 0;
        gastosPeriodo.forEach(function (g) {
            const info = extraerInfoMoneda(g.concepto, g.moneda, 'USDT');
            gastosTotal = round2(gastosTotal + convertirAUsdt(g.monto, info.moneda));
        });

        const gananciaOperativa = round2(ganVentas - gastosTotal);
        const variacionCapital = ultimoCorte ? round2(capInfo.capital - parseNum(ultimoCorte.capital_total)) : 0;

        const resCorte = await db.from('bolsas_inventario_historial').insert([{
            total_inventario: capInfo.totalInv,
            total_me_deben: capInfo.totalMeDeben,
            total_debo: capInfo.totalDebo,
            capital_total: capInfo.capital,
            ganancia_operativa: gananciaOperativa,
            variacion_capital: variacionCapital,
            detalle_json: detalleSnapshot
        }]);
        if (resCorte.error) throw resCorte.error;

        alert('Corte guardado.\nGanancia neta del per\u00edodo: $' + gananciaOperativa.toFixed(2) + ' USDT');
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error guardando corte: ' + e.message);
    } finally {
        setBtnLoading('btn-guardar-corte-bolsas', false);
    }
};

async function cargarCortesInventario() {
    try {
        const res = await db
            .from('bolsas_inventario_historial')
            .select('*')
            .order('fecha', { ascending: false })
            .limit(20);

        bolsasCortesHistorial = res.data || [];
        const cont = document.getElementById('b-lista-cortes');
        if (!cont) return;
        cont.innerHTML = '';

        if (bolsasCortesHistorial.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; font-size:0.9rem;">A&uacute;n no has guardado cortes anteriores.</p>';
            return;
        }

        bolsasCortesHistorial.forEach(function (corte, idx) {
            const fechaStr = new Date(corte.fecha).toLocaleString('es-VE');
            const items = Array.isArray(corte.detalle_json) ? corte.detalle_json : [];
            const ganOp = parseNum(corte.ganancia_operativa);
            const colorGan = ganOp >= 0 ? '#4ade80' : '#f87171';

            const filasHtml = items.map(function (it) {
                return '<div class="factura-row">' +
                    '<span>' + escHtml(it.nombre) + ' (' + it.cantidad + 'M &times; $' + parseNum(it.costo).toFixed(2) + ')</span>' +
                    '<b style="color:#38bdf8;">$' + parseNum(it.total).toFixed(2) + '</b>' +
                '</div>';
            }).join('');

            cont.innerHTML +=
                '<div class="deudor-item">' +
                    '<div class="deudor-header" onclick="document.getElementById(\'corte-body-' + idx + '\').classList.toggle(\'open\')">' +
                        '<div>' +
                            '<strong style="color:#38bdf8;">' + fechaStr + '</strong><br>' +
                            '<small style="color:#94a3b8;">Inv: $' + parseNum(corte.total_inventario).toFixed(2) + ' | Por cobrar: $' + parseNum(corte.total_me_deben).toFixed(2) + ' | Por pagar: $' + parseNum(corte.total_debo).toFixed(2) + '</small>' +
                        '</div>' +
                        '<div style="display:flex; align-items:center; gap:10px;">' +
                            '<div style="text-align:right;">' +
                                '<b style="color:#facc15; font-size:1.05rem; display:block;">Capital: $' + parseNum(corte.capital_total).toFixed(2) + ' USDT</b>' +
                                '<small style="color:' + colorGan + '; font-weight:bold;">Ganancia cierre: $' + ganOp.toFixed(2) + ' &#9660;</small>' +
                            '</div>' +
                            '<button onclick="event.stopPropagation(); exportarCorteExcel(' + idx + ')" style="background:#10b981; color:#052e16; padding:7px 10px; font-size:0.8rem;" title="Descargar este corte en Excel">📥 Excel</button>' +
                        '</div>' +
                    '</div>' +
                    '<div id="corte-body-' + idx + '" class="deudor-body">' +
                        (filasHtml || '<p style="color:#94a3b8;">Sin detalle.</p>') +
                    '</div>' +
                '</div>';
        });
    } catch (e) {
        console.error('Error cargando cortes hist\u00f3ricos:', e);
    }
}

/* =========================================================
   5. DEUDORES BOLSAS (FIFO POR CLIENTE Y MONEDA, SIN CAJA)
   ========================================================= */
async function cargarDeudoresBolsas() {
    try {
        const res = await db
            .from('bolsas_facturas')
            .select('*')
            .eq('pagada', false)
            .gt('saldo_pendiente', 0)
            .order('fecha', { ascending: true });

        bolsasFacturasPendientes = res.data || [];
        renderDeudoresBolsas();
    } catch (e) {
        console.error('Error cargando deudores bolsas:', e);
    }
}

window.renderDeudoresBolsas = function () {
    const cont = document.getElementById('b-lista-deudores');
    if (!cont) return;
    cont.innerHTML = '';

    if (bolsasFacturasPendientes.length === 0) {
        cont.innerHTML = '<p style="color:#4ade80; text-align:center; padding:16px;">No hay clientes con facturas pendientes.</p>';
        return;
    }

    const qBuscar = (document.getElementById('b-deudores-buscar') ? document.getElementById('b-deudores-buscar').value : '').trim().toLowerCase();
    const criterioOrden = document.getElementById('b-deudores-orden') ? document.getElementById('b-deudores-orden').value : 'MONTO_DESC';

    const grupos = {};
    bolsasFacturasPendientes.forEach(function (f) {
        const mon = obtenerMonedaFactura(f);
        const clave = f.cliente.trim().toLowerCase() + '||' + mon;
        const ts = new Date(f.fecha).getTime() || 0;
        if (!grupos[clave]) {
            grupos[clave] = {
                nombreMostrar: f.cliente.trim(),
                moneda: mon,
                totalDeuda: 0,
                fechaMasAntigua: ts,
                fechaMasReciente: ts,
                facturas: []
            };
        }
        grupos[clave].totalDeuda = round2(grupos[clave].totalDeuda + parseNum(f.saldo_pendiente));
        if (ts < grupos[clave].fechaMasAntigua) grupos[clave].fechaMasAntigua = ts;
        if (ts > grupos[clave].fechaMasReciente) grupos[clave].fechaMasReciente = ts;
        grupos[clave].facturas.push(f);
    });

    let listaGrupos = Object.values(grupos);
    if (qBuscar) {
        listaGrupos = listaGrupos.filter(function (g) {
            return g.nombreMostrar.toLowerCase().indexOf(qBuscar) !== -1;
        });
    }

    if (listaGrupos.length === 0) {
        cont.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:16px;">No se encontraron deudores con ese nombre.</p>';
        return;
    }

    listaGrupos.sort(function (a, b) {
        if (criterioOrden === 'ALFA') {
            return a.nombreMostrar.localeCompare(b.nombreMostrar, 'es', { sensitivity: 'base' });
        }
        if (criterioOrden === 'FECHA_ASC') {
            return a.fechaMasAntigua - b.fechaMasAntigua;
        }
        if (criterioOrden === 'FECHA_DESC') {
            return b.fechaMasReciente - a.fechaMasReciente;
        }
        if (criterioOrden === 'MONTO_ASC') {
            return a.totalDeuda - b.totalDeuda;
        }
        return b.totalDeuda - a.totalDeuda;
    });

    listaGrupos.forEach(function (grupo, idx) {
        const facturasHtml = grupo.facturas.map(function (f) {
            const fechaCorta = new Date(f.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: '2-digit' });
            const orig = parseNum(f.total_original);
            const pend = parseNum(f.saldo_pendiente);
            const montoTexto = (pend < orig)
                ? ('<b style="color:#facc15;">Resta: $' + pend.toFixed(2) + '</b> <small style="color:#94a3b8; display:block;">Total: $' + orig.toFixed(2) + '</small>')
                : ('<b style="color:#f87171;">$' + pend.toFixed(2) + ' ' + grupo.moneda + '</b>');

            return '<div class="factura-row">' +
                '<div>' +
                    '<span style="color:#38bdf8; font-weight:bold;">' + fechaCorta + '</span> &middot; ' +
                    '<span style="color:#e2e8f0;">' + escHtml(f.productos) + '</span>' +
                '</div>' +
                '<div style="white-space:nowrap; text-align:right;">' + montoTexto + '</div>' +
            '</div>';
        }).join('');

        const fechaAntiguaTxt = grupo.fechaMasAntigua
            ? (' · Desde ' + new Date(grupo.fechaMasAntigua).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: '2-digit' }))
            : '';

        const cobrosPendCliente = obtenerCobrosPendientesDeCliente(grupo.nombreMostrar, grupo.moneda);
        let avisoPendHtml = '';
        if (cobrosPendCliente.length > 0) {
            const detallesPend = cobrosPendCliente.map(function (ab) {
                const meta = parsearMetaAbono(ab);
                const quien = meta.cobradoPor ? (' por ' + escHtml(meta.cobradoPor)) : '';
                const ref = meta.notaLimpia ? (' · ' + escHtml(meta.notaLimpia)) : '';
                return '$' + parseNum(ab.monto_usd).toFixed(2) + ' ' + grupo.moneda + quien + ref;
            }).join(' | ');
            avisoPendHtml =
                '<div class="aviso-cobro-pendiente">' +
                    '⏳ <b>Cobro reportado (por aprobar):</b> ' + detallesPend +
                '</div>';
        }

        const esVend = esVendedorBolsas();
        const btnAbonoTexto = esVend ? '📩 Reportar Cobro' : 'Abonar';
        const btnAbonoBg = esVend ? '#f59e0b' : '#38bdf8';

        const card = document.createElement('div');
        card.className = 'deudor-item';
        card.innerHTML =
            '<div class="deudor-header">' +
                '<div class="deudor-toggle-zone" style="flex:1; display:flex; align-items:center; gap:10px;">' +
                    '<span style="font-size:1.1rem; color:#38bdf8;">&#9660;</span>' +
                    '<div>' +
                        '<strong style="font-size:1.1rem; color:#fff;">' + escHtml(grupo.nombreMostrar) + '</strong> ' +
                        badgeMonedaHtml(grupo.moneda) +
                        '<small style="display:block; color:#94a3b8;">' + grupo.facturas.length + ' factura(s) pendiente(s)' + fechaAntiguaTxt + '</small>' +
                    '</div>' +
                '</div>' +
                '<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
                    '<strong style="font-size:1.25rem; color:#f87171;">$' + grupo.totalDeuda.toFixed(2) + '</strong>' +
                    '<button class="btn-wa-deudor" style="background:#22c55e; color:#052e16; padding:9px 12px; font-size:0.88rem;" title="Cobrar por WhatsApp">💬 Cobrar</button>' +
                    '<button class="btn-abonar-b" style="background:' + btnAbonoBg + '; color:#0f172a; padding:9px 14px; font-size:0.88rem;">' + btnAbonoTexto + '</button>' +
                '</div>' +
            '</div>' +
            avisoPendHtml +
            '<div id="deudor-b-body-' + idx + '" class="deudor-body">' +
                facturasHtml +
            '</div>';

        card.querySelector('.deudor-toggle-zone').onclick = function () {
            document.getElementById('deudor-b-body-' + idx).classList.toggle('open');
        };

        card.querySelector('.btn-wa-deudor').onclick = function (e) {
            e.stopPropagation();
            abrirModalWhatsAppIndividual(grupo);
        };

        card.querySelector('.btn-abonar-b').onclick = function (e) {
            e.stopPropagation();
            abrirModalAbonoBolsas(grupo.nombreMostrar, grupo.totalDeuda, grupo.moneda);
        };

        cont.appendChild(card);
    });
};

function obtenerCobrosPendientesDeCliente(cliente, moneda) {
    const cliKey = (cliente || '').trim().toLowerCase();
    return bolsasTodosAbonos.filter(function (a) {
        const meta = parsearMetaAbono(a);
        return meta.estado === 'PENDIENTE'
            && (a.cliente || '').trim().toLowerCase() === cliKey
            && meta.moneda === moneda;
    });
}

function abrirModalAbonoBolsas(cliente, totalDeuda, moneda) {
    bAbonoClienteActual = cliente;
    bAbonoMaxActual = totalDeuda;
    bAbonoMonedaActual = moneda || 'BCV';

    const esVend = esVendedorBolsas();
    const tituloEl = document.getElementById('b-abono-titulo');
    const avisoVendEl = document.getElementById('b-abono-aviso-vendedor');
    const pendInfoEl = document.getElementById('b-abono-pend-info');
    const btnConfirmar = document.getElementById('btn-confirmar-abono-bolsas');

    if (tituloEl) {
        tituloEl.innerHTML = (esVend ? '📩 Reportar Cobro — ' : 'Abonar a ') + '<span id="b-abono-cliente">' + escHtml(cliente) + '</span>';
        tituloEl.style.color = esVend ? '#fbbf24' : '#4ade80';
    } else {
        document.getElementById('b-abono-cliente').innerText = cliente;
    }

    if (avisoVendEl) avisoVendEl.style.display = esVend ? 'block' : 'none';
    if (btnConfirmar) {
        btnConfirmar.innerText = esVend ? '📩 Enviar para Aprobación' : 'Aplicar Abono';
        btnConfirmar.style.background = esVend ? '#f59e0b' : '#4ade80';
    }

    const cobrosPend = obtenerCobrosPendientesDeCliente(cliente, bAbonoMonedaActual);
    const sumaPend = cobrosPend.reduce(function (acc, a) { return round2(acc + parseNum(a.monto_usd)); }, 0);
    if (pendInfoEl) {
        if (sumaPend > 0) {
            const restoSinReportar = Math.max(0, round2(totalDeuda - sumaPend));
            pendInfoEl.innerText = '⚠️ Ya hay $' + sumaPend.toFixed(2) + ' reportado(s) sin aprobar. Resta sin reportar: $' + restoSinReportar.toFixed(2) + ' ' + bAbonoMonedaActual + '.';
            pendInfoEl.style.display = 'block';
        } else {
            pendInfoEl.style.display = 'none';
        }
    }

    document.getElementById('b-abono-max').innerText = totalDeuda.toFixed(2);
    document.getElementById('b-abono-usd').value = '';
    document.getElementById('b-abono-bs').value = '';
    document.getElementById('b-abono-nota').value = '';

    const badge = document.getElementById('b-abono-moneda-badge');
    const lbl = document.getElementById('b-abono-moneda-lbl');
    if (badge) {
        badge.innerText = bAbonoMonedaActual;
        badge.className = 'badge-moneda ' + (bAbonoMonedaActual === 'USDT' ? 'badge-usdt' : 'badge-bcv');
    }
    if (lbl) lbl.innerText = bAbonoMonedaActual;

    abrirModal('modal-abono-bolsas');
}

window.llenarAbonoTotalBolsas = function () {
    const cobrosPend = obtenerCobrosPendientesDeCliente(bAbonoClienteActual, bAbonoMonedaActual);
    const sumaPend = cobrosPend.reduce(function (acc, a) { return round2(acc + parseNum(a.monto_usd)); }, 0);
    const sugerido = esVendedorBolsas() ? Math.max(0, round2(bAbonoMaxActual - sumaPend)) : bAbonoMaxActual;
    document.getElementById('b-abono-usd').value = (sugerido > 0 ? sugerido : bAbonoMaxActual).toFixed(2);
};

async function aplicarAbonoFifoAFacturas(cliente, moneda, montoAbono) {
    const resFacs = await db
        .from('bolsas_facturas')
        .select('*')
        .eq('pagada', false)
        .gt('saldo_pendiente', 0)
        .order('fecha', { ascending: true });

    if (resFacs.error) throw resFacs.error;

    const facturasCliente = (resFacs.data || [])
        .filter(function (f) {
            return (f.cliente || '').trim().toLowerCase() === (cliente || '').trim().toLowerCase()
                && obtenerMonedaFactura(f) === moneda;
        })
        .sort(function (a, b) {
            return new Date(a.fecha) - new Date(b.fecha);
        });

    let restanteAbono = parseNum(montoAbono);
    let aplicadoTotal = 0;

    for (let i = 0; i < facturasCliente.length; i++) {
        const fac = facturasCliente[i];
        if (restanteAbono <= 0.009) break;

        const saldoFac = parseNum(fac.saldo_pendiente);
        if (restanteAbono >= saldoFac - 0.005) {
            restanteAbono = Math.max(0, round2(restanteAbono - saldoFac));
            aplicadoTotal = round2(aplicadoTotal + saldoFac);
            const r = await db.from('bolsas_facturas').update({
                saldo_pendiente: 0,
                pagada: true
            }).eq('id', fac.id);
            if (r.error) throw r.error;
        } else {
            const nuevoSaldoFac = round2(saldoFac - restanteAbono);
            aplicadoTotal = round2(aplicadoTotal + restanteAbono);
            restanteAbono = 0;
            const r = await db.from('bolsas_facturas').update({
                saldo_pendiente: nuevoSaldoFac,
                pagada: false
            }).eq('id', fac.id);
            if (r.error) throw r.error;
        }
    }

    return { aplicadoTotal: aplicadoTotal, sobrante: restanteAbono };
}

async function insertarRegistroAbonoBolsas(datos) {
    const payloadFull = {
        cliente: datos.cliente,
        monto_usd: datos.montoUsd,
        monto_bs_ref: datos.montoBsRef,
        nota_ref: datos.notaLimpia || null,
        estado: datos.estado,
        cobrado_por: datos.cobradoPor,
        moneda: datos.moneda
    };

    const res = await db.from('bolsas_abonos').insert([payloadFull]);
    if (!res.error) return res;

    const msg = String(res.error.message || '').toLowerCase();
    if (res.error.code === 'PGRST204' || msg.indexOf('estado') !== -1 || msg.indexOf('cobrado_por') !== -1 || msg.indexOf('moneda') !== -1) {
        const tags = '[' + datos.estado + '] [Por: ' + datos.cobradoPor + '] [' + datos.moneda + ']';
        const notaFallback = datos.notaLimpia ? (datos.notaLimpia + ' ' + tags) : tags;
        return await db.from('bolsas_abonos').insert([{
            cliente: datos.cliente,
            monto_usd: datos.montoUsd,
            monto_bs_ref: datos.montoBsRef,
            nota_ref: notaFallback
        }]);
    }
    return res;
}

async function actualizarEstadoAbonoBolsas(abono, nuevoEstado, motivoRechazo) {
    const meta = parsearMetaAbono(abono);
    const payloadFull = { estado: nuevoEstado };
    if (motivoRechazo) payloadFull.motivo_rechazo = motivoRechazo;

    const res = await db.from('bolsas_abonos').update(payloadFull).eq('id', abono.id);
    if (!res.error) return res;

    const msg = String(res.error.message || '').toLowerCase();
    if (res.error.code === 'PGRST204' || msg.indexOf('estado') !== -1 || msg.indexOf('motivo_rechazo') !== -1) {
        let tags = '[' + nuevoEstado + ']';
        if (meta.cobradoPor) tags += ' [Por: ' + meta.cobradoPor + ']';
        tags += ' [' + meta.moneda + ']';
        if (motivoRechazo) tags += ' [Motivo: ' + motivoRechazo + ']';
        const notaFallback = meta.notaLimpia ? (meta.notaLimpia + ' ' + tags) : tags;
        return await db.from('bolsas_abonos').update({ nota_ref: notaFallback }).eq('id', abono.id);
    }
    return res;
}

window.confirmarAbonoBolsas = async function () {
    const abonoUsd = parseNum(document.getElementById('b-abono-usd').value);
    const abonoBsRef = parseNum(document.getElementById('b-abono-bs').value);
    const notaRef = document.getElementById('b-abono-nota').value.trim();

    if (abonoUsd <= 0) return alert('Ingresa un monto mayor a 0.');
    if (abonoUsd > round2(bAbonoMaxActual + 0.01)) {
        return alert('No puedes abonar m\u00e1s de la deuda pendiente ($' + bAbonoMaxActual.toFixed(2) + ' ' + bAbonoMonedaActual + ').');
    }

    const esVend = esVendedorBolsas();
    const usuarioActual = obtenerNombreUsuarioBolsas();

    if (esVend) {
        const cobrosPend = obtenerCobrosPendientesDeCliente(bAbonoClienteActual, bAbonoMonedaActual);
        const sumaPend = cobrosPend.reduce(function (acc, a) { return round2(acc + parseNum(a.monto_usd)); }, 0);
        if (round2(sumaPend + abonoUsd) > round2(bAbonoMaxActual + 0.01)) {
            if (!confirm('Atenci\u00f3n: este cliente ya tiene $' + sumaPend.toFixed(2) + ' reportados pendientes de aprobaci\u00f3n. Con este nuevo cobro de $' + abonoUsd.toFixed(2) + ' superar\u00eda su deuda de $' + bAbonoMaxActual.toFixed(2) + '. \u00bfSeguro que deseas reportarlo igual?')) {
                return;
            }
        }
    }

    setBtnLoading('btn-confirmar-abono-bolsas', true, esVend ? 'Reportando...' : 'Aplicando...');
    try {
        if (esVend) {
            const resAb = await insertarRegistroAbonoBolsas({
                cliente: bAbonoClienteActual,
                montoUsd: abonoUsd,
                montoBsRef: abonoBsRef,
                notaLimpia: notaRef,
                estado: 'PENDIENTE',
                cobradoPor: usuarioActual,
                moneda: bAbonoMonedaActual
            });
            if (resAb.error) throw resAb.error;

            alert('📩 Cobro de $' + abonoUsd.toFixed(2) + ' ' + bAbonoMonedaActual + ' reportado a nombre de ' + usuarioActual + '.\nQued\u00f3 pendiente de aprobaci\u00f3n por el jefe.');
        } else {
            await aplicarAbonoFifoAFacturas(bAbonoClienteActual, bAbonoMonedaActual, abonoUsd);

            const resAb = await insertarRegistroAbonoBolsas({
                cliente: bAbonoClienteActual,
                montoUsd: abonoUsd,
                montoBsRef: abonoBsRef,
                notaLimpia: notaRef,
                estado: 'APROBADO',
                cobradoPor: usuarioActual,
                moneda: bAbonoMonedaActual
            });
            if (resAb.error) throw resAb.error;

            alert('✅ Abono de $' + abonoUsd.toFixed(2) + ' ' + bAbonoMonedaActual + ' aplicado a ' + bAbonoClienteActual + '.');
        }

        cerrarModal('modal-abono-bolsas');
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error procesando cobro: ' + e.message);
    } finally {
        setBtnLoading('btn-confirmar-abono-bolsas', false);
    }
};

/* =========================================================
   5B. APROBACIONES DE COBROS (EXCLUSIVO JEFE BOLSAS)
   ========================================================= */
window.renderAprobacionesBolsas = function () {
    const pendientes = [];
    const revisados = [];

    bolsasTodosAbonos.forEach(function (a) {
        const meta = parsearMetaAbono(a);
        if (meta.estado === 'PENDIENTE') pendientes.push({ abono: a, meta: meta });
        else revisados.push({ abono: a, meta: meta });
    });

    const badgeNav = document.getElementById('b-badge-pendientes');
    const alertaDash = document.getElementById('b-alerta-aprobaciones');
    const alertaCount = document.getElementById('b-alerta-aprob-count');

    if (badgeNav) {
        badgeNav.innerText = pendientes.length;
        badgeNav.style.display = (esJefeBolsas() && pendientes.length > 0) ? 'inline-block' : 'none';
    }
    if (alertaCount) alertaCount.innerText = pendientes.length;
    if (alertaDash) {
        alertaDash.style.display = (esJefeBolsas() && pendientes.length > 0) ? 'block' : 'none';
    }

    const contPend = document.getElementById('b-lista-aprobaciones-pendientes');
    if (contPend) {
        contPend.innerHTML = '';
        if (pendientes.length === 0) {
            contPend.innerHTML = '<p style="color:#4ade80; text-align:center; padding:16px;">✅ No hay cobros pendientes por aprobar.</p>';
        } else {
            pendientes.forEach(function (item) {
                const a = item.abono;
                const meta = item.meta;
                const fechaHora = new Date(a.fecha).toLocaleString('es-VE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
                const monto = parseNum(a.monto_usd);
                const bsTxt = parseNum(a.monto_bs_ref) > 0 ? (' · Bs ' + parseNum(a.monto_bs_ref).toFixed(2)) : '';
                const notaTxt = meta.notaLimpia ? ('Ref/Nota: ' + escHtml(meta.notaLimpia)) : 'Sin nota/referencia';
                const quienTxt = meta.cobradoPor ? escHtml(meta.cobradoPor) : 'Vendedor';

                const deudaActualCliente = bolsasFacturasPendientes
                    .filter(function (f) {
                        return (f.cliente || '').trim().toLowerCase() === (a.cliente || '').trim().toLowerCase()
                            && obtenerMonedaFactura(f) === meta.moneda;
                    })
                    .reduce(function (acc, f) { return round2(acc + parseNum(f.saldo_pendiente)); }, 0);

                const card = document.createElement('div');
                card.className = 'historial-item';
                card.style.borderLeftColor = '#f59e0b';
                card.innerHTML =
                    '<div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">' +
                        '<div style="flex:1; min-width:200px;">' +
                            '<strong style="color:#fff; font-size:1.08rem;">' + escHtml(a.cliente) + '</strong> ' +
                            badgeMonedaHtml(meta.moneda) +
                            ' <span class="badge-moneda badge-pendiente-aprob">PENDIENTE</span>' +
                            '<div style="color:#fde68a; font-size:0.88rem; margin-top:4px;">👤 Cobrado por: <b>' + quienTxt + '</b> &middot; ' + fechaHora + '</div>' +
                            '<div style="color:#cbd5e1; font-size:0.86rem; margin-top:3px;">' + notaTxt + bsTxt + '</div>' +
                            '<small style="color:#94a3b8; display:block; margin-top:2px;">Deuda actual del cliente: $' + deudaActualCliente.toFixed(2) + ' ' + meta.moneda + '</small>' +
                        '</div>' +
                        '<div style="text-align:right; display:flex; flex-direction:column; align-items:flex-end; gap:8px;">' +
                            '<strong style="color:#4ade80; font-size:1.3rem;">$' + monto.toFixed(2) + ' ' + meta.moneda + '</strong>' +
                            '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
                                '<button class="btn-aprobar-cobro" style="background:#4ade80; color:#0f172a; padding:8px 13px; font-size:0.86rem;">✅ Aprobar</button>' +
                                '<button class="btn-rechazar-cobro" style="background:#ef4444; color:#fff; padding:8px 12px; font-size:0.86rem;">❌ Rechazar</button>' +
                            '</div>' +
                        '</div>' +
                    '</div>';

                card.querySelector('.btn-aprobar-cobro').onclick = function () {
                    aprobarCobroPendienteBolsas(a, meta, this);
                };
                card.querySelector('.btn-rechazar-cobro').onclick = function () {
                    rechazarCobroPendienteBolsas(a, meta, this);
                };
                contPend.appendChild(card);
            });
        }
    }

    const contRev = document.getElementById('b-lista-aprobaciones-revisados');
    if (contRev) {
        contRev.innerHTML = '';
        const ultRev = revisados.slice(0, 20);
        if (ultRev.length === 0) {
            contRev.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:12px;">Sin cobros revisados a&uacute;n.</p>';
        } else {
            ultRev.forEach(function (item) {
                const a = item.abono;
                const meta = item.meta;
                const fechaStr = new Date(a.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: '2-digit' });
                const esRech = meta.estado === 'RECHAZADO';
                const badgeEst = esRech
                    ? '<span class="badge-moneda badge-rechazado">RECHAZADO</span>'
                    : '<span class="badge-moneda badge-pagada">APROBADO</span>';
                const quienTxt = meta.cobradoPor ? (' · 👤 ' + escHtml(meta.cobradoPor)) : '';
                const motivoHtml = (esRech && meta.motivoRechazo)
                    ? '<small style="display:block; color:#fca5a5;">Motivo: ' + escHtml(meta.motivoRechazo) + '</small>'
                    : '';

                contRev.innerHTML +=
                    '<div class="historial-item" style="border-left-color:' + (esRech ? '#ef4444' : '#4ade80') + '; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">' +
                        '<div>' +
                            '<small style="color:#94a3b8;">' + fechaStr + quienTxt + '</small> ' + badgeMonedaHtml(meta.moneda) + ' ' + badgeEst + '<br>' +
                            '<strong style="color:#fff;">' + escHtml(a.cliente) + '</strong>' +
                            (meta.notaLimpia ? ('<small style="display:block; color:#94a3b8;">' + escHtml(meta.notaLimpia) + '</small>') : '') +
                            motivoHtml +
                        '</div>' +
                        '<strong style="color:' + (esRech ? '#94a3b8; text-decoration:line-through;' : '#4ade80;') + ' font-size:1.05rem;">$' + parseNum(a.monto_usd).toFixed(2) + '</strong>' +
                    '</div>';
            });
        }
    }
};

async function aprobarCobroPendienteBolsas(abono, meta, btnEl) {
    const monto = parseNum(abono.monto_usd);
    const quien = meta.cobradoPor || 'vendedor';
    if (!confirm('¿Confirmas que recibiste este pago y deseas APROBARLO?\n\nCliente: ' + abono.cliente + '\nMonto: $' + monto.toFixed(2) + ' ' + meta.moneda + '\nCobrado por: ' + quien + '\n\nSe descontar\u00e1 autom\u00e1ticamente de sus facturas m\u00e1s antiguas.')) {
        return;
    }

    setBtnLoading(btnEl, true, 'Aprobando...');
    try {
        const resFifo = await aplicarAbonoFifoAFacturas(abono.cliente, meta.moneda, monto);
        const resUpd = await actualizarEstadoAbonoBolsas(abono, 'APROBADO', '');
        if (resUpd.error) throw resUpd.error;

        let msg = '✅ Cobro aprobado y descontado ($' + resFifo.aplicadoTotal.toFixed(2) + ' ' + meta.moneda + ' aplicados a ' + abono.cliente + ').';
        if (resFifo.sobrante > 0.01) {
            msg += '\nNota: Qued\u00f3 un excedente de $' + resFifo.sobrante.toFixed(2) + ' sin factura pendiente.';
        }
        alert(msg);
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error aprobando cobro: ' + e.message);
        setBtnLoading(btnEl, false);
    }
}

async function rechazarCobroPendienteBolsas(abono, meta, btnEl) {
    const motivo = prompt(
        '¿Por qué rechazas el cobro de $' + parseNum(abono.monto_usd).toFixed(2) + ' ' + meta.moneda + ' a ' + abono.cliente + ' (reportado por ' + (meta.cobradoPor || 'vendedor') + ')?\n(Opcional, ej: No cayó el Pago Móvil)',
        'No cayó el pago'
    );
    if (motivo === null) return;

    setBtnLoading(btnEl, true, 'Rechazando...');
    try {
        const resUpd = await actualizarEstadoAbonoBolsas(abono, 'RECHAZADO', motivo.trim());
        if (resUpd.error) throw resUpd.error;

        alert('❌ Cobro marcado como rechazado. La deuda de ' + abono.cliente + ' no fue modificada.');
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error rechazando cobro: ' + e.message);
        setBtnLoading(btnEl, false);
    }
}

/* =========================================================
   6. HISTORIAL BOLSAS (FACTURAS, ABONOS, MOVIMIENTOS Y ANULAR)
   ========================================================= */
window.cambiarSubtabHistorialBolsas = function (tab) {
    subtabHistorialBolsas = tab;
    ['facturas', 'abonos', 'movimientos'].forEach(function (t) {
        const btn = document.getElementById('btn-hist-' + t);
        if (btn) {
            btn.style.background = (t === tab) ? '#38bdf8' : '#334155';
            btn.style.color = (t === tab) ? '#0f172a' : '#f8fafc';
        }
    });

    const filtrosFac = document.getElementById('b-hist-filtros-facturas');
    if (filtrosFac) {
        filtrosFac.style.display = (tab === 'facturas') ? 'flex' : 'none';
    }
    renderHistorialBolsas();
};

window.renderHistorialBolsas = function () {
    const cont = document.getElementById('b-hist-contenido');
    if (!cont) return;
    cont.innerHTML = '';

    if (subtabHistorialBolsas === 'facturas') {
        const q = (document.getElementById('b-hist-buscar') ? document.getElementById('b-hist-buscar').value : '').trim().toLowerCase();
        const estado = document.getElementById('b-hist-estado') ? document.getElementById('b-hist-estado').value : 'TODAS';

        const filtradas = bolsasTodasFacturas.filter(function (f) {
            if (estado === 'PAGADAS' && !f.pagada) return false;
            if (estado === 'PENDIENTES' && f.pagada) return false;
            if (!q) return true;
            return (f.cliente || '').toLowerCase().indexOf(q) !== -1
                || (f.productos || '').toLowerCase().indexOf(q) !== -1;
        });

        if (filtradas.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:16px;">No se encontraron facturas.</p>';
            return;
        }

        filtradas.slice(0, 100).forEach(function (f) {
            const fechaStr = new Date(f.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
            const mon = obtenerMonedaFactura(f);
            const orig = parseNum(f.total_original);
            const pend = parseNum(f.saldo_pendiente);
            const estadoBadge = f.pagada
                ? '<span class="badge-moneda badge-pagada">PAGADA</span>'
                : '<span class="badge-moneda badge-pendiente">PENDIENTE ($' + pend.toFixed(2) + ')</span>';
            const borderCol = f.pagada ? '#4ade80' : '#f87171';
            const vendedorNom = obtenerVendedorFactura(f);
            const notaLimpia = limpiarNotaFactura(f.nota_ref);
            const partesMeta = [];
            if (vendedorNom) partesMeta.push('👤 ' + escHtml(vendedorNom));
            if (notaLimpia) partesMeta.push('Ref: ' + escHtml(notaLimpia));
            if (f.monto_bs_ref > 0) partesMeta.push('Bs ' + parseNum(f.monto_bs_ref).toFixed(2));
            const extraRef = partesMeta.length > 0
                ? '<small style="display:block; color:#94a3b8; margin-top:4px;">' + partesMeta.join(' | ') + '</small>'
                : '';

            const btnAnularHtml = esJefeBolsas()
                ? '<button class="btn-anular-fac" style="background:#7f1d1d; color:#fecaca; padding:5px 10px; font-size:0.78rem; border:1px solid #ef4444;">Anular</button>'
                : '';

            const itemDiv = document.createElement('div');
            itemDiv.className = 'historial-item';
            itemDiv.style.borderLeftColor = borderCol;
            itemDiv.innerHTML =
                '<div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">' +
                    '<div style="flex:1; min-width:200px;">' +
                        '<small style="color:#38bdf8; font-weight:bold;">' + fechaStr + '</small> &middot; ' +
                        '<strong style="color:#fff;">' + escHtml(f.cliente) + '</strong> ' +
                        badgeMonedaHtml(mon) + ' ' + estadoBadge +
                        '<div style="color:#cbd5e1; font-size:0.9rem; margin-top:4px;">' + escHtml(f.productos) + '</div>' +
                        extraRef +
                    '</div>' +
                    '<div style="text-align:right; display:flex; flex-direction:column; align-items:flex-end; gap:6px;">' +
                        '<strong style="color:#4ade80; font-size:1.1rem;">$' + orig.toFixed(2) + ' ' + mon + '</strong>' +
                        '<div style="display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end;">' +
                            '<button class="btn-ver-recibo-fac" style="background:#334155; color:#f8fafc; padding:5px 9px; font-size:0.78rem; border:1px solid #475569;">🧾 Recibo</button>' +
                            btnAnularHtml +
                        '</div>' +
                    '</div>' +
                '</div>';

            itemDiv.querySelector('.btn-ver-recibo-fac').onclick = function () {
                mostrarReciboDesdeFacturaGuardada(f);
            };
            const btnAnular = itemDiv.querySelector('.btn-anular-fac');
            if (btnAnular) {
                btnAnular.onclick = function () {
                    anularFacturaBolsas(f);
                };
            }
            cont.appendChild(itemDiv);
        });
        return;
    }

    if (subtabHistorialBolsas === 'abonos') {
        if (bolsasTodosAbonos.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:16px;">No hay abonos registrados a&uacute;n.</p>';
            return;
        }

        bolsasTodosAbonos.slice(0, 100).forEach(function (a) {
            const fechaStr = new Date(a.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
            const meta = parsearMetaAbono(a);
            const bsTxt = parseNum(a.monto_bs_ref) > 0 ? ('Bs ' + parseNum(a.monto_bs_ref).toFixed(2)) : '';
            const partesDet = [];
            if (meta.cobradoPor) partesDet.push('👤 Cobrado por: ' + escHtml(meta.cobradoPor));
            if (meta.notaLimpia) partesDet.push('Ref: ' + escHtml(meta.notaLimpia));
            if (bsTxt) partesDet.push(bsTxt);

            let badgeEst = '<span class="badge-moneda badge-pagada">APROBADO</span>';
            let borderColor = '#4ade80';
            let montoStyle = 'color:#4ade80; font-size:1.1rem;';
            if (meta.estado === 'PENDIENTE') {
                badgeEst = '<span class="badge-moneda badge-pendiente-aprob">PENDIENTE</span>';
                borderColor = '#f59e0b';
                montoStyle = 'color:#fbbf24; font-size:1.1rem;';
            } else if (meta.estado === 'RECHAZADO') {
                badgeEst = '<span class="badge-moneda badge-rechazado">RECHAZADO</span>';
                borderColor = '#ef4444';
                montoStyle = 'color:#94a3b8; text-decoration:line-through; font-size:1.1rem;';
            }

            const motivoHtml = (meta.estado === 'RECHAZADO' && meta.motivoRechazo)
                ? '<small style="display:block; color:#fca5a5;">Motivo: ' + escHtml(meta.motivoRechazo) + '</small>'
                : '';

            cont.innerHTML +=
                '<div class="historial-item" style="border-left-color:' + borderColor + '; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">' +
                    '<div>' +
                        '<small style="color:#38bdf8; font-weight:bold;">' + fechaStr + '</small> ' +
                        badgeMonedaHtml(meta.moneda) + ' ' + badgeEst + '<br>' +
                        '<strong style="color:#fff;">' + escHtml(a.cliente) + '</strong>' +
                        (partesDet.length > 0 ? ('<small style="display:block; color:#94a3b8;">' + partesDet.join(' | ') + '</small>') : '') +
                        motivoHtml +
                    '</div>' +
                    '<strong style="' + montoStyle + '">+$' + parseNum(a.monto_usd).toFixed(2) + '</strong>' +
                '</div>';
        });
        return;
    }

    if (subtabHistorialBolsas === 'movimientos') {
        if (bolsasTodosMovimientos.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:16px;">No hay gastos ni compras registradas.</p>';
            return;
        }

        bolsasTodosMovimientos.slice(0, 100).forEach(function (m) {
            const fechaStr = new Date(m.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
            const info = extraerMetaMovimiento(m);
            const quienTxt = info.registradoPor ? (' &middot; <small style="color:#cbd5e1;">👤 ' + escHtml(info.registradoPor) + '</small>') : '';
            let badgeColor = '#f87171';
            let etiqueta = 'GASTO';
            if (m.tipo === 'COMPRA') { badgeColor = '#facc15'; etiqueta = 'COMPRA'; }
            if (m.tipo === 'PAGO_PROVEEDOR') { badgeColor = '#38bdf8'; etiqueta = 'ABONO PROVEEDOR'; }

            const btnDelHtml = esJefeBolsas()
                ? '<button class="btn-del-mov" style="background:#7f1d1d; color:#fecaca; padding:5px 9px; font-size:0.78rem; border:1px solid #ef4444;">X</button>'
                : '';

            const div = document.createElement('div');
            div.className = 'historial-item';
            div.style.borderLeftColor = badgeColor;
            div.innerHTML =
                '<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">' +
                    '<div>' +
                        '<small style="color:' + badgeColor + '; font-weight:bold;">' + etiqueta + '</small> &middot; ' +
                        '<small style="color:#94a3b8;">' + fechaStr + '</small>' + quienTxt + ' ' + badgeMonedaHtml(info.moneda) + '<br>' +
                        '<strong style="color:#fff;">' + escHtml(info.textoLimpio) + '</strong>' +
                    '</div>' +
                    '<div style="display:flex; align-items:center; gap:10px;">' +
                        '<strong style="color:#f87171;">-$' + parseNum(m.monto).toFixed(2) + '</strong>' +
                        btnDelHtml +
                    '</div>' +
                '</div>';

            const btnDel = div.querySelector('.btn-del-mov');
            if (btnDel) {
                btnDel.onclick = function () {
                    eliminarMovimientoBolsas(m.id, info.textoLimpio);
                };
            }
            cont.appendChild(div);
        });
    }
};

async function anularFacturaBolsas(fac) {
    const mon = obtenerMonedaFactura(fac);
    const confirmar = confirm(
        '¿Seguro que deseas ANULAR y eliminar esta factura?\n\n' +
        'Cliente: ' + fac.cliente + '\n' +
        'Monto: $' + parseNum(fac.total_original).toFixed(2) + ' ' + mon + '\n' +
        'Detalle: ' + fac.productos
    );
    if (!confirmar) return;

    const esHistorica = String(fac.productos || '').indexOf('[Hist.]') !== -1;
    let devolverStock = false;
    if (!esHistorica) {
        devolverStock = confirm('¿Deseas DEVOLVER las bolsas de esta factura al inventario actual?\n(Aceptar = Sí devolver al stock | Cancelar = Solo eliminar la factura)');
    }

    try {
        if (devolverStock && fac.productos) {
            const textoSinTags = String(fac.productos).replace(/\s*\[(Esp\.|Divisa \+5%|Hist\.|BCV|USDT)\]/g, '');
            const partes = textoSinTags.split(',');
            for (let i = 0; i < partes.length; i++) {
                const match = partes[i].trim().match(/^([\d.]+)M\s*\(\d+p\)\s+(.+)$/);
                if (!match) continue;
                const cantDevolver = parseNum(match[1]);
                const nombreProd = match[2].trim().toLowerCase();
                const prod = bolsasInventario.find(function (p) {
                    return p.nombre.trim().toLowerCase() === nombreProd;
                });
                if (prod && cantDevolver > 0) {
                    const resP = await db.from('bolsas_inventario').select('cantidad').eq('id', prod.id).single();
                    if (resP.data) {
                        const nuevaCant = round2(parseNum(resP.data.cantidad) + cantDevolver);
                        await db.from('bolsas_inventario').update({
                            cantidad: nuevaCant,
                            updated_at: new Date().toISOString()
                        }).eq('id', prod.id);
                    }
                }
            }
        }

        const resDel = await db.from('bolsas_facturas').delete().eq('id', fac.id);
        if (resDel.error) throw resDel.error;

        alert('Factura anulada correctamente.' + (devolverStock ? ' Se devolvi\u00f3 el stock al inventario.' : ''));
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error anulando factura: ' + e.message);
    }
}

async function eliminarMovimientoBolsas(id, concepto) {
    if (!confirm('¿Eliminar el movimiento "' + concepto + '"?')) return;
    try {
        const res = await db.from('bolsas_movimientos').delete().eq('id', id);
        if (res.error) throw res.error;
        await cargarTodoBolsas();
    } catch (e) {
        alert('Error eliminando movimiento: ' + e.message);
    }
}

/* =========================================================
   7. EXPORTAR A EXCEL (CSV COMPATIBLE CON EXCEL EN ESPAÑOL)
   ========================================================= */
function csvCell(val) {
    const s = String(val === null || val === undefined ? '' : val).replace(/"/g, '""');
    return '"' + s + '"';
}

function descargarCsvExcel(nombreArchivo, filas) {
    const contenido = '\uFEFF' + filas.map(function (row) {
        return row.map(csvCell).join(';');
    }).join('\r\n');

    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

window.exportarInventarioExcel = function () {
    const cap = recalcularCapitalBolsas(dirtyInventoryIds.size > 0);
    const fecha = hoyLocalYYYYMMDD();
    const filas = [
        ['INVENTARIO Y BALANCE DE CAPITAL (BOLSAS)', 'Fecha: ' + fecha, 'Tasa USDT: ' + tasaUsdtActual, 'Tasa BCV: ' + tasaBcvActual],
        [],
        ['Categoría', 'Producto', 'Costo (USDT)', 'Precio Normal (BCV)', 'Precio Especial (BCV)', 'Existencia (Millares)', 'Total (USDT)']
    ];

    bolsasInventario.forEach(function (p) {
        const costo = parseNum(p.costo);
        const cant = parseNum(p.cantidad);
        filas.push([
            p.categoria || 'GENERAL',
            p.nombre,
            costo.toFixed(2),
            parseNum(p.precio_venta).toFixed(2),
            parseNum(p.precio_especial).toFixed(2),
            cant,
            round2(costo * cant).toFixed(2)
        ]);
    });

    filas.push([]);
    filas.push(['RESUMEN DE CAPITAL (USDT)']);
    filas.push(['Inventario (USDT)', cap.totalInv.toFixed(2)]);
    filas.push(['+ Por Cobrar y Saldos (USDT)', cap.totalMeDeben.toFixed(2)]);
    filas.push(['- Por Pagar (USDT)', cap.totalDebo.toFixed(2)]);
    filas.push(['= CAPITAL TOTAL (USDT)', cap.capital.toFixed(2)]);

    descargarCsvExcel('Inventario_Bolsas_' + fecha + '.csv', filas);
};

window.exportarCorteExcel = function (idx) {
    const corte = bolsasCortesHistorial[idx];
    if (!corte) return;
    const fechaIso = new Date(corte.fecha).toISOString().slice(0, 10);
    const items = Array.isArray(corte.detalle_json) ? corte.detalle_json : [];

    const filas = [
        ['CORTE HISTORICO DE INVENTARIO (BOLSAS)', 'Fecha: ' + new Date(corte.fecha).toLocaleString('es-VE')],
        [],
        ['Producto', 'Costo (USDT)', 'Precio Normal (BCV)', 'Precio Especial (BCV)', 'Existencia (Millares)', 'Total (USDT)']
    ];

    items.forEach(function (it) {
        filas.push([
            it.nombre,
            parseNum(it.costo).toFixed(2),
            parseNum(it.precio_venta).toFixed(2),
            parseNum(it.precio_especial).toFixed(2),
            parseNum(it.cantidad),
            parseNum(it.total).toFixed(2)
        ]);
    });

    filas.push([]);
    filas.push(['Inventario (USDT)', parseNum(corte.total_inventario).toFixed(2)]);
    filas.push(['Por Cobrar y Saldos (USDT)', parseNum(corte.total_me_deben).toFixed(2)]);
    filas.push(['Por Pagar (USDT)', parseNum(corte.total_debo).toFixed(2)]);
    filas.push(['CAPITAL AL CIERRE (USDT)', parseNum(corte.capital_total).toFixed(2)]);
    filas.push(['GANANCIA DEL PERIODO (USDT)', parseNum(corte.ganancia_operativa).toFixed(2)]);

    descargarCsvExcel('Corte_Bolsas_' + fechaIso + '.csv', filas);
};

window.exportarDeudoresExcel = function () {
    const fecha = hoyLocalYYYYMMDD();
    const filas = [
        ['LISTADO DE FACTURAS PENDIENTES (DEUDORES)', 'Fecha: ' + fecha],
        [],
        ['Cliente', 'Fecha Factura', 'Productos', 'Moneda', 'Total Original', 'Saldo Pendiente']
    ];

    bolsasFacturasPendientes.forEach(function (f) {
        const mon = obtenerMonedaFactura(f);
        filas.push([
            f.cliente,
            new Date(f.fecha).toLocaleDateString('es-VE'),
            f.productos,
            mon,
            parseNum(f.total_original).toFixed(2),
            parseNum(f.saldo_pendiente).toFixed(2)
        ]);
    });

    descargarCsvExcel('Deudores_Bolsas_' + fecha + '.csv', filas);
};

/* =========================================================
   8. WHATSAPP: REPORTES, COBRO INDIVIDUAL Y CENTRO DE AVISOS
   ========================================================= */
const WA_STORAGE_KEY = 'bolsas_wa_telefonos_v1';
let waIndividualClienteActual = '';
let waCentroModoActual = 'cobro';
const waEnviadosSesion = new Set();

function cargarAgendaWhatsApp() {
    try {
        const raw = localStorage.getItem(WA_STORAGE_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch (e) {
        return {};
    }
}

function guardarTelefonoWhatsApp(nombreCliente, telefono) {
    const clave = (nombreCliente || '').trim().toLowerCase();
    if (!clave) return;
    const agenda = cargarAgendaWhatsApp();
    const telLimpio = (telefono || '').trim();
    if (telLimpio) {
        agenda[clave] = { nombre: nombreCliente.trim(), telefono: telLimpio };
    } else {
        delete agenda[clave];
    }
    try {
        localStorage.setItem(WA_STORAGE_KEY, JSON.stringify(agenda));
    } catch (e) {
        console.error('No se pudo guardar agenda local:', e);
    }
}

function obtenerTelefonoCliente(nombreCliente) {
    const clave = (nombreCliente || '').trim().toLowerCase();
    const agenda = cargarAgendaWhatsApp();
    return agenda[clave] ? agenda[clave].telefono : '';
}

function normalizarTelefonoVenezuela(tel) {
    let digits = String(tel || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (digits.startsWith('0') && digits.length === 11) {
        digits = '58' + digits.slice(1);
    } else if (digits.length === 10 && (digits.startsWith('41') || digits.startsWith('42') || digits.startsWith('2'))) {
        digits = '58' + digits;
    }
    return digits;
}

function abrirUrlWhatsApp(telefono, texto) {
    const num = normalizarTelefonoVenezuela(telefono);
    const enc = encodeURIComponent(texto);
    const url = num
        ? ('https://wa.me/' + num + '?text=' + enc)
        : ('https://wa.me/?text=' + enc);
    window.open(url, '_blank', 'noopener');
}

async function copiarAlPortapapeles(texto, mensajeOk) {
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(texto);
        } else {
            const ta = document.createElement('textarea');
            ta.value = texto;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
        }
        alert(mensajeOk || 'Copiado al portapapeles. Listo para pegar en WhatsApp.');
    } catch (e) {
        alert('No se pudo copiar autom\u00e1ticamente. Puedes seleccionar y copiar manualmente.');
    }
}

function obtenerGruposDeudoresActuales() {
    const grupos = {};
    bolsasFacturasPendientes.forEach(function (f) {
        const mon = obtenerMonedaFactura(f);
        const clave = f.cliente.trim().toLowerCase() + '||' + mon;
        const ts = new Date(f.fecha).getTime() || 0;
        if (!grupos[clave]) {
            grupos[clave] = {
                clave: clave,
                nombreMostrar: f.cliente.trim(),
                moneda: mon,
                totalDeuda: 0,
                fechaMasAntigua: ts,
                fechaMasReciente: ts,
                facturas: []
            };
        }
        grupos[clave].totalDeuda = round2(grupos[clave].totalDeuda + parseNum(f.saldo_pendiente));
        if (ts < grupos[clave].fechaMasAntigua) grupos[clave].fechaMasAntigua = ts;
        if (ts > grupos[clave].fechaMasReciente) grupos[clave].fechaMasReciente = ts;
        grupos[clave].facturas.push(f);
    });
    return Object.values(grupos);
}

function construirMensajeCobro(grupo) {
    const lineas = [
        'Hola ' + grupo.nombreMostrar + ', \u00bfcómo está? Le escribimos para recordarle su saldo pendiente con nosotros:',
        ''
    ];
    grupo.facturas.forEach(function (f) {
        const fechaCorta = new Date(f.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' });
        const pend = parseNum(f.saldo_pendiente);
        lineas.push('• ' + fechaCorta + ': ' + f.productos + ' — *$' + pend.toFixed(2) + ' ' + grupo.moneda + '*');
    });
    lineas.push('');
    lineas.push('*Total pendiente: $' + grupo.totalDeuda.toFixed(2) + ' ' + grupo.moneda + '*');
    lineas.push('¡Muchas gracias de antemano! Quedamos atentos.');
    return lineas.join('\n');
}

window.copiarReporteCapitalWhatsApp = function () {
    const cap = recalcularCapitalBolsas(dirtyInventoryIds.size > 0);
    const fecha = new Date().toLocaleDateString('es-VE');
    const facClientesEl = document.getElementById('b-facturas-clientes-total');
    const facDetalleEl = document.getElementById('b-facturas-clientes-detalle');

    const lineas = [
        '*📊 BALANCE DE CAPITAL — BOLSAS (' + fecha + ')*',
        'Tasas: USDT ' + tasaUsdtActual + ' | BCV ' + tasaBcvActual,
        '',
        '📦 *Inventario:* $' + cap.totalInv.toFixed(2) + ' USDT',
        '📥 *Por Cobrar y Saldos:* $' + cap.totalMeDeben.toFixed(2) + ' USDT',
        '   • Facturas Clientes: $' + (facClientesEl ? facClientesEl.innerText : '0.00') + ' USDT (' + (facDetalleEl ? facDetalleEl.innerText : '') + ')'
    ];

    bolsasPorCobrarExterno.forEach(function (pc) {
        const info = extraerInfoMoneda(pc.concepto, pc.moneda, 'USDT');
        const m = parseNum(pc.monto);
        const extra = info.moneda === 'BCV' ? (' (≈ $' + convertirAUsdt(m, 'BCV').toFixed(2) + ' USDT)') : '';
        lineas.push('   • ' + info.textoLimpio + ': $' + m.toFixed(2) + ' ' + info.moneda + extra);
    });

    lineas.push('📤 *Por Pagar:* -$' + cap.totalDebo.toFixed(2) + ' USDT');
    bolsasProveedores.forEach(function (pr) {
        const info = extraerInfoMoneda(pr.nombre, pr.moneda, 'USDT');
        const d = parseNum(pr.deuda);
        if (d > 0) {
            lineas.push('   • ' + info.textoLimpio + ': $' + d.toFixed(2) + ' ' + info.moneda);
        }
    });

    lineas.push('');
    lineas.push('💰 *CAPITAL TOTAL: $' + cap.capital.toFixed(2) + ' USDT*');

    copiarAlPortapapeles(lineas.join('\n'), 'Reporte de Balance copiado. ¡Listo para pegar en WhatsApp!');
};

window.copiarListaDeudoresWhatsApp = function () {
    const grupos = obtenerGruposDeudoresActuales();
    if (grupos.length === 0) return alert('No hay deudores pendientes.');

    const criterioOrden = document.getElementById('b-deudores-orden') ? document.getElementById('b-deudores-orden').value : 'MONTO_DESC';
    grupos.sort(function (a, b) {
        if (criterioOrden === 'ALFA') return a.nombreMostrar.localeCompare(b.nombreMostrar, 'es', { sensitivity: 'base' });
        if (criterioOrden === 'FECHA_ASC') return a.fechaMasAntigua - b.fechaMasAntigua;
        if (criterioOrden === 'FECHA_DESC') return b.fechaMasReciente - a.fechaMasReciente;
        if (criterioOrden === 'MONTO_ASC') return a.totalDeuda - b.totalDeuda;
        return b.totalDeuda - a.totalDeuda;
    });

    const fecha = new Date().toLocaleDateString('es-VE');
    const lineas = ['*👥 LISTA DE DEUDORES — BOLSAS (' + fecha + ')*', ''];
    let totBcv = 0;
    let totUsdt = 0;

    grupos.forEach(function (g, i) {
        lineas.push((i + 1) + '. *' + g.nombreMostrar + '*: $' + g.totalDeuda.toFixed(2) + ' ' + g.moneda + ' (' + g.facturas.length + ' fac.)');
        if (g.moneda === 'USDT') totUsdt = round2(totUsdt + g.totalDeuda);
        else totBcv = round2(totBcv + g.totalDeuda);
    });

    lineas.push('');
    if (totBcv > 0) lineas.push('*Total BCV:* $' + totBcv.toFixed(2));
    if (totUsdt > 0) lineas.push('*Total USDT:* $' + totUsdt.toFixed(2));

    copiarAlPortapapeles(lineas.join('\n'), 'Lista de deudores copiada. ¡Listo para pegar en WhatsApp!');
};

function abrirModalWhatsAppIndividual(grupo) {
    waIndividualClienteActual = grupo.nombreMostrar;
    document.getElementById('b-wai-cliente').innerText = grupo.nombreMostrar;
    document.getElementById('b-wai-telefono').value = obtenerTelefonoCliente(grupo.nombreMostrar);
    document.getElementById('b-wai-mensaje').value = construirMensajeCobro(grupo);
    abrirModal('modal-wa-individual');
}

window.enviarWhatsAppIndividual = function () {
    const tel = document.getElementById('b-wai-telefono').value.trim();
    const msg = document.getElementById('b-wai-mensaje').value.trim();
    if (!msg) return alert('El mensaje est\u00e1 vac\u00edo.');
    if (tel) guardarTelefonoWhatsApp(waIndividualClienteActual, tel);
    abrirUrlWhatsApp(tel, msg);
};

window.copiarMensajeWhatsAppIndividual = function () {
    const tel = document.getElementById('b-wai-telefono').value.trim();
    if (tel) guardarTelefonoWhatsApp(waIndividualClienteActual, tel);
    const msg = document.getElementById('b-wai-mensaje').value.trim();
    copiarAlPortapapeles(msg, 'Mensaje de cobro copiado.');
};

window.abrirModalWhatsAppCentro = function (modo) {
    waEnviadosSesion.clear();
    abrirModal('modal-wa-centro');
    cambiarModoWhatsAppCentro(modo || 'cobro');
};

window.cambiarModoWhatsAppCentro = function (modo) {
    waCentroModoActual = modo;
    const btnC = document.getElementById('btn-wac-cobro');
    const btnA = document.getElementById('btn-wac-aviso');
    const secAviso = document.getElementById('b-wac-seccion-aviso');

    if (btnC) {
        btnC.style.background = (modo === 'cobro') ? '#22c55e' : '#334155';
        btnC.style.color = (modo === 'cobro') ? '#052e16' : '#f8fafc';
    }
    if (btnA) {
        btnA.style.background = (modo === 'aviso') ? '#38bdf8' : '#334155';
        btnA.style.color = (modo === 'aviso') ? '#0f172a' : '#f8fafc';
    }
    if (secAviso) {
        secAviso.style.display = (modo === 'aviso') ? 'block' : 'none';
    }

    if (modo === 'aviso') {
        const ta = document.getElementById('b-wac-aviso-texto');
        if (ta && !ta.value.trim()) aplicarPlantillaAviso('sabaneta');
    }

    renderListaWhatsAppCentro();
};

window.aplicarPlantillaAviso = function (tipo) {
    const ta = document.getElementById('b-wac-aviso-texto');
    if (!ta) return;
    if (tipo === 'sabaneta') {
        ta.value = '¡Hola! Le avisamos que *mañana estaremos en Sabaneta* entregando bolsas. Si necesita hacer su pedido, avísenos por aquí para apartarlo. 📦';
    } else if (tipo === 'despacho') {
        ta.value = '¡Buenos días! *Hoy estaremos despachando pedidos* de bolsas. Si requiere mercancía, escríbanos su pedido por aquí. 🚚📦';
    } else {
        ta.value = '¡Hola! Ya estamos tomando pedidos de bolsas para esta semana. Escríbanos qué medidas necesita y con gusto le atendemos. 📦';
    }
};

window.copiarTextoAvisoWhatsApp = function () {
    const txt = (document.getElementById('b-wac-aviso-texto') ? document.getElementById('b-wac-aviso-texto').value : '').trim();
    if (!txt) return alert('Escribe primero el texto del aviso.');
    copiarAlPortapapeles(txt, 'Aviso copiado. Puedes pegarlo directo en tu Grupo o Lista de Difusi\u00f3n de WhatsApp.');
};

window.agregarContactoWhatsApp = function () {
    const nom = document.getElementById('b-wac-new-nombre').value.trim();
    const tel = document.getElementById('b-wac-new-tel').value.trim();
    if (!nom || !tel) return alert('Escribe el nombre del cliente y su tel\u00e9fono.');
    guardarTelefonoWhatsApp(nom, tel);
    document.getElementById('b-wac-new-nombre').value = '';
    document.getElementById('b-wac-new-tel').value = '';
    renderListaWhatsAppCentro();
};

function renderListaWhatsAppCentro() {
    const cont = document.getElementById('b-wac-lista');
    const ayuda = document.getElementById('b-wac-ayuda');
    if (!cont) return;
    cont.innerHTML = '';

    if (waCentroModoActual === 'cobro') {
        const grupos = obtenerGruposDeudoresActuales().sort(function (a, b) {
            return b.totalDeuda - a.totalDeuda;
        });

        if (ayuda) {
            ayuda.innerText = 'Pulsa "Cobrar" en cada deudor para abrir su WhatsApp con el mensaje listo (se marca ✅ al abrirlo). El teléfono que escribas queda guardado automáticamente.';
        }

        if (grupos.length === 0) {
            cont.innerHTML = '<p style="color:#4ade80; text-align:center; padding:14px;">No hay clientes con facturas pendientes.</p>';
            return;
        }

        grupos.forEach(function (g) {
            const enviado = waEnviadosSesion.has('cobro||' + g.clave);
            const telGuardado = obtenerTelefonoCliente(g.nombreMostrar);

            const row = document.createElement('div');
            row.className = 'side-ledger-row';
            row.style.flexWrap = 'wrap';
            row.innerHTML =
                '<div style="flex:1; min-width:150px;">' +
                    '<strong style="color:#fff;">' + escHtml(g.nombreMostrar) + '</strong> ' + badgeMonedaHtml(g.moneda) +
                    '<small style="display:block; color:#f87171; font-weight:bold;">$' + g.totalDeuda.toFixed(2) + ' (' + g.facturas.length + ' fac.)</small>' +
                '</div>' +
                '<div style="display:flex; align-items:center; gap:6px;">' +
                    '<input type="tel" class="wac-tel-input" value="' + escHtml(telGuardado) + '" placeholder="0412..." style="width:125px; margin-bottom:0; padding:6px 8px; font-size:0.84rem;">' +
                    '<button class="btn-wac-send" style="background:' + (enviado ? '#334155' : '#22c55e') + '; color:' + (enviado ? '#4ade80' : '#052e16') + '; padding:7px 11px; font-size:0.84rem; white-space:nowrap;">' +
                        (enviado ? '✅ Abierto' : '💬 Cobrar') +
                    '</button>' +
                '</div>';

            const telInput = row.querySelector('.wac-tel-input');
            telInput.onchange = function () {
                guardarTelefonoWhatsApp(g.nombreMostrar, telInput.value);
            };
            row.querySelector('.btn-wac-send').onclick = function () {
                const tel = telInput.value.trim();
                if (tel) guardarTelefonoWhatsApp(g.nombreMostrar, tel);
                waEnviadosSesion.add('cobro||' + g.clave);
                abrirUrlWhatsApp(tel, construirMensajeCobro(g));
                renderListaWhatsAppCentro();
            };

            cont.appendChild(row);
        });
        return;
    }

    if (ayuda) {
        ayuda.innerText = 'Envía el aviso uno a uno en 1 clic a tus clientes (o usa "Copiar aviso" arriba para pegarlo en tu Lista de Difusión de WhatsApp):';
    }

    const mapaClientes = {};
    const agenda = cargarAgendaWhatsApp();
    Object.keys(agenda).forEach(function (k) {
        mapaClientes[k] = { nombre: agenda[k].nombre, telefono: agenda[k].telefono };
    });
    bolsasTodasFacturas.forEach(function (f) {
        const nom = (f.cliente || '').trim();
        const k = nom.toLowerCase();
        if (nom && nom !== 'Cliente General' && !mapaClientes[k]) {
            mapaClientes[k] = { nombre: nom, telefono: obtenerTelefonoCliente(nom) };
        }
    });
    bolsasClientesEspeciales.forEach(function (c) {
        const nom = (c.nombre || '').trim();
        const k = nom.toLowerCase();
        if (nom && !mapaClientes[k]) {
            mapaClientes[k] = { nombre: nom, telefono: obtenerTelefonoCliente(nom) };
        }
    });

    const listaCli = Object.values(mapaClientes).sort(function (a, b) {
        if (a.telefono && !b.telefono) return -1;
        if (!a.telefono && b.telefono) return 1;
        return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
    });

    if (listaCli.length === 0) {
        cont.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:14px;">Agrega contactos arriba o registra facturas para ver tus clientes aqu&iacute;.</p>';
        return;
    }

    listaCli.forEach(function (cli) {
        const key = cli.nombre.toLowerCase();
        const enviado = waEnviadosSesion.has('aviso||' + key);

        const row = document.createElement('div');
        row.className = 'side-ledger-row';
        row.style.flexWrap = 'wrap';
        row.innerHTML =
            '<div style="flex:1; min-width:140px;"><strong style="color:#fff;">' + escHtml(cli.nombre) + '</strong></div>' +
            '<div style="display:flex; align-items:center; gap:6px;">' +
                '<input type="tel" class="wac-tel-input" value="' + escHtml(cli.telefono) + '" placeholder="0412..." style="width:125px; margin-bottom:0; padding:6px 8px; font-size:0.84rem;">' +
                '<button class="btn-wac-send" style="background:' + (enviado ? '#334155' : '#38bdf8') + '; color:' + (enviado ? '#4ade80' : '#0f172a') + '; padding:7px 11px; font-size:0.84rem; white-space:nowrap;">' +
                    (enviado ? '✅ Abierto' : '💬 Enviar') +
                '</button>' +
            '</div>';

        const telInput = row.querySelector('.wac-tel-input');
        telInput.onchange = function () {
            guardarTelefonoWhatsApp(cli.nombre, telInput.value);
        };
        row.querySelector('.btn-wac-send').onclick = function () {
            const txt = (document.getElementById('b-wac-aviso-texto') ? document.getElementById('b-wac-aviso-texto').value : '').trim();
            if (!txt) return alert('Escribe primero el mensaje del aviso arriba.');
            const tel = telInput.value.trim();
            if (tel) guardarTelefonoWhatsApp(cli.nombre, tel);
            waEnviadosSesion.add('aviso||' + key);
            abrirUrlWhatsApp(tel, txt);
            renderListaWhatsAppCentro();
        };

        cont.appendChild(row);
    });
}


/* =========================================================
   9. RECIBO / FACTURA COMPARTIBLE (VISTA PREVIA, PNG Y WHATSAPP)
   ========================================================= */
let reciboActualBolsas = null;

function mostrarReciboDesdeFacturaGuardada(fac) {
    const mon = obtenerMonedaFactura(fac);
    const textoSinTags = String(fac.productos || '').replace(/\s*\[(Esp\.|Divisa \+5%|Hist\.|BCV|USDT)\]/g, '').trim();
    const partes = textoSinTags ? textoSinTags.split(',') : [];
    const items = [];

    partes.forEach(function (parte) {
        const p = parte.trim();
        if (!p) return;
        const m = p.match(/^([\d.]+)M\s*\((\d+)p\)\s+(.+)$/);
        if (m) {
            items.push({
                cantidad: parseNum(m[1]),
                paquetes: parseInt(m[2], 10) || Math.round(parseNum(m[1]) * 10),
                nombre: m[3].trim(),
                precio: null,
                subtotal: null
            });
        } else {
            items.push({
                cantidad: null,
                paquetes: null,
                nombre: p,
                precio: null,
                subtotal: null
            });
        }
    });

    mostrarReciboFacturaBolsas({
        cliente: fac.cliente || 'Cliente General',
        fecha: fac.fecha ? new Date(fac.fecha) : new Date(),
        pagada: Boolean(fac.pagada),
        moneda: mon,
        total: parseNum(fac.total_original),
        saldoPendiente: parseNum(fac.saldo_pendiente),
        vendedor: obtenerVendedorFactura(fac),
        notaRef: limpiarNotaFactura(fac.nota_ref),
        montoBsRef: parseNum(fac.monto_bs_ref),
        historica: String(fac.productos || '').indexOf('[Hist.]') !== -1,
        items: items
    });
}

window.mostrarReciboFacturaBolsas = function (data) {
    reciboActualBolsas = data;
    const fechaObj = (data.fecha instanceof Date && !isNaN(data.fecha.getTime())) ? data.fecha : new Date();
    const fechaStr = fechaObj.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });

    const elFecha = document.getElementById('b-rec-fecha');
    const elEstado = document.getElementById('b-rec-estado');
    const elCli = document.getElementById('b-rec-cliente');
    const elVendRow = document.getElementById('b-rec-vendedor-row');
    const elVend = document.getElementById('b-rec-vendedor');
    const elRefRow = document.getElementById('b-rec-ref-row');
    const elRef = document.getElementById('b-rec-ref');
    const tbody = document.getElementById('b-rec-items');
    const elTotLbl = document.getElementById('b-rec-total-lbl');
    const elTotVal = document.getElementById('b-rec-total-val');
    const elPendRow = document.getElementById('b-rec-pend-row');

    if (elFecha) elFecha.innerText = 'Fecha: ' + fechaStr;
    if (elEstado) {
        elEstado.innerText = data.pagada ? 'PAGADA' : 'CRÉDITO / PENDIENTE';
        elEstado.className = 'recibo-estado-pill ' + (data.pagada ? 'recibo-estado-pagada' : 'recibo-estado-credito');
    }
    if (elCli) elCli.innerText = data.cliente;

    if (elVendRow && elVend) {
        if (data.vendedor) {
            elVend.innerText = data.vendedor;
            elVendRow.style.display = 'block';
        } else {
            elVendRow.style.display = 'none';
        }
    }

    const refPartes = [];
    if (data.notaRef) refPartes.push(data.notaRef);
    if (data.montoBsRef > 0) refPartes.push('Bs ' + parseNum(data.montoBsRef).toFixed(2));
    if (elRefRow && elRef) {
        if (refPartes.length > 0) {
            elRef.innerText = refPartes.join(' · ');
            elRefRow.style.display = 'block';
        } else {
            elRefRow.style.display = 'none';
        }
    }

    if (tbody) {
        tbody.innerHTML = '';
        (data.items || []).forEach(function (it) {
            const cantTxt = (it.cantidad !== null && it.cantidad !== undefined)
                ? (it.cantidad + 'M (' + it.paquetes + 'p)')
                : '—';
            const precioSubTxt = (it.precio !== null && it.precio !== undefined)
                ? ('<small style="display:block; color:#64748b; font-size:0.76rem;">$' + parseNum(it.precio).toFixed(2) + ' c/M</small>')
                : '';
            const subtTxt = (it.subtotal !== null && it.subtotal !== undefined)
                ? ('$' + parseNum(it.subtotal).toFixed(2))
                : '—';

            const tr = document.createElement('tr');
            tr.innerHTML =
                '<td style="white-space:nowrap; font-weight:600;">' + escHtml(cantTxt) + '</td>' +
                '<td><b>' + escHtml(it.nombre) + '</b>' + precioSubTxt + '</td>' +
                '<td style="text-align:right; font-weight:700; white-space:nowrap;">' + subtTxt + '</td>';
            tbody.appendChild(tr);
        });
    }

    if (elTotLbl) elTotLbl.innerText = 'TOTAL (' + data.moneda + '):';
    if (elTotVal) elTotVal.innerText = '$' + parseNum(data.total).toFixed(2);

    if (elPendRow) {
        if (!data.pagada && parseNum(data.saldoPendiente) > 0 && parseNum(data.saldoPendiente) < parseNum(data.total)) {
            elPendRow.innerText = 'Saldo pendiente actual: $' + parseNum(data.saldoPendiente).toFixed(2) + ' ' + data.moneda;
            elPendRow.style.display = 'block';
        } else {
            elPendRow.style.display = 'none';
        }
    }

    abrirModal('modal-recibo-bolsas');
};

function envolverTextoCanvas(ctx, texto, maxWidth) {
    const palabras = String(texto || '').split(/\s+/);
    const lineas = [];
    let actual = '';
    palabras.forEach(function (pal) {
        const prueba = actual ? (actual + ' ' + pal) : pal;
        if (ctx.measureText(prueba).width > maxWidth && actual) {
            lineas.push(actual);
            actual = pal;
        } else {
            actual = prueba;
        }
    });
    if (actual) lineas.push(actual);
    return lineas.length > 0 ? lineas : [''];
}

function generarCanvasReciboBolsas(data) {
    const W = 760;
    const pad = 42;
    const items = data.items || [];

    const tmpCanvas = document.createElement('canvas');
    const tmpCtx = tmpCanvas.getContext('2d');
    tmpCtx.font = 'bold 21px Segoe UI, sans-serif';

    const filasPreparadas = items.map(function (it) {
        const lineasNom = envolverTextoCanvas(tmpCtx, it.nombre, 360);
        const alto = Math.max(46, lineasNom.length * 26 + (it.precio !== null ? 24 : 10));
        return { item: it, lineasNom: lineasNom, alto: alto };
    });

    const refPartes = [];
    if (data.notaRef) refPartes.push(data.notaRef);
    if (data.montoBsRef > 0) refPartes.push('Bs ' + parseNum(data.montoBsRef).toFixed(2));

    let altoMeta = 42;
    if (data.vendedor) altoMeta += 30;
    if (refPartes.length > 0) altoMeta += 30;

    const altoTabla = 46 + filasPreparadas.reduce(function (s, f) { return s + f.alto; }, 0);
    const altoExtraPend = (!data.pagada && parseNum(data.saldoPendiente) > 0 && parseNum(data.saldoPendiente) < parseNum(data.total)) ? 34 : 0;
    const H = pad + 88 + altoMeta + 18 + altoTabla + 22 + 78 + altoExtraPend + 58 + pad;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    let y = pad + 26;
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 32px Segoe UI, sans-serif';
    ctx.fillText('NOTA DE ENTREGA', pad, y);

    const estadoTxt = data.pagada ? 'PAGADA' : 'CRÉDITO / PENDIENTE';
    ctx.font = '700 18px Segoe UI, sans-serif';
    const estW = ctx.measureText(estadoTxt).width + 28;
    const estX = W - pad - estW;
    ctx.fillStyle = data.pagada ? '#dcfce7' : '#fee2e2';
    ctx.fillRect(estX, y - 26, estW, 34);
    ctx.strokeStyle = data.pagada ? '#86efac' : '#fca5a5';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(estX, y - 26, estW, 34);
    ctx.fillStyle = data.pagada ? '#166534' : '#991b1b';
    ctx.fillText(estadoTxt, estX + 14, y - 3);

    const fechaObj = (data.fecha instanceof Date && !isNaN(data.fecha.getTime())) ? data.fecha : new Date();
    const fechaStr = fechaObj.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    y += 28;
    ctx.fillStyle = '#475569';
    ctx.font = '500 19px Segoe UI, sans-serif';
    ctx.fillText('Fecha: ' + fechaStr, pad, y);

    y += 18;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(W - pad, y);
    ctx.stroke();

    y += 34;
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 22px Segoe UI, sans-serif';
    ctx.fillText('Cliente: ' + data.cliente, pad, y);

    if (data.vendedor) {
        y += 30;
        ctx.fillStyle = '#334155';
        ctx.font = '500 19px Segoe UI, sans-serif';
        ctx.fillText('Atendido por: ' + data.vendedor, pad, y);
    }
    if (refPartes.length > 0) {
        y += 30;
        ctx.fillStyle = '#334155';
        ctx.font = '500 19px Segoe UI, sans-serif';
        ctx.fillText('Referencia: ' + refPartes.join(' · '), pad, y);
    }

    y += 28;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(pad, y, W - pad * 2, 40);
    ctx.fillStyle = '#475569';
    ctx.font = '700 17px Segoe UI, sans-serif';
    ctx.fillText('CANT.', pad + 10, y + 26);
    ctx.fillText('PRODUCTO', pad + 160, y + 26);
    ctx.textAlign = 'right';
    ctx.fillText('SUBTOTAL', W - pad - 10, y + 26);
    ctx.textAlign = 'left';
    y += 46;

    filasPreparadas.forEach(function (f) {
        const it = f.item;
        const cantTxt = (it.cantidad !== null && it.cantidad !== undefined)
            ? (it.cantidad + 'M (' + it.paquetes + 'p)')
            : '—';
        const subtTxt = (it.subtotal !== null && it.subtotal !== undefined)
            ? ('$' + parseNum(it.subtotal).toFixed(2))
            : '—';

        ctx.fillStyle = '#334155';
        ctx.font = '600 19px Segoe UI, sans-serif';
        ctx.fillText(cantTxt, pad + 10, y + 24);

        ctx.fillStyle = '#0f172a';
        ctx.font = '700 20px Segoe UI, sans-serif';
        f.lineasNom.forEach(function (ln, idxLn) {
            ctx.fillText(ln, pad + 160, y + 24 + (idxLn * 24));
        });

        if (it.precio !== null && it.precio !== undefined) {
            ctx.fillStyle = '#64748b';
            ctx.font = '500 16px Segoe UI, sans-serif';
            ctx.fillText('$' + parseNum(it.precio).toFixed(2) + ' c/M', pad + 160, y + 24 + (f.lineasNom.length * 24));
        }

        ctx.textAlign = 'right';
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 20px Segoe UI, sans-serif';
        ctx.fillText(subtTxt, W - pad - 10, y + 24);
        ctx.textAlign = 'left';

        y += f.alto;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad, y - 4);
        ctx.lineTo(W - pad, y - 4);
        ctx.stroke();
    });

    y += 18;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(pad, y, W - pad * 2, 74);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, y, W - pad * 2, 74);

    ctx.fillStyle = '#334155';
    ctx.font = '700 24px Segoe UI, sans-serif';
    ctx.fillText('TOTAL (' + data.moneda + '):', pad + 18, y + 46);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 34px Segoe UI, sans-serif';
    ctx.fillText('$' + parseNum(data.total).toFixed(2), W - pad - 18, y + 49);
    ctx.textAlign = 'left';
    y += 84;

    if (altoExtraPend > 0) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#b91c1c';
        ctx.font = '700 19px Segoe UI, sans-serif';
        ctx.fillText('Saldo pendiente actual: $' + parseNum(data.saldoPendiente).toFixed(2) + ' ' + data.moneda, W - pad, y + 20);
        ctx.textAlign = 'left';
        y += altoExtraPend;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 18px Segoe UI, sans-serif';
    ctx.fillText('¡Gracias por su compra!', W / 2, y + 36);
    ctx.textAlign = 'left';

    return canvas;
}

window.compartirOGuardarImagenReciboBolsas = function () {
    if (!reciboActualBolsas) return;
    const canvas = generarCanvasReciboBolsas(reciboActualBolsas);
    const clienteSlug = String(reciboActualBolsas.cliente || 'Cliente').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 28);
    const fechaSlug = hoyLocalYYYYMMDD();
    const nombreArchivo = 'Factura_' + clienteSlug + '_' + fechaSlug + '.png';

    canvas.toBlob(async function (blob) {
        if (!blob) return alert('No se pudo generar la imagen.');

        try {
            if (navigator.share && navigator.canShare) {
                const file = new File([blob], nombreArchivo, { type: 'image/png' });
                if (navigator.canShare({ files: [file] })) {
                    await navigator.share({
                        title: 'Nota de Entrega - ' + reciboActualBolsas.cliente,
                        files: [file]
                    });
                    return;
                }
            }
        } catch (e) {
            if (e && e.name === 'AbortError') return;
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = nombreArchivo;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }, 'image/png');
};

window.enviarReciboWhatsAppTextoBolsas = function () {
    if (!reciboActualBolsas) return;
    const d = reciboActualBolsas;
    const fechaObj = (d.fecha instanceof Date && !isNaN(d.fecha.getTime())) ? d.fecha : new Date();
    const fechaStr = fechaObj.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const estadoTxt = d.pagada ? 'PAGADA ✅' : 'CRÉDITO / PENDIENTE 📝';

    const lineas = [
        '*🧾 NOTA DE ENTREGA*',
        'Fecha: ' + fechaStr + ' | Estado: ' + estadoTxt,
        'Cliente: *' + d.cliente + '*',
        ''
    ];
    (d.items || []).forEach(function (it) {
        const cantTxt = (it.cantidad !== null && it.cantidad !== undefined)
            ? (it.cantidad + 'M (' + it.paquetes + 'p) ')
            : '';
        const subtTxt = (it.subtotal !== null && it.subtotal !== undefined)
            ? (' — *$' + parseNum(it.subtotal).toFixed(2) + '*')
            : '';
        lineas.push('• ' + cantTxt + it.nombre + subtTxt);
    });
    lineas.push('');
    lineas.push('*TOTAL: $' + parseNum(d.total).toFixed(2) + ' ' + d.moneda + '*');
    if (d.notaRef || d.montoBsRef > 0) {
        const r = [];
        if (d.notaRef) r.push(d.notaRef);
        if (d.montoBsRef > 0) r.push('Bs ' + parseNum(d.montoBsRef).toFixed(2));
        lineas.push('Ref: ' + r.join(' · '));
    }
    lineas.push('¡Gracias por su compra!');

    const tel = obtenerTelefonoCliente(d.cliente);
    abrirUrlWhatsApp(tel, lineas.join('\n'));
};
