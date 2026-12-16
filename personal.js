/* =========================================================
   MODULO EXCLUSIVO: ESPACIO PERSONAL (KAWA · ROL 'SUPERADMIN')
   - Consolidacion en BCV con soporte BCV / USDT
   - Cuadro Me Deben / Debo, Ventas diarias, Gastos diarios
   - Sistema de Capturas / Cierres historicos con Excel
   - Calculo semanal del 10% Diezmos + registro de entregas
   ========================================================= */

let pCuentas = [];
let pVentas = [];
let pGastos = [];
let pCapturas = [];
let pDiezmosCierres = [];
let pDiezmosPagos = [];
let pPedidos = [];

let pTasaUsdt = 1090;
let pTasaBcv = 922;
let pSaldoDiezmos = 0;
let pSaldoDiezmosKp3d = 0;
let pSaldoDiezmosBolsas = 0;
let pSaldoDiezmosOtro = 0;
let pSoportaNegocioCols = true;
let pPeriodoDiario = 'hoy';
let pNegocioDiario = 'TODOS';
let pEditCuentaId = null;
let pEditCuentaTipo = 'ME_DEBEN';
let pEditCuentaPedidoId = null;
let pFiltroPedidos = 'pendientes';
let pPedidoImgNueva = null;
let pPedidoImgEdit = null;
let pEditPedidoId = null;

/* =========================================================
   0. UTILIDADES
   ========================================================= */
function pEsc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function pNum(val) {
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    if (!val) return 0;
    const n = parseFloat(String(val).replace(',', '.'));
    return isNaN(n) ? 0 : n;
}

function pRound2(n) {
    return Math.round(((parseFloat(n) || 0) + Number.EPSILON) * 100) / 100;
}

function pHoyISO() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function pConvertirABcv(monto, moneda) {
    const m = pNum(monto);
    if (moneda === 'USDT') {
        const factor = (pTasaBcv > 0) ? (pTasaUsdt / pTasaBcv) : 1;
        return pRound2(m * factor);
    }
    return pRound2(m);
}

function pConvertirBcvAUsdt(montoBcv) {
    const m = pNum(montoBcv);
    const factor = (pTasaUsdt > 0) ? (pTasaBcv / pTasaUsdt) : 1;
    return pRound2(m * factor);
}

function pBadgeMoneda(moneda) {
    return moneda === 'USDT'
        ? '<span class="badge-moneda badge-usdt">USDT</span>'
        : '<span class="badge-moneda badge-bcv">BCV</span>';
}

function pNormalizarNegocio(negRaw, textoFallback) {
    const up = String(negRaw || '').trim().toUpperCase();
    if (up === 'KP3D' || up === 'BOLSAS' || up === 'OTRO') return up;
    const txt = String(textoFallback || '');
    const m = txt.match(/\[(KP3D|BOLSAS|OTRO)\]/i);
    if (m) return m[1].toUpperCase();
    return 'KP3D';
}

function pLimpiarTagNegocio(str) {
    return String(str || '').replace(/\s*\[(KP3D|BOLSAS|OTRO)\]\s*/gi, ' ').replace(/\s+/g, ' ').trim();
}

function pLabelNegocio(neg) {
    if (neg === 'BOLSAS') return 'Bolsas';
    if (neg === 'OTRO') return 'Otro';
    if (neg === 'TODOS') return 'Todos';
    return 'KP3D';
}

function pBadgeNegocio(neg) {
    const n = pNormalizarNegocio(neg, '');
    if (n === 'BOLSAS') {
        return '<span class="badge-moneda" style="background:rgba(2,132,199,0.16); color:#0369a1; border:1px solid rgba(2,132,199,0.38);">🛍️ Bolsas</span>';
    }
    if (n === 'OTRO') {
        return '<span class="badge-moneda" style="background:rgba(100,116,139,0.16); color:#475569; border:1px solid rgba(100,116,139,0.38);">💼 Otro</span>';
    }
    return '<span class="badge-moneda" style="background:rgba(13,148,136,0.16); color:#0f766e; border:1px solid rgba(13,148,136,0.40);">🖨️ KP3D</span>';
}

function pEsErrorColumnaFaltante(error) {
    if (!error) return false;
    const msg = (String(error.message || '') + ' ' + String(error.details || '')).toLowerCase();
    return error.code === '42703' || error.code === 'PGRST204' || msg.indexOf('column') !== -1 || msg.indexOf('schema cache') !== -1;
}

function pSetBtnLoading(btnId, loading, texto) {
    const btn = typeof btnId === 'string' ? document.getElementById(btnId) : btnId;
    if (!btn) return;
    if (loading) {
        if (!btn.dataset.origText) btn.dataset.origText = btn.innerText;
        btn.disabled = true;
        if (texto) btn.innerText = texto;
    } else {
        btn.disabled = false;
        if (btn.dataset.origText) {
            btn.innerText = btn.dataset.origText;
            delete btn.dataset.origText;
        }
    }
}

/* =========================================================
   1. INICIALIZACION Y NAVEGACION
   ========================================================= */
function pEsSoloPedidos() {
    return typeof currentRole !== 'undefined' && currentRole === 'PERSONAL_PEDIDOS';
}

function pUsuarioActualCorto() {
    try {
        if (typeof currentUser === 'string' && currentUser.trim()) {
            return currentUser.split('@')[0].trim();
        }
        if (currentUser && typeof currentUser === 'object' && currentUser.email) {
            return String(currentUser.email).split('@')[0].trim();
        }
    } catch (_) {}
    return 'kawa';
}

function actualizarSaludoPersonal() {
    const ahora = new Date();
    const h = ahora.getHours();
    const saludo = h < 12 ? 'Buenos días' : (h < 19 ? 'Buenas tardes' : 'Buenas noches');
    const base = pUsuarioActualCorto();
    const nombre = base ? (base.charAt(0).toUpperCase() + base.slice(1)) : 'Kawa';

    const elTit = document.getElementById('p-saludo-titulo');
    if (elTit) elTit.innerText = saludo + ', ' + nombre;

    const elFec = document.getElementById('p-saludo-fecha');
    if (elFec) {
        const fechaLarga = ahora.toLocaleDateString('es-VE', {
            weekday: 'long',
            day: 'numeric',
            month: 'long'
        });
        const fechaCap = fechaLarga.charAt(0).toUpperCase() + fechaLarga.slice(1);
        elFec.innerText = pEsSoloPedidos()
            ? (fechaCap + ' · Pedidos Pendientes (Impresión 3D)')
            : (fechaCap + ' · Balance consolidado en BCV');
    }
}

window.iniciarModuloPersonal = function () {
    const soloPedidos = pEsSoloPedidos();
    const nav = document.getElementById('nav-personal');
    const heroActions = document.getElementById('p-hero-actions');
    const shell = document.getElementById('p-glass-shell');

    if (nav) nav.style.display = soloPedidos ? 'none' : 'flex';
    if (heroActions) heroActions.style.display = soloPedidos ? 'none' : 'flex';
    if (shell) shell.classList.toggle('solo-pedidos', soloPedidos);

    actualizarSaludoPersonal();

    if (soloPedidos) {
        mostrarPanelPersonal('p-pedidos');
        cargarPedidosPersonal();
        return;
    }

    const hoy = pHoyISO();
    const elVf = document.getElementById('p-v-fecha');
    const elGf = document.getElementById('p-g-fecha');
    if (elVf && !elVf.value) elVf.value = hoy;
    if (elGf && !elGf.value) elGf.value = hoy;

    mostrarPanelPersonal('p-balance');
    cargarTodoPersonal();
};

window.mostrarPanelPersonal = function (panelId) {
    if (pEsSoloPedidos() && panelId !== 'p-pedidos') {
        panelId = 'p-pedidos';
    }

    document.querySelectorAll('.p-panel').forEach(function (p) {
        p.style.display = 'none';
    });
    const target = document.getElementById(panelId);
    if (target) target.style.display = 'block';

    document.querySelectorAll('#nav-personal .glass-nav-btn').forEach(function (btn) {
        btn.classList.remove('active');
    });
    const activeBtn = document.getElementById('btn-nav-' + panelId);
    if (activeBtn) activeBtn.classList.add('active');

    if (panelId === 'p-balance') renderGraficosPersonal();
    if (panelId === 'p-diario') {
        actualizarPreviewGananciaPersonal();
        renderDiarioPersonal();
    }
    if (panelId === 'p-pedidos') renderPedidosPersonal();
    if (panelId === 'p-diezmos') renderDiezmosPersonal();
    if (panelId === 'p-capturas') renderCapturasPersonal();
};

window.cargarTodoPersonal = async function () {
    if (pEsSoloPedidos()) {
        await cargarPedidosPersonal();
        return;
    }
    await cargarConfigPersonal();
    await Promise.all([
        cargarCuentasPersonal(),
        cargarVentasPersonal(),
        cargarGastosPersonal(),
        cargarCapturasPersonal(),
        cargarDiezmosPersonal(),
        cargarPedidosPersonal()
    ]);
    recalcularBalancePersonal();
    renderDiarioPersonal();
    renderDiezmosPersonal();
    renderCapturasPersonal();
};

async function pGuardarConfigPersonalDb(opts) {
    const u = opts && opts.tasa_usdt !== undefined ? opts.tasa_usdt : pTasaUsdt;
    const b = opts && opts.tasa_bcv !== undefined ? opts.tasa_bcv : pTasaBcv;
    const sKp = opts && opts.saldo_kp3d !== undefined ? opts.saldo_kp3d : pSaldoDiezmosKp3d;
    const sBo = opts && opts.saldo_bolsas !== undefined ? opts.saldo_bolsas : pSaldoDiezmosBolsas;
    const sOt = opts && opts.saldo_otro !== undefined ? opts.saldo_otro : pSaldoDiezmosOtro;
    const sTot = opts && opts.saldo_total !== undefined ? opts.saldo_total : pRound2(sKp + sBo + sOt);

    const payloadFull = {
        id: 1,
        tasa_usdt: u,
        tasa_bcv: b,
        saldo_diezmos: sTot,
        saldo_diezmos_kp3d: sKp,
        saldo_diezmos_bolsas: sBo,
        saldo_diezmos_otro: sOt
    };
    const payloadBase = {
        id: 1,
        tasa_usdt: u,
        tasa_bcv: b,
        saldo_diezmos: sTot
    };

    let res = await db.from('personal_config').upsert([pSoportaNegocioCols ? payloadFull : payloadBase]);
    if (res.error && pSoportaNegocioCols && pEsErrorColumnaFaltante(res.error)) {
        pSoportaNegocioCols = false;
        res = await db.from('personal_config').upsert([payloadBase]);
    }
    return res;
}

async function cargarConfigPersonal() {
    try {
        const res = await db.from('personal_config').select('*').eq('id', 1).maybeSingle();
        if (res.error) throw res.error;
        if (res.data) {
            pTasaUsdt = pNum(res.data.tasa_usdt) || 1090;
            pTasaBcv = pNum(res.data.tasa_bcv) || 922;
            pSaldoDiezmos = pNum(res.data.saldo_diezmos);
            if (Object.prototype.hasOwnProperty.call(res.data, 'saldo_diezmos_kp3d')) {
                pSoportaNegocioCols = true;
                pSaldoDiezmosKp3d = pNum(res.data.saldo_diezmos_kp3d);
                pSaldoDiezmosBolsas = pNum(res.data.saldo_diezmos_bolsas);
                pSaldoDiezmosOtro = pNum(res.data.saldo_diezmos_otro);
                const suma = pRound2(pSaldoDiezmosKp3d + pSaldoDiezmosBolsas + pSaldoDiezmosOtro);
                if (suma > 0 || pSaldoDiezmos === 0) {
                    pSaldoDiezmos = suma;
                }
            } else {
                pSoportaNegocioCols = false;
                pSaldoDiezmosKp3d = pSaldoDiezmos;
                pSaldoDiezmosBolsas = 0;
                pSaldoDiezmosOtro = 0;
            }
        }
    } catch (e) {
        console.warn('personal_config aún no disponible:', e.message);
    }

    const elU = document.getElementById('p-tasa-usdt');
    const elB = document.getElementById('p-tasa-bcv');
    if (elU) elU.value = pTasaUsdt;
    if (elB) elB.value = pTasaBcv;
    actualizarTextoRatioPersonal();
}

function actualizarTextoRatioPersonal() {
    const el = document.getElementById('p-ratio-info');
    if (!el) return;
    const factor = (pTasaBcv > 0) ? (pTasaUsdt / pTasaBcv) : 1;
    el.innerText = '1 USDT = $' + factor.toFixed(4) + ' BCV (Todas las cuentas USDT se convierten automáticamente a BCV)';
}

window.guardarTasasPersonal = async function () {
    const u = pNum(document.getElementById('p-tasa-usdt').value);
    const b = pNum(document.getElementById('p-tasa-bcv').value);
    if (u <= 0 || b <= 0) return alert('Ingresa tasas válidas mayores a 0.');

    pSetBtnLoading('btn-guardar-tasas-personal', true, 'Guardando...');
    try {
        const res = await pGuardarConfigPersonalDb({ tasa_usdt: u, tasa_bcv: b });
        if (res.error) throw res.error;

        pTasaUsdt = u;
        pTasaBcv = b;
        actualizarTextoRatioPersonal();
        renderCuentasPersonal();
        recalcularBalancePersonal();
        renderDiarioPersonal();
        renderDiezmosPersonal();
        alert('✅ Tasas personales actualizadas (USDT=' + u + ' / BCV=' + b + ').');
    } catch (e) {
        alert('Error guardando tasas personales: ' + e.message);
    } finally {
        pSetBtnLoading('btn-guardar-tasas-personal', false);
    }
};

/* =========================================================
   2. BALANCE PERSONAL: MI DINERO, ME DEBEN Y DEBO (BCV / USDT)
   ========================================================= */
let pSoportaTipoMiDinero = true;
let pSoportaFormulaCol = true;

function pEvaluarFormula(rawStr) {
    const orig = String(rawStr === null || rawStr === undefined ? '' : rawStr).trim();
    if (!orig) return { ok: false, error: 'Vacío' };

    let expr = orig.replace(/^=+/, '').replace(/,/g, '.').replace(/\s+/g, '');
    if (!expr || !/^[0-9.+\-*/()]+$/.test(expr)) {
        return { ok: false, error: 'Caracteres no válidos' };
    }

    let pos = 0;
    function parseExpr() {
        let val = parseTerm();
        while (pos < expr.length && (expr[pos] === '+' || expr[pos] === '-')) {
            const op = expr[pos++];
            const rhs = parseTerm();
            val = (op === '+') ? (val + rhs) : (val - rhs);
        }
        return val;
    }
    function parseTerm() {
        let val = parseFactor();
        while (pos < expr.length && (expr[pos] === '*' || expr[pos] === '/')) {
            const op = expr[pos++];
            const rhs = parseFactor();
            if (op === '/' && rhs === 0) throw new Error('División entre cero');
            val = (op === '*') ? (val * rhs) : (val / rhs);
        }
        return val;
    }
    function parseFactor() {
        if (expr[pos] === '+') { pos++; return parseFactor(); }
        if (expr[pos] === '-') { pos++; return -parseFactor(); }
        if (expr[pos] === '(') {
            pos++;
            const val = parseExpr();
            if (expr[pos] !== ')') throw new Error('Falta paréntesis');
            pos++;
            return val;
        }
        const start = pos;
        let dots = 0;
        while (pos < expr.length && ((expr[pos] >= '0' && expr[pos] <= '9') || expr[pos] === '.')) {
            if (expr[pos] === '.') dots++;
            pos++;
        }
        if (pos === start || dots > 1) throw new Error('Número inválido');
        const num = parseFloat(expr.slice(start, pos));
        if (isNaN(num)) throw new Error('Número inválido');
        return num;
    }

    try {
        const res = parseExpr();
        if (pos !== expr.length || !isFinite(res)) return { ok: false, error: 'Expresión incompleta' };
        const sinSignoIni = expr.replace(/^[+-]/, '');
        const esFormula = /[+\-*/()]/.test(sinSignoIni) || orig.charAt(0) === '=';
        return {
            ok: true,
            valor: pRound2(res),
            esFormula: esFormula,
            formula: esFormula ? orig : ''
        };
    } catch (_) {
        return { ok: false, error: 'Fórmula inválida' };
    }
}

function pNormalizarCuenta(item) {
    let rawDesc = String((item && item.descripcion) || '').trim();
    const tieneTagDisp = /\s*\[DISPONIBLE\]/i.test(rawDesc);
    let formula = (item && item.formula) ? String(item.formula).trim() : '';
    let pedidoId = null;

    const matchPed = rawDesc.match(/\s*\[PED:(\d+)\]/i);
    if (matchPed) {
        pedidoId = parseInt(matchPed[1], 10);
        rawDesc = rawDesc.replace(/\s*\[PED:\d+\]/gi, '');
    }

    const matchFx = rawDesc.match(/\s*\[FX:([^\]]+)\]/i);
    if (matchFx) {
        if (!formula) formula = matchFx[1].trim();
        rawDesc = rawDesc.replace(/\s*\[FX:[^\]]+\]/gi, '');
    }
    const descLimpia = rawDesc.replace(/\s*\[DISPONIBLE\]/gi, '').trim();

    let tipoReal = (item && item.tipo) || 'ME_DEBEN';
    if (tipoReal === 'ME_DEBEN' && tieneTagDisp) {
        tipoReal = 'MI_DINERO';
    }
    return {
        id: item.id,
        tipo: tipoReal,
        descripcion: descLimpia,
        monto: pNum(item.monto),
        moneda: item.moneda === 'USDT' ? 'USDT' : 'BCV',
        orden: item.orden || 0,
        formula: formula,
        pedidoId: pedidoId
    };
}

function pEsErrorCheckTipo(error) {
    if (!error) return false;
    const msg = String(error.message || '') + ' ' + String(error.details || '');
    return error.code === '23514' || msg.toLowerCase().indexOf('personal_cuentas_tipo_check') !== -1;
}

async function pGuardarCuentaEnDb(accion, id, datos) {
    const formulaLimpia = String(datos.formula || '').replace(/[\[\]]/g, '').trim();

    const construirPayload = function (usarFallbackTipo, usarFallbackFormula) {
        let descFinal = String(datos.descripcion || '').trim();
        if (datos.pedidoId) {
            descFinal += ' [PED:' + datos.pedidoId + ']';
        }
        if (usarFallbackFormula && formulaLimpia) {
            descFinal += ' [FX:' + formulaLimpia + ']';
        }
        if (usarFallbackTipo) {
            descFinal += ' [DISPONIBLE]';
        }
        const p = {
            tipo: usarFallbackTipo ? 'ME_DEBEN' : datos.tipo,
            descripcion: descFinal,
            monto: datos.monto,
            moneda: datos.moneda
        };
        if (!usarFallbackFormula) {
            p.formula = formulaLimpia || null;
        }
        if (datos.orden !== undefined) p.orden = datos.orden;
        if (accion === 'update') p.updated_at = new Date().toISOString();
        return p;
    };

    const ejecutar = function (payload) {
        return (accion === 'insert')
            ? db.from('personal_cuentas').insert([payload])
            : db.from('personal_cuentas').update(payload).eq('id', id);
    };

    let fbTipo = (datos.tipo === 'MI_DINERO' && !pSoportaTipoMiDinero);
    let fbFormula = !pSoportaFormulaCol;

    let res = await ejecutar(construirPayload(fbTipo, fbFormula));

    if (res.error && !fbFormula && pEsErrorColumnaFaltante(res.error)) {
        pSoportaFormulaCol = false;
        fbFormula = true;
        res = await ejecutar(construirPayload(fbTipo, fbFormula));
    }

    if (res.error && datos.tipo === 'MI_DINERO' && pEsErrorCheckTipo(res.error)) {
        pSoportaTipoMiDinero = false;
        fbTipo = true;
        res = await ejecutar(construirPayload(fbTipo, fbFormula));
    }

    return res;
}

async function cargarCuentasPersonal() {
    try {
        const res = await db.from('personal_cuentas').select('*').order('orden', { ascending: true }).order('id', { ascending: true });
        if (res.error) throw res.error;
        pCuentas = (res.data || []).map(pNormalizarCuenta);
        renderCuentasPersonal();
    } catch (e) {
        console.warn('Error cargando personal_cuentas:', e.message);
        pCuentas = [];
        renderCuentasPersonal();
    }
}

function renderCuentasPersonal() {
    const contDN = document.getElementById('p-lista-dinero');
    const contMD = document.getElementById('p-lista-medeben');
    const contDB = document.getElementById('p-lista-debo');
    if (!contMD || !contDB) return;
    if (contDN) contDN.innerHTML = '';
    contMD.innerHTML = '';
    contDB.innerHTML = '';

    const miDinero = pCuentas.filter(function (c) { return c.tipo === 'MI_DINERO'; });
    const meDeben = pCuentas.filter(function (c) { return c.tipo === 'ME_DEBEN'; });
    const debo = pCuentas.filter(function (c) { return c.tipo === 'DEBO'; });

    const pintarLista = function (lista, cont, colorMonto, vacioTxt) {
        if (!cont) return;
        if (lista.length === 0) {
            cont.innerHTML = '<p style="color:#71717a; font-size:0.86rem; text-align:center; padding:10px;">' + vacioTxt + '</p>';
            return;
        }
        lista.forEach(function (item) {
            const mon = item.moneda === 'USDT' ? 'USDT' : 'BCV';
            const orig = pNum(item.monto);
            const enBcv = pConvertirABcv(orig, mon);
            const subUsdt = mon === 'USDT'
                ? '<small style="display:block; color:#047857; font-size:0.75rem; font-weight:600;">Original: $' + orig.toFixed(2) + ' USDT</small>'
                : '';

            const row = document.createElement('div');
            row.className = 'side-ledger-row';
            row.innerHTML =
                '<div style="flex:1; min-width:110px;">' +
                    '<strong style="color:#18181b;">' + pEsc(item.descripcion) + '</strong> ' + pBadgeMoneda(mon) +
                    subUsdt +
                '</div>' +
                '<div style="display:flex; align-items:center; gap:6px; white-space:nowrap;">' +
                    '<b style="color:' + colorMonto + ';">$' + enBcv.toFixed(2) + '</b>' +
                    '<button class="btn-p-edit" style="background:rgba(24,24,27,0.08); color:#18181b; border:1px solid rgba(24,24,27,0.12); padding:5px 8px; font-size:0.78rem; border-radius:9px;">Edit</button>' +
                    '<button class="btn-p-del" style="background:rgba(220,38,38,0.12); color:#b91c1c; border:1px solid rgba(220,38,38,0.22); padding:5px 8px; font-size:0.78rem; border-radius:9px;">X</button>' +
                '</div>';

            row.querySelector('.btn-p-edit').onclick = function () {
                abrirModalEditarCuentaPersonal(item);
            };
            row.querySelector('.btn-p-del').onclick = function () {
                eliminarCuentaPersonal(item.id, item.descripcion);
            };
            cont.appendChild(row);
        });
    };

    pintarLista(miDinero, contDN, '#0369a1', 'Agrega aquí tu dinero en mano o cuentas (USDT, Efectivo, Bs).');
    pintarLista(meDeben, contMD, '#047857', 'Sin cuentas por cobrar.');
    pintarLista(debo, contDB, '#b91c1c', 'Sin cuentas por pagar.');
}

function recalcularBalancePersonal() {
    let totDN = 0;
    let totMD = 0;
    let totDB = 0;

    pCuentas.forEach(function (c) {
        const bcv = pConvertirABcv(c.monto, c.moneda === 'USDT' ? 'USDT' : 'BCV');
        if (c.tipo === 'MI_DINERO') totDN = pRound2(totDN + bcv);
        else if (c.tipo === 'ME_DEBEN') totMD = pRound2(totMD + bcv);
        else if (c.tipo === 'DEBO') totDB = pRound2(totDB + bcv);
    });

    const neto = pRound2(totDN + totMD - totDB);
    const netoUsdt = pConvertirBcvAUsdt(neto);

    const setTxt = function (id, val) {
        const el = document.getElementById(id);
        if (el) el.innerText = val;
    };

    setTxt('p-tot-dinero', totDN.toFixed(2));
    setTxt('p-tot-medeben', totMD.toFixed(2));
    setTxt('p-tot-debo', totDB.toFixed(2));
    setTxt('p-tot-neto', neto.toFixed(2));
    setTxt('p-box-dinero', totDN.toFixed(2));
    setTxt('p-box-medeben', totMD.toFixed(2));
    setTxt('p-box-debo', totDB.toFixed(2));

    const wrapNeto = document.getElementById('p-tot-neto-wrap');
    if (wrapNeto) wrapNeto.style.color = neto >= 0 ? '#042f2e' : '#b91c1c';

    const elNetoUsdt = document.getElementById('p-tot-neto-usdt');
    if (elNetoUsdt) elNetoUsdt.innerText = '≈ $' + netoUsdt.toFixed(2) + ' USDT';

    const res = { totalDinero: totDN, totalMeDeben: totMD, totalDebo: totDB, balanceNeto: neto };
    renderGraficosPersonal(res);
    return res;
}

/* =========================================================
   2B. GRÁFICOS EN VIVO (SVG GLASSY DASHBOARD V2)
   ========================================================= */
function pSmoothSvgPath(pts) {
    if (!pts || pts.length === 0) return '';
    if (pts.length === 1) return 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
    let d = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cx = ((p0.x + p1.x) / 2).toFixed(1);
        d += ' C ' + cx + ' ' + p0.y.toFixed(1) + ', ' + cx + ' ' + p1.y.toFixed(1) + ', ' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1);
    }
    return d;
}

function renderGraficosPersonal(balOpt) {
    let bal = balOpt;
    if (!bal) {
        let totDN = 0, totMD = 0, totDB = 0;
        pCuentas.forEach(function (c) {
            const bcv = pConvertirABcv(c.monto, c.moneda === 'USDT' ? 'USDT' : 'BCV');
            if (c.tipo === 'MI_DINERO') totDN = pRound2(totDN + bcv);
            else if (c.tipo === 'ME_DEBEN') totMD = pRound2(totMD + bcv);
            else if (c.tipo === 'DEBO') totDB = pRound2(totDB + bcv);
        });
        bal = { totalDinero: totDN, totalMeDeben: totMD, totalDebo: totDB, balanceNeto: pRound2(totDN + totMD - totDB) };
    }

    renderGraficoEvolucionPersonal(bal);
    renderGraficoDonutPersonal(bal);
}

function renderGraficoEvolucionPersonal(bal) {
    const cont = document.getElementById('p-chart-evolucion');
    if (!cont) return;

    // 1) Si hay 2 o más capturas históricas, mostrar evolución del Balance Neto
    if (pCapturas.length >= 2) {
        const serie = pCapturas.slice(0, 10).reverse().map(function (c) {
            const d = new Date(c.fecha);
            const lbl = d.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' });
            return { label: lbl, val: pNum(c.balance_neto) };
        });

        const W = 420, H = 175, padL = 44, padR = 16, padT = 18, padB = 30;
        const innerW = W - padL - padR;
        const innerH = H - padT - padB;
        const vals = serie.map(function (s) { return s.val; });
        let minV = Math.min.apply(null, vals);
        let maxV = Math.max.apply(null, vals);
        if (maxV === minV) { maxV += 10; minV = Math.max(0, minV - 10); }
        const span = maxV - minV;

        const pts = serie.map(function (s, i) {
            const x = padL + (serie.length === 1 ? innerW / 2 : (i / (serie.length - 1)) * innerW);
            const y = padT + innerH - ((s.val - minV) / span) * innerH;
            return { x: x, y: y, label: s.label, val: s.val };
        });

        const linePath = pSmoothSvgPath(pts);
        const areaPath = linePath + ' L ' + pts[pts.length - 1].x.toFixed(1) + ' ' + (padT + innerH) + ' L ' + pts[0].x.toFixed(1) + ' ' + (padT + innerH) + ' Z';

        const gridLines = [0, 0.5, 1].map(function (f) {
            const y = padT + innerH * (1 - f);
            const v = minV + span * f;
            return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="rgba(24,24,27,0.08)" stroke-dasharray="3 3" />' +
                   '<text x="' + (padL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="#71717a" font-size="9.5" font-weight="600">$' + v.toFixed(0) + '</text>';
        }).join('');

        const dots = pts.map(function (p) {
            return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3.6" fill="#059669" stroke="#ffffff" stroke-width="1.8">' +
                   '<title>' + p.label + ': $' + p.val.toFixed(2) + ' BCV</title></circle>';
        }).join('');

        const xLabels = pts.map(function (p, i) {
            if (pts.length > 6 && i % 2 === 1 && i !== pts.length - 1) return '';
            return '<text x="' + p.x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" fill="#71717a" font-size="9.5" font-weight="600">' + p.label + '</text>';
        }).join('');

        cont.innerHTML =
            '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%; height:175px; display:block; overflow:visible;">' +
                '<defs>' +
                    '<linearGradient id="pGradEvo" x1="0" y1="0" x2="0" y2="1">' +
                        '<stop offset="0%" stop-color="#059669" stop-opacity="0.32" />' +
                        '<stop offset="100%" stop-color="#059669" stop-opacity="0.02" />' +
                    '</linearGradient>' +
                '</defs>' +
                gridLines +
                '<path d="' + areaPath + '" fill="url(#pGradEvo)" />' +
                '<path d="' + linePath + '" fill="none" stroke="#059669" stroke-width="2.6" stroke-linecap="round" />' +
                dots +
                xLabels +
            '</svg>' +
            '<div style="display:flex; justify-content:space-between; align-items:center; font-size:0.74rem; color:#71717a; margin-top:2px;">' +
                '<span>Últimas ' + serie.length + ' capturas (Balance Neto BCV)</span>' +
                '<span style="color:#047857; font-weight:700;">Actual: $' + bal.balanceNeto.toFixed(2) + '</span>' +
            '</div>';
        return;
    }

    // 2) Si hay ventas o gastos diarios, mostrar últimos 7 días (Ventas vs Gastos BCV)
    if (pVentas.length > 0 || pGastos.length > 0) {
        const hoy = new Date();
        const dias = [];
        for (let offset = 6; offset >= 0; offset--) {
            const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - offset);
            const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
            dias.push({
                iso: iso,
                label: d.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' }),
                ventas: 0,
                gastos: 0
            });
        }
        const mapDias = {};
        dias.forEach(function (d) { mapDias[d.iso] = d; });

        pVentas.forEach(function (v) {
            const dt = new Date(v.fecha);
            const iso = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
            if (mapDias[iso]) {
                mapDias[iso].ventas = pRound2(mapDias[iso].ventas + pConvertirABcv(v.venta, v.moneda === 'USDT' ? 'USDT' : 'BCV'));
            }
        });
        pGastos.forEach(function (g) {
            const dt = new Date(g.fecha);
            const iso = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
            if (mapDias[iso]) {
                mapDias[iso].gastos = pRound2(mapDias[iso].gastos + pConvertirABcv(g.monto, g.moneda === 'USDT' ? 'USDT' : 'BCV'));
            }
        });

        const W = 420, H = 165, padL = 42, padR = 14, padT = 16, padB = 28;
        const innerW = W - padL - padR;
        const innerH = H - padT - padB;
        let maxV = 10;
        dias.forEach(function (d) { maxV = Math.max(maxV, d.ventas, d.gastos); });

        const ptsV = dias.map(function (d, i) {
            return { x: padL + (i / 6) * innerW, y: padT + innerH - (d.ventas / maxV) * innerH, val: d.ventas, label: d.label };
        });
        const ptsG = dias.map(function (d, i) {
            return { x: padL + (i / 6) * innerW, y: padT + innerH - (d.gastos / maxV) * innerH, val: d.gastos, label: d.label };
        });

        const pathV = pSmoothSvgPath(ptsV);
        const areaV = pathV + ' L ' + ptsV[6].x.toFixed(1) + ' ' + (padT + innerH) + ' L ' + ptsV[0].x.toFixed(1) + ' ' + (padT + innerH) + ' Z';
        const pathG = pSmoothSvgPath(ptsG);

        const gridLines = [0, 0.5, 1].map(function (f) {
            const y = padT + innerH * (1 - f);
            const v = maxV * f;
            return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="rgba(24,24,27,0.08)" stroke-dasharray="3 3" />' +
                   '<text x="' + (padL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="#71717a" font-size="9.5" font-weight="600">$' + v.toFixed(0) + '</text>';
        }).join('');

        const xLabels = dias.map(function (d, i) {
            const x = padL + (i / 6) * innerW;
            return '<text x="' + x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" fill="#71717a" font-size="9.5" font-weight="600">' + d.label + '</text>';
        }).join('');

        cont.innerHTML =
            '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%; height:165px; display:block; overflow:visible;">' +
                '<defs>' +
                    '<linearGradient id="pGradVta" x1="0" y1="0" x2="0" y2="1">' +
                        '<stop offset="0%" stop-color="#0284c7" stop-opacity="0.28" />' +
                        '<stop offset="100%" stop-color="#0284c7" stop-opacity="0.02" />' +
                    '</linearGradient>' +
                '</defs>' +
                gridLines +
                '<path d="' + areaV + '" fill="url(#pGradVta)" />' +
                '<path d="' + pathV + '" fill="none" stroke="#0284c7" stroke-width="2.4" stroke-linecap="round" />' +
                '<path d="' + pathG + '" fill="none" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3" stroke-linecap="round" />' +
                xLabels +
            '</svg>' +
            '<div style="display:flex; justify-content:space-between; align-items:center; font-size:0.74rem; color:#71717a; margin-top:4px;">' +
                '<span>Últimos 7 días (BCV)</span>' +
                '<span style="display:flex; gap:10px; font-weight:700;">' +
                    '<span style="color:#0369a1;">● Ventas</span>' +
                    '<span style="color:#b91c1c;">● Gastos</span>' +
                '</span>' +
            '</div>';
        return;
    }

    // 3) Resumen visual inmediato de barras suaves cuando aún no hay capturas ni ventas
    const barras = [
        { lbl: 'Mi Dinero', val: bal.totalDinero, color: '#0284c7' },
        { lbl: 'Me Deben', val: bal.totalMeDeben, color: '#0d9488' },
        { lbl: 'Debo', val: bal.totalDebo, color: '#e11d48' },
        { lbl: 'Neto', val: Math.max(0, bal.balanceNeto), color: '#042f2e' }
    ];
    const maxB = Math.max(10, bal.totalDinero, bal.totalMeDeben, bal.totalDebo, Math.abs(bal.balanceNeto));
    const W = 420, H = 160, padB = 26, padT = 22, innerH = H - padB - padT;
    const colW = W / barras.length;

    const barsSvg = barras.map(function (b, idx) {
        const bh = Math.max(6, (b.val / maxB) * innerH);
        const bw = 42;
        const x = idx * colW + (colW - bw) / 2;
        const y = padT + innerH - bh;
        return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw + '" height="' + bh.toFixed(1) + '" rx="10" fill="' + b.color + '" fill-opacity="0.82" />' +
               '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" text-anchor="middle" fill="#18181b" font-size="10" font-weight="700">$' + b.val.toFixed(0) + '</text>' +
               '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" fill="#71717a" font-size="10" font-weight="600">' + b.lbl + '</text>';
    }).join('');

    cont.innerHTML =
        '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%; height:160px; display:block;">' +
            '<line x1="16" y1="' + (padT + innerH) + '" x2="' + (W - 16) + '" y2="' + (padT + innerH) + '" stroke="rgba(24,24,27,0.1)" />' +
            barsSvg +
        '</svg>' +
        '<div style="font-size:0.74rem; color:#71717a; text-align:center; margin-top:2px;">Guarda 2 capturas o registra ventas diarias para ver tu línea histórica.</div>';
}

function renderGraficoDonutPersonal(bal) {
    const cont = document.getElementById('p-chart-donut');
    if (!cont) return;

    const items = [
        { label: 'Mi Dinero', val: Math.max(0, bal.totalDinero), color: '#0284c7' },
        { label: 'Me Deben', val: Math.max(0, bal.totalMeDeben), color: '#0d9488' },
        { label: 'Debo', val: Math.max(0, bal.totalDebo), color: '#e11d48' }
    ];
    const suma = items.reduce(function (s, it) { return s + it.val; }, 0);
    const r = 52;
    const circ = 2 * Math.PI * r;

    let segsSvg = '';
    if (suma > 0) {
        let offset = 0;
        items.forEach(function (it) {
            if (it.val <= 0) return;
            const frac = it.val / suma;
            const len = frac * circ;
            segsSvg +=
                '<circle cx="75" cy="75" r="' + r + '" fill="none" stroke="' + it.color + '" stroke-width="18" ' +
                'stroke-dasharray="' + len.toFixed(2) + ' ' + (circ - len).toFixed(2) + '" ' +
                'stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 75 75)" />';
            offset += len;
        });
    } else {
        segsSvg = '<circle cx="75" cy="75" r="' + r + '" fill="none" stroke="rgba(24,24,27,0.10)" stroke-width="18" />';
    }

    const legendHtml = items.map(function (it) {
        const pct = suma > 0 ? Math.round((it.val / suma) * 100) : 0;
        return '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:0.82rem; padding:4px 0; border-bottom:1px solid rgba(24,24,27,0.06);">' +
            '<span style="display:flex; align-items:center; gap:6px; color:#27272a; font-weight:600;">' +
                '<span style="width:9px; height:9px; border-radius:50%; background:' + it.color + '; display:inline-block;"></span>' +
                it.label +
            '</span>' +
            '<span style="font-weight:700; color:#18181b;">$' + it.val.toFixed(0) + ' <small style="color:#71717a; font-weight:600;">(' + pct + '%)</small></span>' +
        '</div>';
    }).join('');

    const netoColor = bal.balanceNeto >= 0 ? '#18181b' : '#b91c1c';
    cont.innerHTML =
        '<div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap; justify-content:center;">' +
            '<svg viewBox="0 0 150 150" style="width:144px; height:144px; flex-shrink:0;">' +
                '<circle cx="75" cy="75" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="18" />' +
                segsSvg +
                '<text x="75" y="70" text-anchor="middle" fill="#71717a" font-size="9.5" font-weight="700">NETO BCV</text>' +
                '<text x="75" y="88" text-anchor="middle" fill="' + netoColor + '" font-size="14" font-weight="800">$' + bal.balanceNeto.toFixed(0) + '</text>' +
            '</svg>' +
            '<div style="flex:1; min-width:130px;">' + legendHtml + '</div>' +
        '</div>';
}

window.agregarCuentaPersonal = async function (tipo) {
    const pref = (tipo === 'MI_DINERO') ? 'p-dn' : ((tipo === 'ME_DEBEN') ? 'p-md' : 'p-db');
    const desc = document.getElementById(pref + '-desc').value.trim();
    const montoRaw = document.getElementById(pref + '-monto').value.trim();
    const ev = pEvaluarFormula(montoRaw);
    const moneda = document.getElementById(pref + '-moneda').value;

    if (!desc || !ev.ok || ev.valor < 0) {
        return alert('Escribe la descripción y un monto o fórmula válida (ej: 150 o =(3992-6+13)).');
    }

    const maxOrden = pCuentas
        .filter(function (c) { return c.tipo === tipo; })
        .reduce(function (m, c) { return Math.max(m, parseInt(c.orden, 10) || 0); }, 0);

    try {
        const res = await pGuardarCuentaEnDb('insert', null, {
            tipo: tipo,
            descripcion: desc,
            monto: ev.valor,
            formula: ev.esFormula ? ev.formula : '',
            moneda: moneda,
            orden: maxOrden + 1
        });
        if (res.error) throw res.error;

        document.getElementById(pref + '-desc').value = '';
        document.getElementById(pref + '-monto').value = '';
        await cargarCuentasPersonal();
        recalcularBalancePersonal();
    } catch (e) {
        alert('Error agregando registro personal: ' + e.message);
    }
};

window.actualizarPreviewFormulaCuenta = function () {
    const inp = document.getElementById('p-edit-monto');
    const prev = document.getElementById('p-edit-formula-preview');
    if (!inp || !prev) return;
    const ev = pEvaluarFormula(inp.value);
    if (!ev.ok) {
        prev.style.color = '#f87171';
        prev.innerText = '⚠️ Fórmula inválida';
    } else if (ev.valor < 0) {
        prev.style.color = '#f87171';
        prev.innerText = '$' + ev.valor.toFixed(2) + ' (Negativo)';
    } else {
        prev.style.color = '#4ade80';
        prev.innerText = '$' + ev.valor.toFixed(2);
    }
};

window.aplicarMovimientoFormulaCuenta = function (signo) {
    const inpMov = document.getElementById('p-edit-mov');
    const inpMonto = document.getElementById('p-edit-monto');
    if (!inpMov || !inpMonto) return;
    const val = pNum(inpMov.value);
    if (val <= 0) return alert('Escribe un monto mayor a 0 para ' + (signo === '+' ? 'sumar.' : 'restar.'));

    const numTxt = Number.isInteger(val) ? String(val) : String(pRound2(val));
    let actual = inpMonto.value.trim();
    if (!actual) actual = '0';
    if (/^\d+\.00$/.test(actual)) actual = actual.slice(0, -3);

    if (actual.endsWith(')')) {
        actual = actual.slice(0, -1) + signo + numTxt + ')';
    } else if (actual.startsWith('=')) {
        actual = actual + signo + numTxt;
    } else {
        actual = '=(' + actual + signo + numTxt + ')';
    }

    inpMonto.value = actual;
    inpMov.value = '';
    actualizarPreviewFormulaCuenta();
};

function abrirModalEditarCuentaPersonal(item) {
    pEditCuentaId = item.id;
    pEditCuentaTipo = item.tipo;
    pEditCuentaPedidoId = item.pedidoId || null;
    const titulos = {
        MI_DINERO: '💵 Editar Mi Dinero Disponible',
        ME_DEBEN: '📥 Editar (Me Deben)',
        DEBO: '📤 Editar (Debo)'
    };
    document.getElementById('p-edit-titulo').innerText = titulos[item.tipo] || 'Editar Registro Personal';
    const selTipo = document.getElementById('p-edit-tipo');
    if (selTipo) selTipo.value = item.tipo;
    document.getElementById('p-edit-desc').value = item.descripcion || '';
    document.getElementById('p-edit-monto').value = item.formula ? item.formula : pNum(item.monto).toFixed(2);
    document.getElementById('p-edit-moneda').value = item.moneda === 'USDT' ? 'USDT' : 'BCV';
    const inpMov = document.getElementById('p-edit-mov');
    if (inpMov) inpMov.value = '';
    actualizarPreviewFormulaCuenta();
    abrirModal('modal-p-edit-cuenta');
}

window.guardarEdicionCuentaPersonal = async function () {
    const tipoNuevo = document.getElementById('p-edit-tipo') ? document.getElementById('p-edit-tipo').value : pEditCuentaTipo;
    const desc = document.getElementById('p-edit-desc').value.trim();
    const rawMonto = document.getElementById('p-edit-monto').value.trim();
    const ev = pEvaluarFormula(rawMonto);
    const moneda = document.getElementById('p-edit-moneda').value;
    if (!desc) return alert('La descripción no puede quedar vacía.');
    if (!ev.ok || ev.valor < 0) return alert('Revisa el monto o la fórmula (ej: =(3992-6+13-1)). El resultado no puede ser negativo.');

    pSetBtnLoading('btn-p-guardar-edit', true, 'Guardando...');
    try {
        const res = await pGuardarCuentaEnDb('update', pEditCuentaId, {
            tipo: tipoNuevo,
            descripcion: desc,
            monto: ev.valor,
            formula: ev.esFormula ? ev.formula : '',
            moneda: moneda,
            pedidoId: pEditCuentaPedidoId
        });
        if (res.error) throw res.error;

        cerrarModal('modal-p-edit-cuenta');
        await cargarCuentasPersonal();
        recalcularBalancePersonal();
    } catch (e) {
        alert('Error guardando cambios: ' + e.message);
    } finally {
        pSetBtnLoading('btn-p-guardar-edit', false);
    }
};

async function eliminarCuentaPersonal(id, desc) {
    if (!confirm('¿Eliminar "' + desc + '" de tu balance personal?')) return;
    try {
        const res = await db.from('personal_cuentas').delete().eq('id', id);
        if (res.error) throw res.error;
        await cargarCuentasPersonal();
        recalcularBalancePersonal();
    } catch (e) {
        alert('Error eliminando registro: ' + e.message);
    }
}

window.copiarBalancePersonalWhatsApp = async function () {
    const bal = recalcularBalancePersonal();
    const fecha = new Date().toLocaleDateString('es-VE');
    const lineas = [
        '*💼 BALANCE PERSONAL (' + fecha + ')*',
        'Tasas: USDT ' + pTasaUsdt + ' | BCV ' + pTasaBcv,
        '',
        '💵 *MI DINERO DISPONIBLE:* $' + bal.totalDinero.toFixed(2) + ' BCV'
    ];
    pCuentas.filter(function (c) { return c.tipo === 'MI_DINERO'; }).forEach(function (c) {
        const bcv = pConvertirABcv(c.monto, c.moneda);
        const extra = c.moneda === 'USDT' ? (' ($' + pNum(c.monto).toFixed(2) + ' USDT)') : '';
        lineas.push('  • ' + c.descripcion + ': $' + bcv.toFixed(2) + ' BCV' + extra);
    });
    lineas.push('');
    lineas.push('📥 *ME DEBEN (Por Cobrar):* $' + bal.totalMeDeben.toFixed(2) + ' BCV');
    pCuentas.filter(function (c) { return c.tipo === 'ME_DEBEN'; }).forEach(function (c) {
        const bcv = pConvertirABcv(c.monto, c.moneda);
        const extra = c.moneda === 'USDT' ? (' ($' + pNum(c.monto).toFixed(2) + ' USDT)') : '';
        lineas.push('  • ' + c.descripcion + ': $' + bcv.toFixed(2) + ' BCV' + extra);
    });
    lineas.push('');
    lineas.push('📤 *DEBO:* -$' + bal.totalDebo.toFixed(2) + ' BCV');
    pCuentas.filter(function (c) { return c.tipo === 'DEBO'; }).forEach(function (c) {
        const bcv = pConvertirABcv(c.monto, c.moneda);
        const extra = c.moneda === 'USDT' ? (' ($' + pNum(c.monto).toFixed(2) + ' USDT)') : '';
        lineas.push('  • ' + c.descripcion + ': $' + bcv.toFixed(2) + ' BCV' + extra);
    });
    lineas.push('');
    lineas.push('💰 *BALANCE NETO: $' + bal.balanceNeto.toFixed(2) + ' BCV* (≈ $' + pConvertirBcvAUsdt(bal.balanceNeto).toFixed(2) + ' USDT)');

    const texto = lineas.join('\n');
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
        alert('Balance personal copiado. ¡Listo para pegar en WhatsApp!');
    } catch (e) {
        alert('No se pudo copiar automáticamente.');
    }
};

/* =========================================================
   3. VENTAS Y GASTOS DIARIOS PERSONALES
   ========================================================= */
async function cargarVentasPersonal() {
    try {
        const res = await db.from('personal_ventas').select('*').order('fecha', { ascending: false });
        if (res.error) throw res.error;
        pVentas = res.data || [];
    } catch (e) {
        console.warn('Error cargando personal_ventas:', e.message);
        pVentas = [];
    }
}

async function cargarGastosPersonal() {
    try {
        const res = await db.from('personal_gastos').select('*').order('fecha', { ascending: false });
        if (res.error) throw res.error;
        pGastos = res.data || [];
    } catch (e) {
        console.warn('Error cargando personal_gastos:', e.message);
        pGastos = [];
    }
}

window.actualizarPreviewGananciaPersonal = function () {
    const costo = pNum(document.getElementById('p-v-costo') ? document.getElementById('p-v-costo').value : 0);
    const venta = pNum(document.getElementById('p-v-venta') ? document.getElementById('p-v-venta').value : 0);
    const mon = document.getElementById('p-v-moneda') ? document.getElementById('p-v-moneda').value : 'BCV';
    const gan = pRound2(venta - costo);
    const ganBcv = pConvertirABcv(gan, mon);
    const el = document.getElementById('p-v-gan-preview');
    if (!el) return;

    el.style.color = gan >= 0 ? '#047857' : '#b91c1c';
    if (mon === 'USDT') {
        el.innerText = '$' + gan.toFixed(2) + ' USDT (≈ $' + ganBcv.toFixed(2) + ' BCV)';
    } else {
        el.innerText = '$' + gan.toFixed(2) + ' BCV';
    }
};

window.registrarVentaPersonal = async function () {
    const negocio = pNormalizarNegocio(document.getElementById('p-v-negocio') ? document.getElementById('p-v-negocio').value : 'KP3D', '');
    const desc = document.getElementById('p-v-desc').value.trim();
    const costo = pNum(document.getElementById('p-v-costo').value);
    const venta = pNum(document.getElementById('p-v-venta').value);
    const mon = document.getElementById('p-v-moneda').value;
    const fechaInput = document.getElementById('p-v-fecha').value;

    if (!desc || venta <= 0) return alert('Ingresa una descripción y un monto de venta mayor a 0.');

    const ganancia = pRound2(venta - costo);
    const payload = {
        descripcion: desc,
        costo: costo,
        venta: venta,
        ganancia: ganancia,
        moneda: mon,
        cerrado: false
    };
    if (pSoportaNegocioCols) {
        payload.negocio = negocio;
    } else {
        payload.descripcion = '[' + negocio + '] ' + desc;
    }
    if (fechaInput && fechaInput !== pHoyISO()) {
        payload.fecha = fechaInput + 'T12:00:00';
    }

    pSetBtnLoading('btn-guardar-venta-personal', true, 'Guardando...');
    try {
        let res = await db.from('personal_ventas').insert([payload]);
        if (res.error && pSoportaNegocioCols && pEsErrorColumnaFaltante(res.error)) {
            pSoportaNegocioCols = false;
            delete payload.negocio;
            payload.descripcion = '[' + negocio + '] ' + desc;
            res = await db.from('personal_ventas').insert([payload]);
        }
        if (res.error) throw res.error;

        document.getElementById('p-v-desc').value = '';
        document.getElementById('p-v-costo').value = '0';
        document.getElementById('p-v-venta').value = '';
        document.getElementById('p-v-fecha').value = pHoyISO();
        actualizarPreviewGananciaPersonal();

        await cargarVentasPersonal();
        renderDiarioPersonal();
        renderDiezmosPersonal();
        renderGraficosPersonal();
    } catch (e) {
        alert('Error guardando venta personal: ' + e.message);
    } finally {
        pSetBtnLoading('btn-guardar-venta-personal', false);
    }
};

window.registrarGastoPersonal = async function () {
    const negocio = pNormalizarNegocio(document.getElementById('p-g-negocio') ? document.getElementById('p-g-negocio').value : 'KP3D', '');
    const concepto = document.getElementById('p-g-concepto').value.trim();
    const monto = pNum(document.getElementById('p-g-monto').value);
    const mon = document.getElementById('p-g-moneda').value;
    const fechaInput = document.getElementById('p-g-fecha').value;

    if (!concepto || monto <= 0) return alert('Ingresa un concepto y un monto válido mayor a 0.');

    const payload = {
        concepto: concepto,
        monto: monto,
        moneda: mon,
        cerrado: false
    };
    if (pSoportaNegocioCols) {
        payload.negocio = negocio;
    } else {
        payload.concepto = '[' + negocio + '] ' + concepto;
    }
    if (fechaInput && fechaInput !== pHoyISO()) {
        payload.fecha = fechaInput + 'T12:00:00';
    }

    pSetBtnLoading('btn-guardar-gasto-personal', true, 'Guardando...');
    try {
        let res = await db.from('personal_gastos').insert([payload]);
        if (res.error && pSoportaNegocioCols && pEsErrorColumnaFaltante(res.error)) {
            pSoportaNegocioCols = false;
            delete payload.negocio;
            payload.concepto = '[' + negocio + '] ' + concepto;
            res = await db.from('personal_gastos').insert([payload]);
        }
        if (res.error) throw res.error;

        document.getElementById('p-g-concepto').value = '';
        document.getElementById('p-g-monto').value = '';
        document.getElementById('p-g-fecha').value = pHoyISO();

        await cargarGastosPersonal();
        renderDiarioPersonal();
        renderDiezmosPersonal();
        renderGraficosPersonal();
    } catch (e) {
        alert('Error guardando gasto personal: ' + e.message);
    } finally {
        pSetBtnLoading('btn-guardar-gasto-personal', false);
    }
};

window.cambiarNegocioDiarioPersonal = function (neg) {
    pNegocioDiario = neg;
    ['TODOS', 'KP3D', 'BOLSAS', 'OTRO'].forEach(function (n) {
        const btn = document.getElementById('btn-pneg-' + n);
        if (btn) {
            btn.style.background = (n === neg) ? '#042f2e' : 'rgba(255, 255, 255, 0.68)';
            btn.style.color = (n === neg) ? '#f0fdfa' : '#042f2e';
        }
    });
    renderDiarioPersonal();
};

window.cambiarPeriodoPersonal = function (periodo) {
    pPeriodoDiario = periodo;
    ['hoy', 'semana', 'mes', 'anio', 'todo'].forEach(function (p) {
        const btn = document.getElementById('btn-pper-' + p);
        if (btn) {
            btn.style.background = (p === periodo) ? '#042f2e' : 'rgba(255, 255, 255, 0.68)';
            btn.style.color = (p === periodo) ? '#f0fdfa' : '#042f2e';
        }
    });
    const elMes = document.getElementById('p-mes-selector');
    if (elMes) {
        if (periodo === 'mes') {
            if (!elMes.value) {
                const hoy = new Date();
                elMes.value = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0');
            }
            elMes.style.display = 'inline-block';
        } else {
            elMes.style.display = 'none';
        }
    }
    renderDiarioPersonal();
};

function obtenerRangoPeriodoPersonal() {
    const ahora = new Date();
    const fmtDia = function (d) {
        return d.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' });
    };

    if (pPeriodoDiario === 'hoy') {
        const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 0, 0, 0, 0);
        const fin = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 23, 59, 59, 999);
        return { inicio: inicio, fin: fin, titulo: 'RESUMEN DE HOY (' + fmtDia(inicio) + ' · BCV)' };
    }

    if (pPeriodoDiario === 'semana') {
        // Semana calendario: Lunes 00:00 a Domingo 23:59:59
        const diaSem = ahora.getDay(); // 0=Dom, 1=Lun, ..., 6=Sab
        const diffLunes = (diaSem === 0) ? 6 : (diaSem - 1);
        const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - diffLunes, 0, 0, 0, 0);
        const fin = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 6, 23, 59, 59, 999);
        return { inicio: inicio, fin: fin, titulo: 'RESUMEN DE LA SEMANA (Lun ' + fmtDia(inicio) + ' – Dom ' + fmtDia(fin) + ' · BCV)' };
    }

    if (pPeriodoDiario === 'mes') {
        const elMes = document.getElementById('p-mes-selector');
        let anio = ahora.getFullYear();
        let mesIdx = ahora.getMonth();
        if (elMes && /^\d{4}-\d{2}$/.test(elMes.value)) {
            const partes = elMes.value.split('-');
            anio = parseInt(partes[0], 10);
            mesIdx = parseInt(partes[1], 10) - 1;
        }
        const inicio = new Date(anio, mesIdx, 1, 0, 0, 0, 0);
        const fin = new Date(anio, mesIdx + 1, 0, 23, 59, 59, 999);
        const nomMes = inicio.toLocaleDateString('es-VE', { month: 'long', year: 'numeric' });
        const nomMesCap = nomMes.charAt(0).toUpperCase() + nomMes.slice(1);
        return { inicio: inicio, fin: fin, titulo: 'RESUMEN DE ' + nomMesCap.toUpperCase() + ' (1 al ' + fin.getDate() + ' · BCV)' };
    }

    if (pPeriodoDiario === 'anio') {
        const anio = ahora.getFullYear();
        const inicio = new Date(anio, 0, 1, 0, 0, 0, 0);
        const fin = new Date(anio, 11, 31, 23, 59, 59, 999);
        return { inicio: inicio, fin: fin, titulo: 'RESUMEN DEL AÑO ' + anio + ' (BCV)' };
    }

    return { inicio: new Date(0), fin: new Date(8640000000000000), titulo: 'RESUMEN HISTÓRICO TOTAL (BCV)' };
}

function renderDiarioPersonal() {
    const rango = obtenerRangoPeriodoPersonal();
    const elTit = document.getElementById('p-diario-titulo');
    const sufNeg = pNegocioDiario === 'TODOS' ? '' : (' · ' + pLabelNegocio(pNegocioDiario).toUpperCase());
    if (elTit) elTit.innerText = rango.titulo + sufNeg;

    const ventasFil = pVentas.filter(function (v) {
        const f = new Date(v.fecha);
        if (f < rango.inicio || f > rango.fin) return false;
        if (pNegocioDiario !== 'TODOS' && pNormalizarNegocio(v.negocio, v.descripcion) !== pNegocioDiario) return false;
        return true;
    });
    const gastosFil = pGastos.filter(function (g) {
        const f = new Date(g.fecha);
        if (f < rango.inicio || f > rango.fin) return false;
        if (pNegocioDiario !== 'TODOS' && pNormalizarNegocio(g.negocio, g.concepto) !== pNegocioDiario) return false;
        return true;
    });

    let totVendido = 0;
    let totGan = 0;
    ventasFil.forEach(function (v) {
        const mon = v.moneda === 'USDT' ? 'USDT' : 'BCV';
        totVendido = pRound2(totVendido + pConvertirABcv(v.venta, mon));
        totGan = pRound2(totGan + pConvertirABcv(v.ganancia, mon));
    });

    let totGastos = 0;
    gastosFil.forEach(function (g) {
        const mon = g.moneda === 'USDT' ? 'USDT' : 'BCV';
        totGastos = pRound2(totGastos + pConvertirABcv(g.monto, mon));
    });

    const neto = pRound2(totGan - totGastos);
    const setTxt = function (id, val) {
        const el = document.getElementById(id);
        if (el) el.innerText = val;
    };
    setTxt('p-res-vendido', totVendido.toFixed(2));
    setTxt('p-res-ganancia', totGan.toFixed(2));
    setTxt('p-res-gastos', totGastos.toFixed(2));
    setTxt('p-res-neto', neto.toFixed(2));

    const netoWrap = document.getElementById('p-res-neto-wrap');
    if (netoWrap) netoWrap.style.color = neto >= 0 ? '#18181b' : '#b91c1c';

    const contV = document.getElementById('p-lista-ventas');
    if (contV) {
        contV.innerHTML = '';
        if (ventasFil.length === 0) {
            contV.innerHTML = '<p style="color:#71717a; text-align:center; padding:12px;">Sin ventas en este período.</p>';
        } else {
            ventasFil.slice(0, 80).forEach(function (v) {
                const mon = v.moneda === 'USDT' ? 'USDT' : 'BCV';
                const neg = pNormalizarNegocio(v.negocio, v.descripcion);
                const descLimpia = pLimpiarTagNegocio(v.descripcion);
                const fechaStr = new Date(v.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' });
                const gan = pNum(v.ganancia);
                const div = document.createElement('div');
                div.className = 'historial-item';
                div.style.borderLeftColor = neg === 'BOLSAS' ? '#0284c7' : '#059669';
                div.innerHTML =
                    '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
                        '<div>' +
                            '<small style="color:#0369a1; font-weight:bold;">' + fechaStr + '</small> ' + pBadgeNegocio(neg) + ' ' + pBadgeMoneda(mon) +
                            (v.cerrado ? ' <span class="badge-moneda badge-pagada">CERRADO</span>' : '') + '<br>' +
                            '<strong style="color:#18181b;">' + pEsc(descLimpia) + '</strong>' +
                            '<small style="display:block; color:#52525b;">Venta: $' + pNum(v.venta).toFixed(2) + ' | Costo: $' + pNum(v.costo).toFixed(2) + '</small>' +
                        '</div>' +
                        '<div style="display:flex; align-items:center; gap:8px;">' +
                            '<div style="text-align:right;">' +
                                '<small style="color:#71717a; display:block; font-size:0.72rem;">Ganancia</small>' +
                                '<strong style="color:' + (gan >= 0 ? '#047857' : '#b91c1c') + ';">$' + gan.toFixed(2) + '</strong>' +
                            '</div>' +
                            '<button class="btn-del-pv" style="background:rgba(220,38,38,0.12); color:#b91c1c; padding:5px 8px; font-size:0.78rem; border:1px solid rgba(220,38,38,0.22); border-radius:9px;">X</button>' +
                        '</div>' +
                    '</div>';
                div.querySelector('.btn-del-pv').onclick = function () { eliminarVentaPersonal(v.id, descLimpia); };
                contV.appendChild(div);
            });
        }
    }

    const contG = document.getElementById('p-lista-gastos');
    if (contG) {
        contG.innerHTML = '';
        if (gastosFil.length === 0) {
            contG.innerHTML = '<p style="color:#71717a; text-align:center; padding:12px;">Sin gastos en este período.</p>';
        } else {
            gastosFil.slice(0, 80).forEach(function (g) {
                const mon = g.moneda === 'USDT' ? 'USDT' : 'BCV';
                const neg = pNormalizarNegocio(g.negocio, g.concepto);
                const concLimpio = pLimpiarTagNegocio(g.concepto);
                const fechaStr = new Date(g.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' });
                const div = document.createElement('div');
                div.className = 'historial-item';
                div.style.borderLeftColor = '#dc2626';
                div.innerHTML =
                    '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
                        '<div>' +
                            '<small style="color:#0369a1; font-weight:bold;">' + fechaStr + '</small> ' + pBadgeNegocio(neg) + ' ' + pBadgeMoneda(mon) +
                            (g.cerrado ? ' <span class="badge-moneda badge-pagada">CERRADO</span>' : '') + '<br>' +
                            '<strong style="color:#18181b;">' + pEsc(concLimpio) + '</strong>' +
                        '</div>' +
                        '<div style="display:flex; align-items:center; gap:8px;">' +
                            '<strong style="color:#b91c1c;">-$' + pNum(g.monto).toFixed(2) + '</strong>' +
                            '<button class="btn-del-pg" style="background:rgba(220,38,38,0.12); color:#b91c1c; padding:5px 8px; font-size:0.78rem; border:1px solid rgba(220,38,38,0.22); border-radius:9px;">X</button>' +
                        '</div>' +
                    '</div>';
                div.querySelector('.btn-del-pg').onclick = function () { eliminarGastoPersonal(g.id, concLimpio); };
                contG.appendChild(div);
            });
        }
    }
}

async function eliminarVentaPersonal(id, desc) {
    if (!confirm('¿Eliminar la venta "' + desc + '"?')) return;
    try {
        const res = await db.from('personal_ventas').delete().eq('id', id);
        if (res.error) throw res.error;
        await cargarVentasPersonal();
        renderDiarioPersonal();
        renderDiezmosPersonal();
        renderGraficosPersonal();
    } catch (e) {
        alert('Error eliminando venta: ' + e.message);
    }
}

async function eliminarGastoPersonal(id, concepto) {
    if (!confirm('¿Eliminar el gasto "' + concepto + '"?')) return;
    try {
        const res = await db.from('personal_gastos').delete().eq('id', id);
        if (res.error) throw res.error;
        await cargarGastosPersonal();
        renderDiarioPersonal();
        renderDiezmosPersonal();
        renderGraficosPersonal();
    } catch (e) {
        alert('Error eliminando gasto: ' + e.message);
    }
}

/* =========================================================
   4. DIEZMOS (10% SEMANAL SOBRE GANANCIAS)
   ========================================================= */
async function cargarDiezmosPersonal() {
    try {
        const [resC, resP] = await Promise.all([
            db.from('personal_diezmos_cierres').select('*').order('fecha', { ascending: false }).limit(30),
            db.from('personal_diezmos_pagos').select('*').order('fecha', { ascending: false }).limit(30)
        ]);
        pDiezmosCierres = resC.data || [];
        pDiezmosPagos = resP.data || [];
    } catch (e) {
        console.warn('Error cargando diezmos:', e.message);
        pDiezmosCierres = [];
        pDiezmosPagos = [];
    }
}

function calcularSemanaSinCerrarPersonal() {
    const porNegocio = {
        KP3D: { ventas: 0, ganBruta: 0, gastos: 0, ganNeta: 0, diezmo10: 0, hayMov: false },
        BOLSAS: { ventas: 0, ganBruta: 0, gastos: 0, ganNeta: 0, diezmo10: 0, hayMov: false },
        OTRO: { ventas: 0, ganBruta: 0, gastos: 0, ganNeta: 0, diezmo10: 0, hayMov: false }
    };

    pVentas.forEach(function (v) {
        if (!v.cerrado) {
            const mon = v.moneda === 'USDT' ? 'USDT' : 'BCV';
            const neg = pNormalizarNegocio(v.negocio, v.descripcion);
            const bucket = porNegocio[neg] || porNegocio.KP3D;
            bucket.ventas = pRound2(bucket.ventas + pConvertirABcv(v.venta, mon));
            bucket.ganBruta = pRound2(bucket.ganBruta + pConvertirABcv(v.ganancia, mon));
            bucket.hayMov = true;
        }
    });

    pGastos.forEach(function (g) {
        if (!g.cerrado) {
            const mon = g.moneda === 'USDT' ? 'USDT' : 'BCV';
            const neg = pNormalizarNegocio(g.negocio, g.concepto);
            const bucket = porNegocio[neg] || porNegocio.KP3D;
            bucket.gastos = pRound2(bucket.gastos + pConvertirABcv(g.monto, mon));
            bucket.hayMov = true;
        }
    });

    let ventas = 0;
    let ganBruta = 0;
    let gastos = 0;
    let diezmo10 = 0;

    ['KP3D', 'BOLSAS', 'OTRO'].forEach(function (k) {
        const b = porNegocio[k];
        b.ganNeta = pRound2(b.ganBruta - b.gastos);
        b.diezmo10 = b.ganNeta > 0 ? pRound2(b.ganNeta * 0.10) : 0;
        ventas = pRound2(ventas + b.ventas);
        ganBruta = pRound2(ganBruta + b.ganBruta);
        gastos = pRound2(gastos + b.gastos);
        diezmo10 = pRound2(diezmo10 + b.diezmo10);
    });

    const ganNeta = pRound2(ganBruta - gastos);
    return { ventas: ventas, ganBruta: ganBruta, gastos: gastos, ganNeta: ganNeta, diezmo10: diezmo10, porNegocio: porNegocio };
}

function renderDiezmosPersonal() {
    const setTxt = function (id, val) {
        const el = document.getElementById(id);
        if (el) el.innerText = val;
    };

    const totalReal = pSoportaNegocioCols
        ? pRound2(pSaldoDiezmosKp3d + pSaldoDiezmosBolsas + pSaldoDiezmosOtro)
        : pSaldoDiezmos;
    pSaldoDiezmos = totalReal;

    setTxt('p-saldo-diezmos', totalReal.toFixed(2));
    setTxt('p-saldo-diezmos-kp3d', pSaldoDiezmosKp3d.toFixed(2));
    setTxt('p-saldo-diezmos-bolsas', pSaldoDiezmosBolsas.toFixed(2));

    const elOtroPill = document.getElementById('p-dz-otro-pill');
    if (elOtroPill) {
        elOtroPill.innerText = pSaldoDiezmosOtro > 0
            ? ('Incluye 💼 Otro: $' + pSaldoDiezmosOtro.toFixed(2) + ' BCV')
            : 'Acumulado por entregar (BCV)';
    }

    const curso = calcularSemanaSinCerrarPersonal();
    setTxt('p-dz-curso-ventas', curso.ventas.toFixed(2));
    setTxt('p-dz-curso-ganbruta', curso.ganBruta.toFixed(2));
    setTxt('p-dz-curso-gastos', curso.gastos.toFixed(2));
    setTxt('p-dz-curso-neta', curso.ganNeta.toFixed(2));
    setTxt('p-dz-curso-10', curso.diezmo10.toFixed(2));

    const contNeg = document.getElementById('p-dz-curso-por-negocio');
    if (contNeg) {
        const bloques = ['KP3D', 'BOLSAS', 'OTRO'].filter(function (k) { return curso.porNegocio[k].hayMov; });
        if (bloques.length === 0) {
            contNeg.innerHTML = '<small style="color:#134e4a;">Aún no hay ventas o gastos sin cerrar esta semana.</small>';
        } else {
            contNeg.innerHTML = bloques.map(function (k) {
                const b = curso.porNegocio[k];
                return '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; padding:5px 0; border-bottom:1px solid rgba(15,118,110,0.1);">' +
                    '<span>' + pBadgeNegocio(k) + ' <small style="color:#134e4a;">Neta: $' + b.ganNeta.toFixed(2) + '</small></span>' +
                    '<b style="color:#b45309;">10%: $' + b.diezmo10.toFixed(2) + '</b>' +
                '</div>';
            }).join('');
        }
    }

    const contC = document.getElementById('p-lista-diezmos-cierres');
    if (contC) {
        contC.innerHTML = '';
        if (pDiezmosCierres.length === 0) {
            contC.innerHTML = '<p style="color:#71717a; text-align:center; padding:12px;">Sin cierres semanales de diezmos aún.</p>';
        } else {
            pDiezmosCierres.forEach(function (c) {
                const fechaStr = new Date(c.fecha).toLocaleDateString('es-VE');
                const neg = pNormalizarNegocio(c.negocio, c.nota || '');
                const esManual = pNum(c.ventas_total) === 0 && pNum(c.ganancia_neta) === 0;
                contC.innerHTML +=
                    '<div class="historial-item" style="border-left-color:' + (neg === 'BOLSAS' ? '#0284c7' : '#0f766e') + ';">' +
                        '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
                            '<b style="color:#18181b;">' + fechaStr + '</b> ' + pBadgeNegocio(neg) +
                            (esManual ? ' <span class="badge-moneda" style="background:rgba(245,158,11,0.16); color:#b45309; border:1px solid rgba(245,158,11,0.4);">SALDO / MANUAL</span>' : '') +
                        '</div>' +
                        '<div style="margin-top:4px; font-size:0.9rem; display:flex; gap:10px; flex-wrap:wrap; color:#3f3f46;">' +
                            (esManual
                                ? '<span><b>Diezmo sumado: <span style="color:#b45309;">$' + pNum(c.monto_diezmo).toFixed(2) + '</span></b></span>'
                                : ('<span>Ventas: <b style="color:#0369a1;">$' + pNum(c.ventas_total).toFixed(2) + '</b></span>' +
                                   '<span>| Gan. Neta: <b style="color:#047857;">$' + pNum(c.ganancia_neta).toFixed(2) + '</b></span>' +
                                   '<span>| <b>Diezmos (10%): <span style="color:#b45309;">$' + pNum(c.monto_diezmo).toFixed(2) + '</span></b></span>')) +
                        '</div>' +
                    '</div>';
            });
        }
    }

    const contP = document.getElementById('p-lista-diezmos-pagos');
    if (contP) {
        contP.innerHTML = '';
        if (pDiezmosPagos.length === 0) {
            contP.innerHTML = '<p style="color:#71717a; text-align:center; padding:12px;">Sin entregas de diezmos registradas.</p>';
        } else {
            pDiezmosPagos.forEach(function (p) {
                const fechaStr = new Date(p.fecha).toLocaleString('es-VE');
                const neg = pNormalizarNegocio(p.negocio, p.nota || '');
                const notaLimpia = pLimpiarTagNegocio(p.nota || 'Entrega de Diezmos');
                contP.innerHTML +=
                    '<div class="historial-item" style="border-left-color:#dc2626; display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
                        '<div>' +
                            '<small style="color:#71717a;">' + fechaStr + '</small> ' + pBadgeNegocio(neg) + '<br>' +
                            '<strong style="color:#18181b;">' + pEsc(notaLimpia) + '</strong>' +
                        '</div>' +
                        '<b style="color:#b91c1c; font-size:1.05rem;">-$' + pNum(p.monto).toFixed(2) + '</b>' +
                    '</div>';
            });
        }
    }
}

window.cerrarSemanaDiezmosPersonal = async function () {
    const sinCerrarV = pVentas.filter(function (v) { return !v.cerrado; });
    const sinCerrarG = pGastos.filter(function (g) { return !g.cerrado; });
    if (sinCerrarV.length === 0 && sinCerrarG.length === 0) {
        return alert('No hay ventas ni gastos nuevos sin cerrar para calcular el 10% de Diezmos.');
    }

    const curso = calcularSemanaSinCerrarPersonal();
    const detLineas = ['KP3D', 'BOLSAS', 'OTRO']
        .filter(function (k) { return curso.porNegocio[k].hayMov; })
        .map(function (k) {
            const b = curso.porNegocio[k];
            return '• ' + pLabelNegocio(k) + ': Gan. Neta $' + b.ganNeta.toFixed(2) + ' → Diezmo 10%: $' + b.diezmo10.toFixed(2);
        }).join('\n');

    const ok = confirm(
        '¿Cerrar semana y sumar el 10% de Diezmos por negocio?\n\n' +
        detLineas + '\n\n' +
        '🙏 Total Diezmos a sumar: $' + curso.diezmo10.toFixed(2) + ' BCV'
    );
    if (!ok) return;

    pSetBtnLoading('btn-cerrar-diezmos-personal', true, 'Cerrando semana...');
    try {
        const nKp = pRound2(pSaldoDiezmosKp3d + curso.porNegocio.KP3D.diezmo10);
        const nBo = pRound2(pSaldoDiezmosBolsas + curso.porNegocio.BOLSAS.diezmo10);
        const nOt = pRound2(pSaldoDiezmosOtro + curso.porNegocio.OTRO.diezmo10);
        const nTot = pRound2(nKp + nBo + nOt);

        const rCfg = await pGuardarConfigPersonalDb({
            saldo_kp3d: nKp,
            saldo_bolsas: nBo,
            saldo_otro: nOt,
            saldo_total: nTot
        });
        if (rCfg.error) throw rCfg.error;

        if (sinCerrarV.length > 0) {
            const rv = await db.from('personal_ventas').update({ cerrado: true }).eq('cerrado', false);
            if (rv.error) throw rv.error;
        }
        if (sinCerrarG.length > 0) {
            const rg = await db.from('personal_gastos').update({ cerrado: true }).eq('cerrado', false);
            if (rg.error) throw rg.error;
        }

        const activos = ['KP3D', 'BOLSAS', 'OTRO'].filter(function (k) { return curso.porNegocio[k].hayMov; });
        for (let i = 0; i < activos.length; i++) {
            const k = activos[i];
            const b = curso.porNegocio[k];
            const rowC = {
                ventas_total: b.ventas,
                ganancia_bruta: b.ganBruta,
                gastos_total: b.gastos,
                ganancia_neta: b.ganNeta,
                monto_diezmo: b.diezmo10
            };
            if (pSoportaNegocioCols) rowC.negocio = k;
            let rIns = await db.from('personal_diezmos_cierres').insert([rowC]);
            if (rIns.error && pSoportaNegocioCols && pEsErrorColumnaFaltante(rIns.error)) {
                pSoportaNegocioCols = false;
                delete rowC.negocio;
                rIns = await db.from('personal_diezmos_cierres').insert([rowC]);
            }
            if (rIns.error) throw rIns.error;
        }

        alert('✅ Semana cerrada.\n🙏 Diezmos (10%) sumados: $' + curso.diezmo10.toFixed(2) + ' BCV');
        await cargarTodoPersonal();
    } catch (e) {
        alert('Error cerrando semana de diezmos: ' + e.message);
    } finally {
        pSetBtnLoading('btn-cerrar-diezmos-personal', false);
    }
};

function pSaldoDiezmoPorNegocio(neg) {
    if (neg === 'KP3D') return pSaldoDiezmosKp3d;
    if (neg === 'BOLSAS') return pSaldoDiezmosBolsas;
    if (neg === 'OTRO') return pSaldoDiezmosOtro;
    return pSaldoDiezmos;
}

window.actualizarMaxEntregaDiezmos = function () {
    const sel = document.getElementById('p-liq-negocio');
    const neg = sel ? sel.value : 'KP3D';
    const maxVal = pSaldoDiezmoPorNegocio(neg);
    const elMax = document.getElementById('p-liq-max');
    const elLbl = document.getElementById('p-liq-neg-lbl');
    if (elMax) elMax.innerText = maxVal.toFixed(2);
    if (elLbl) elLbl.innerText = pLabelNegocio(neg);
};

window.abrirModalEntregaDiezmosPersonal = function (negDefault) {
    const sel = document.getElementById('p-liq-negocio');
    if (sel) sel.value = negDefault || 'KP3D';
    actualizarMaxEntregaDiezmos();
    document.getElementById('p-liq-monto').value = '';
    document.getElementById('p-liq-nota').value = '';
    abrirModal('modal-p-liq-diezmos');
};

window.llenarEntregaTotalDiezmos = function () {
    const sel = document.getElementById('p-liq-negocio');
    const neg = sel ? sel.value : 'KP3D';
    document.getElementById('p-liq-monto').value = pSaldoDiezmoPorNegocio(neg).toFixed(2);
};

window.confirmarEntregaDiezmosPersonal = async function () {
    const sel = document.getElementById('p-liq-negocio');
    const neg = sel ? sel.value : 'KP3D';
    const maxNeg = pSaldoDiezmoPorNegocio(neg);
    const monto = pRound2(pNum(document.getElementById('p-liq-monto').value));
    const notaRaw = document.getElementById('p-liq-nota').value.trim();
    const notaBase = notaRaw || ('Entrega de Diezmos (' + pLabelNegocio(neg) + ')');

    if (monto <= 0) return alert('Ingresa un monto mayor a 0.');
    if (monto > pRound2(maxNeg + 0.01)) return alert('No puedes entregar más del saldo de ' + pLabelNegocio(neg) + ' ($' + maxNeg.toFixed(2) + ').');

    pSetBtnLoading('btn-p-confirmar-liq', true, 'Guardando...');
    try {
        let nKp = pSaldoDiezmosKp3d;
        let nBo = pSaldoDiezmosBolsas;
        let nOt = pSaldoDiezmosOtro;

        if (neg === 'KP3D') {
            nKp = Math.max(0, pRound2(nKp - monto));
        } else if (neg === 'BOLSAS') {
            nBo = Math.max(0, pRound2(nBo - monto));
        } else if (neg === 'OTRO') {
            nOt = Math.max(0, pRound2(nOt - monto));
        } else {
            let rest = monto;
            const dKp = Math.min(nKp, rest); nKp = pRound2(nKp - dKp); rest = pRound2(rest - dKp);
            const dBo = Math.min(nBo, rest); nBo = pRound2(nBo - dBo); rest = pRound2(rest - dBo);
            const dOt = Math.min(nOt, rest); nOt = pRound2(nOt - dOt);
        }
        const nTot = pSoportaNegocioCols ? pRound2(nKp + nBo + nOt) : Math.max(0, pRound2(pSaldoDiezmos - monto));

        const rCfg = await pGuardarConfigPersonalDb({
            saldo_kp3d: nKp,
            saldo_bolsas: nBo,
            saldo_otro: nOt,
            saldo_total: nTot
        });
        if (rCfg.error) throw rCfg.error;

        const negPago = (neg === 'TODOS') ? 'KP3D' : neg;
        const rowPag = {
            monto: monto,
            nota: pSoportaNegocioCols ? notaBase : ('[' + negPago + '] ' + notaBase)
        };
        if (pSoportaNegocioCols) rowPag.negocio = negPago;

        let rPag = await db.from('personal_diezmos_pagos').insert([rowPag]);
        if (rPag.error && pSoportaNegocioCols && pEsErrorColumnaFaltante(rPag.error)) {
            pSoportaNegocioCols = false;
            delete rowPag.negocio;
            rowPag.nota = '[' + negPago + '] ' + notaBase;
            rPag = await db.from('personal_diezmos_pagos').insert([rowPag]);
        }
        if (rPag.error) throw rPag.error;

        cerrarModal('modal-p-liq-diezmos');
        alert('✅ Entrega de Diezmos (' + pLabelNegocio(neg) + ') registrada por $' + monto.toFixed(2) + ' BCV.');
        await cargarTodoPersonal();
    } catch (e) {
        alert('Error registrando entrega: ' + e.message);
    } finally {
        pSetBtnLoading('btn-p-confirmar-liq', false);
    }
};

window.abrirModalSumarDiezmoManual = function () {
    document.getElementById('p-add-dz-negocio').value = 'KP3D';
    document.getElementById('p-add-dz-monto').value = '';
    document.getElementById('p-add-dz-nota').value = '';
    abrirModal('modal-p-add-diezmo');
};

window.confirmarSumarDiezmoManual = async function () {
    const neg = pNormalizarNegocio(document.getElementById('p-add-dz-negocio').value, '');
    const monto = pRound2(pNum(document.getElementById('p-add-dz-monto').value));
    if (monto <= 0) return alert('Ingresa un monto mayor a 0.');

    pSetBtnLoading('btn-p-confirmar-add-dz', true, 'Guardando...');
    try {
        let nKp = pSaldoDiezmosKp3d;
        let nBo = pSaldoDiezmosBolsas;
        let nOt = pSaldoDiezmosOtro;
        if (neg === 'KP3D') nKp = pRound2(nKp + monto);
        else if (neg === 'BOLSAS') nBo = pRound2(nBo + monto);
        else nOt = pRound2(nOt + monto);
        const nTot = pSoportaNegocioCols ? pRound2(nKp + nBo + nOt) : pRound2(pSaldoDiezmos + monto);

        const rCfg = await pGuardarConfigPersonalDb({
            saldo_kp3d: nKp,
            saldo_bolsas: nBo,
            saldo_otro: nOt,
            saldo_total: nTot
        });
        if (rCfg.error) throw rCfg.error;

        const rowC = {
            ventas_total: 0,
            ganancia_bruta: 0,
            gastos_total: 0,
            ganancia_neta: 0,
            monto_diezmo: monto
        };
        if (pSoportaNegocioCols) rowC.negocio = neg;
        let rIns = await db.from('personal_diezmos_cierres').insert([rowC]);
        if (rIns.error && pSoportaNegocioCols && pEsErrorColumnaFaltante(rIns.error)) {
            pSoportaNegocioCols = false;
            delete rowC.negocio;
            rIns = await db.from('personal_diezmos_cierres').insert([rowC]);
        }
        if (rIns.error) throw rIns.error;

        cerrarModal('modal-p-add-diezmo');
        alert('✅ Sumados $' + monto.toFixed(2) + ' BCV a Diezmos de ' + pLabelNegocio(neg) + '.');
        await cargarTodoPersonal();
    } catch (e) {
        alert('Error sumando diezmo manual: ' + e.message);
    } finally {
        pSetBtnLoading('btn-p-confirmar-add-dz', false);
    }
};

/* =========================================================
   5. CAPTURAS / CIERRES HISTÓRICOS PERSONALES
   ========================================================= */
async function cargarCapturasPersonal() {
    try {
        const res = await db.from('personal_cierres').select('*').order('fecha', { ascending: false }).limit(30);
        if (res.error) throw res.error;
        pCapturas = res.data || [];
    } catch (e) {
        console.warn('Error cargando personal_cierres:', e.message);
        pCapturas = [];
    }
}

window.guardarCapturaPersonal = async function () {
    const bal = recalcularBalancePersonal();
    if (!confirm('¿Guardar captura con la fecha de hoy?\n\nMi Dinero: $' + bal.totalDinero.toFixed(2) + ' BCV\nMe Deben: $' + bal.totalMeDeben.toFixed(2) + ' BCV\nDebo: $' + bal.totalDebo.toFixed(2) + ' BCV\nBalance Neto: $' + bal.balanceNeto.toFixed(2) + ' BCV')) {
        return;
    }

    pSetBtnLoading('btn-guardar-captura-personal', true, 'Guardando captura...');
    try {
        const ultima = pCapturas.length > 0 ? pCapturas[0] : null;
        const fechaDesde = ultima ? new Date(ultima.fecha) : new Date(0);
        const variacion = ultima ? pRound2(bal.balanceNeto - pNum(ultima.balance_neto)) : 0;

        let ventasPer = 0;
        let ganPer = 0;
        pVentas.forEach(function (v) {
            if (new Date(v.fecha) > fechaDesde) {
                const mon = v.moneda === 'USDT' ? 'USDT' : 'BCV';
                ventasPer = pRound2(ventasPer + pConvertirABcv(v.venta, mon));
                ganPer = pRound2(ganPer + pConvertirABcv(v.ganancia, mon));
            }
        });

        let gastosPer = 0;
        pGastos.forEach(function (g) {
            if (new Date(g.fecha) > fechaDesde) {
                const mon = g.moneda === 'USDT' ? 'USDT' : 'BCV';
                gastosPer = pRound2(gastosPer + pConvertirABcv(g.monto, mon));
            }
        });

        const detalle = {
            mi_dinero: pCuentas.filter(function (c) { return c.tipo === 'MI_DINERO'; }).map(function (c) {
                return { descripcion: c.descripcion, monto: pNum(c.monto), moneda: c.moneda, bcv: pConvertirABcv(c.monto, c.moneda) };
            }),
            me_deben: pCuentas.filter(function (c) { return c.tipo === 'ME_DEBEN'; }).map(function (c) {
                return { descripcion: c.descripcion, monto: pNum(c.monto), moneda: c.moneda, bcv: pConvertirABcv(c.monto, c.moneda) };
            }),
            debo: pCuentas.filter(function (c) { return c.tipo === 'DEBO'; }).map(function (c) {
                return { descripcion: c.descripcion, monto: pNum(c.monto), moneda: c.moneda, bcv: pConvertirABcv(c.monto, c.moneda) };
            }),
            total_dinero: bal.totalDinero
        };

        const res = await db.from('personal_cierres').insert([{
            tasa_usdt: pTasaUsdt,
            tasa_bcv: pTasaBcv,
            total_me_deben: pRound2(bal.totalDinero + bal.totalMeDeben),
            total_debo: bal.totalDebo,
            balance_neto: bal.balanceNeto,
            variacion_balance: variacion,
            ventas_periodo: ventasPer,
            ganancia_periodo: ganPer,
            gastos_periodo: gastosPer,
            detalle_json: detalle
        }]);
        if (res.error) throw res.error;

        alert('📸 Captura personal guardada correctamente.');
        await cargarCapturasPersonal();
        renderCapturasPersonal();
        renderGraficosPersonal();
    } catch (e) {
        alert('Error guardando captura: ' + e.message);
    } finally {
        pSetBtnLoading('btn-guardar-captura-personal', false);
    }
};

function renderCapturasPersonal() {
    const cont = document.getElementById('p-lista-capturas');
    if (!cont) return;
    cont.innerHTML = '';

    if (pCapturas.length === 0) {
        cont.innerHTML = '<p style="color:#71717a; text-align:center; padding:14px;">Aún no has guardado capturas. Pulsa "📸 Guardar Captura" cuando quieras registrar un cierre.</p>';
        return;
    }

    pCapturas.forEach(function (cap, idx) {
        const fechaStr = new Date(cap.fecha).toLocaleString('es-VE');
        const varBal = pNum(cap.variacion_balance);
        const varColor = varBal >= 0 ? '#047857' : '#b91c1c';
        const varTxt = (idx === pCapturas.length - 1) ? '(Captura inicial)' : ('Var: ' + (varBal >= 0 ? '+' : '') + '$' + varBal.toFixed(2));
        const det = cap.detalle_json || {};
        const dnItems = Array.isArray(det.mi_dinero) ? det.mi_dinero : [];
        const mdItems = Array.isArray(det.me_deben) ? det.me_deben : [];
        const dbItems = Array.isArray(det.debo) ? det.debo : [];

        const totDineroCap = det.total_dinero !== undefined ? pNum(det.total_dinero) : 0;
        const totSoloMeDeben = pRound2(pNum(cap.total_me_deben) - totDineroCap);

        const dnHtml = dnItems.map(function (it) {
            const extra = it.moneda === 'USDT' ? (' (' + pNum(it.monto).toFixed(2) + ' USDT)') : '';
            return '<div class="factura-row"><span style="color:#18181b;">💵 ' + pEsc(it.descripcion) + extra + '</span><b style="color:#0369a1;">$' + pNum(it.bcv).toFixed(2) + '</b></div>';
        }).join('');

        const mdHtml = mdItems.map(function (it) {
            const extra = it.moneda === 'USDT' ? (' (' + pNum(it.monto).toFixed(2) + ' USDT)') : '';
            return '<div class="factura-row"><span style="color:#18181b;">📥 ' + pEsc(it.descripcion) + extra + '</span><b style="color:#047857;">$' + pNum(it.bcv).toFixed(2) + '</b></div>';
        }).join('');

        const dbHtml = dbItems.map(function (it) {
            const extra = it.moneda === 'USDT' ? (' (' + pNum(it.monto).toFixed(2) + ' USDT)') : '';
            return '<div class="factura-row"><span style="color:#18181b;">📤 ' + pEsc(it.descripcion) + extra + '</span><b style="color:#b91c1c;">-$' + pNum(it.bcv).toFixed(2) + '</b></div>';
        }).join('');

        const resumenLinea = dnItems.length > 0
            ? ('Mi Dinero: $' + totDineroCap.toFixed(2) + ' | Me Deben: $' + totSoloMeDeben.toFixed(2) + ' | Debo: $' + pNum(cap.total_debo).toFixed(2))
            : ('Me Deben: $' + pNum(cap.total_me_deben).toFixed(2) + ' | Debo: $' + pNum(cap.total_debo).toFixed(2));

        cont.innerHTML +=
            '<div class="deudor-item">' +
                '<div class="deudor-header" onclick="document.getElementById(\'p-cap-body-' + idx + '\').classList.toggle(\'open\')">' +
                    '<div>' +
                        '<strong style="color:#6d28d9;">' + fechaStr + '</strong><br>' +
                        '<small style="color:#52525b;">' + resumenLinea + ' | Tasas: ' + pNum(cap.tasa_usdt) + '/' + pNum(cap.tasa_bcv) + '</small><br>' +
                        '<small style="color:#52525b;">Período → Ventas: $' + pNum(cap.ventas_periodo).toFixed(2) + ' | Ganancia: $' + pNum(cap.ganancia_periodo).toFixed(2) + ' | Gastos: $' + pNum(cap.gastos_periodo).toFixed(2) + '</small>' +
                    '</div>' +
                    '<div style="display:flex; align-items:center; gap:10px;">' +
                        '<div style="text-align:right;">' +
                            '<b style="color:#18181b; font-size:1.08rem; display:block;">Neto: $' + pNum(cap.balance_neto).toFixed(2) + ' BCV</b>' +
                            '<small style="color:' + varColor + '; font-weight:bold;">' + varTxt + ' &#9660;</small>' +
                        '</div>' +
                        '<button onclick="event.stopPropagation(); exportarCapturaPersonalExcel(' + idx + ')" style="background:#059669; color:#ffffff; padding:7px 10px; font-size:0.8rem; border-radius:10px;">📥 Excel</button>' +
                    '</div>' +
                '</div>' +
                '<div id="p-cap-body-' + idx + '" class="deudor-body">' +
                    dnHtml +
                    mdHtml +
                    dbHtml +
                    ((!dnHtml && !mdHtml && !dbHtml) ? '<p style="color:#71717a;">Sin detalle.</p>' : '') +
                '</div>' +
            '</div>';
    });
}

window.exportarCapturaPersonalExcel = function (idx) {
    const cap = pCapturas[idx];
    if (!cap) return;
    const fechaIso = new Date(cap.fecha).toISOString().slice(0, 10);
    const det = cap.detalle_json || {};
    const dn = Array.isArray(det.mi_dinero) ? det.mi_dinero : [];
    const md = Array.isArray(det.me_deben) ? det.me_deben : [];
    const dbList = Array.isArray(det.debo) ? det.debo : [];

    const filas = [
        ['CAPTURA BALANCE PERSONAL (BCV)', 'Fecha: ' + new Date(cap.fecha).toLocaleString('es-VE'), 'USDT: ' + pNum(cap.tasa_usdt), 'BCV: ' + pNum(cap.tasa_bcv)],
        [],
        ['Sección', 'Descripción', 'Monto Original', 'Moneda', 'Equivalente BCV']
    ];
    dn.forEach(function (it) {
        filas.push(['MI DINERO', it.descripcion, pNum(it.monto).toFixed(2), it.moneda, pNum(it.bcv).toFixed(2)]);
    });
    md.forEach(function (it) {
        filas.push(['ME DEBEN', it.descripcion, pNum(it.monto).toFixed(2), it.moneda, pNum(it.bcv).toFixed(2)]);
    });
    dbList.forEach(function (it) {
        filas.push(['DEBO', it.descripcion, pNum(it.monto).toFixed(2), it.moneda, pNum(it.bcv).toFixed(2)]);
    });
    filas.push([]);
    if (det.total_dinero !== undefined) {
        filas.push(['Total Mi Dinero (BCV)', pNum(det.total_dinero).toFixed(2)]);
        filas.push(['Total Me Deben (BCV)', pRound2(pNum(cap.total_me_deben) - pNum(det.total_dinero)).toFixed(2)]);
    } else {
        filas.push(['Total Me Deben (BCV)', pNum(cap.total_me_deben).toFixed(2)]);
    }
    filas.push(['Total Debo (BCV)', pNum(cap.total_debo).toFixed(2)]);
    filas.push(['BALANCE NETO (BCV)', pNum(cap.balance_neto).toFixed(2)]);
    filas.push(['Ventas Período (BCV)', pNum(cap.ventas_periodo).toFixed(2)]);
    filas.push(['Ganancia Período (BCV)', pNum(cap.ganancia_periodo).toFixed(2)]);
    filas.push(['Gastos Período (BCV)', pNum(cap.gastos_periodo).toFixed(2)]);

    const csvCellP = function (v) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"'; };
    const contenido = '\uFEFF' + filas.map(function (r) { return r.map(csvCellP).join(';'); }).join('\r\n');
    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Captura_Personal_' + fechaIso + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
};


/* =========================================================
   6. PEDIDOS PENDIENTES (IMPRESIÓN 3D · KAWA Y LEIDY)
   ========================================================= */
function pNormalizarUrlExterna(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^javascript:/i.test(s) || /^data:/i.test(s)) return '';
    if (/^https?:\/\//i.test(s)) return s;
    return 'https://' + s;
}

window.toggleCuandoPagaPedido = function (modo) {
    const selId = modo === 'edit' ? 'p-eped-estado-pago' : 'p-ped-estado-pago';
    const wrapId = modo === 'edit' ? 'p-eped-cuando-wrap' : 'p-ped-cuando-wrap';
    const sel = document.getElementById(selId);
    const wrap = document.getElementById(wrapId);
    if (!sel || !wrap) return;
    wrap.style.opacity = (sel.value === 'PAGADO') ? '0.55' : '1';
};

window.procesarImagenPedido = function (inputEl, modo) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
        alert('Selecciona un archivo de imagen válido (JPG, PNG, WEBP).');
        inputEl.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = function (ev) {
        const img = new Image();
        img.onload = function () {
            const maxDim = 840;
            let w = img.width;
            let h = img.height;
            if (w > maxDim || h > maxDim) {
                if (w >= h) {
                    h = Math.round(h * (maxDim / w));
                    w = maxDim;
                } else {
                    w = Math.round(w * (maxDim / h));
                    h = maxDim;
                }
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.74);

            if (modo === 'edit') {
                pPedidoImgEdit = dataUrl;
                const prev = document.getElementById('p-eped-img-preview');
                const wrap = document.getElementById('p-eped-img-preview-wrap');
                if (prev) prev.src = dataUrl;
                if (wrap) wrap.style.display = 'inline-flex';
            } else {
                pPedidoImgNueva = dataUrl;
                const prev = document.getElementById('p-ped-img-preview');
                const wrap = document.getElementById('p-ped-img-preview-wrap');
                if (prev) prev.src = dataUrl;
                if (wrap) wrap.style.display = 'inline-flex';
            }
        };
        img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
};

window.limpiarImagenPedido = function (modo) {
    if (modo === 'edit') {
        pPedidoImgEdit = '';
        const inp = document.getElementById('p-eped-img-file');
        const wrap = document.getElementById('p-eped-img-preview-wrap');
        if (inp) inp.value = '';
        if (wrap) wrap.style.display = 'none';
    } else {
        pPedidoImgNueva = null;
        const inp = document.getElementById('p-ped-img-file');
        const wrap = document.getElementById('p-ped-img-preview-wrap');
        if (inp) inp.value = '';
        if (wrap) wrap.style.display = 'none';
    }
};

async function cargarPedidosPersonal() {
    try {
        const res = await db.from('personal_pedidos').select('*').order('fecha', { ascending: false });
        if (res.error) throw res.error;
        pPedidos = res.data || [];
    } catch (e) {
        console.warn('personal_pedidos aún no disponible:', e.message);
        pPedidos = [];
    }
    actualizarBadgePedidosPersonal();
    renderPedidosPersonal();
}

function actualizarBadgePedidosPersonal() {
    const pendCount = pPedidos.filter(function (p) { return p.estado_pedido !== 'LISTO'; }).length;
    const badge = document.getElementById('badge-p-pedidos');
    if (badge) {
        if (pendCount > 0) {
            badge.innerText = pendCount;
            badge.style.display = 'inline-flex';
        } else {
            badge.style.display = 'none';
        }
    }
}

window.cambiarFiltroPedidosPersonal = function (filtro) {
    pFiltroPedidos = filtro;
    ['pendientes', 'sin_pagar', 'listos', 'todos'].forEach(function (f) {
        const btn = document.getElementById('btn-pped-' + f);
        if (btn) {
            btn.style.background = (f === filtro) ? '#042f2e' : 'rgba(255, 255, 255, 0.68)';
            btn.style.color = (f === filtro) ? '#f0fdfa' : '#042f2e';
        }
    });
    renderPedidosPersonal();
};

function renderPedidosPersonal() {
    const porImprimir = pPedidos.filter(function (p) { return p.estado_pedido !== 'LISTO'; }).length;
    const listos = pPedidos.filter(function (p) { return p.estado_pedido === 'LISTO'; }).length;

    let cobrarBcv = 0;
    let cobrarUsdt = 0;
    let cantSinPagar = 0;
    pPedidos.forEach(function (p) {
        if (p.estado_pago !== 'PAGADO') {
            cantSinPagar++;
            if (p.moneda === 'USDT') cobrarUsdt = pRound2(cobrarUsdt + pNum(p.precio));
            else cobrarBcv = pRound2(cobrarBcv + pNum(p.precio));
        }
    });

    const elPend = document.getElementById('p-ped-kpi-pend');
    const elList = document.getElementById('p-ped-kpi-listos');
    const elCob = document.getElementById('p-ped-kpi-cobrar');
    const elCobSub = document.getElementById('p-ped-kpi-cobrar-sub');
    if (elPend) elPend.innerText = porImprimir;
    if (elList) elList.innerText = listos;
    if (elCob) {
        if (cobrarUsdt > 0 && cobrarBcv > 0) {
            elCob.innerText = '$' + cobrarBcv.toFixed(2) + ' BCV';
            if (elCobSub) elCobSub.innerText = '+ $' + cobrarUsdt.toFixed(2) + ' USDT (' + cantSinPagar + ' sin pagar)';
        } else if (cobrarUsdt > 0) {
            elCob.innerText = '$' + cobrarUsdt.toFixed(2) + ' USDT';
            if (elCobSub) elCobSub.innerText = cantSinPagar + ' pedido(s) sin pagar';
        } else {
            elCob.innerText = '$' + cobrarBcv.toFixed(2);
            if (elCobSub) elCobSub.innerText = cantSinPagar + ' pedido(s) sin pagar (BCV)';
        }
    }

    const cont = document.getElementById('p-lista-pedidos');
    if (!cont) return;
    cont.innerHTML = '';

    const q = (document.getElementById('p-ped-buscar') ? document.getElementById('p-ped-buscar').value : '').trim().toLowerCase();

    const filtrados = pPedidos.filter(function (p) {
        if (pFiltroPedidos === 'pendientes') {
            if (p.estado_pedido === 'LISTO' && p.estado_pago === 'PAGADO') return false;
        } else if (pFiltroPedidos === 'sin_pagar') {
            if (p.estado_pago === 'PAGADO') return false;
        } else if (pFiltroPedidos === 'listos') {
            if (p.estado_pedido !== 'LISTO') return false;
        }
        if (q) {
            const hay = (String(p.descripcion || '') + ' ' + String(p.cuando_paga || '') + ' ' + String(p.creado_por || '')).toLowerCase();
            if (hay.indexOf(q) === -1) return false;
        }
        return true;
    });

    if (filtrados.length === 0) {
        cont.innerHTML = '<p style="color:#134e4a; text-align:center; padding:18px; grid-column:1/-1; font-weight:600;">No hay pedidos en esta vista. ¡Agrega uno arriba cuando tengas un encargo!</p>';
        return;
    }

    filtrados.forEach(function (ped) {
        const mon = ped.moneda === 'USDT' ? 'USDT' : 'BCV';
        const fechaStr = new Date(ped.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: '2-digit' });
        const pagado = ped.estado_pago === 'PAGADO';
        const est = ped.estado_pedido || 'PENDIENTE';
        const urlSafe = pNormalizarUrlExterna(ped.makerworld_url);

        let pillEst = '<span class="pedido-pill pedido-pill-pend">⏳ Por imprimir</span>';
        let nextEst = 'IMPRIMIENDO';
        let nextEstLbl = '🖨️ Pasar a Imprimiendo';
        if (est === 'IMPRIMIENDO') {
            pillEst = '<span class="pedido-pill pedido-pill-imp">🖨️ Imprimiendo</span>';
            nextEst = 'LISTO';
            nextEstLbl = '✅ Marcar Listo';
        } else if (est === 'LISTO') {
            pillEst = '<span class="pedido-pill pedido-pill-listo">✅ Listo</span>';
            nextEst = 'PENDIENTE';
            nextEstLbl = '↩️ Reabrir';
        }

        const pillPago = pagado
            ? '<span class="pedido-pill pedido-pill-pagado">💵 Pagado</span>'
            : '<span class="pedido-pill pedido-pill-porpagar">💸 Por pagar</span>';

        const thumbHtml = ped.imagen_url
            ? '<img src="' + pEsc(ped.imagen_url) + '" alt="Pedido" class="pedido-thumb btn-p-ver-img">'
            : '<div class="pedido-thumb-placeholder">🖨️</div>';

        const cuandoHtml = (!pagado && ped.cuando_paga)
            ? '<div style="font-size:0.82rem; color:#991b1b; font-weight:700; margin-top:4px;">📅 Paga: ' + pEsc(ped.cuando_paga) + '</div>'
            : (pagado && ped.cuando_paga ? '<div style="font-size:0.8rem; color:#115e59; margin-top:4px;">📝 ' + pEsc(ped.cuando_paga) + '</div>' : '');

        const urlHtml = urlSafe
            ? '<a href="' + pEsc(urlSafe) + '" target="_blank" rel="noopener noreferrer" class="pedido-url-link">🔗 Abrir en MakerWorld ↗</a>'
            : '';

        const card = document.createElement('div');
        card.className = 'pedido-card' + (est === 'LISTO' ? ' pedido-listo' : '');
        card.innerHTML =
            '<div class="pedido-card-top">' +
                thumbHtml +
                '<div style="flex:1; min-width:0;">' +
                    '<div class="pedido-badges" style="margin-bottom:6px;">' +
                        pillEst + pillPago +
                    '</div>' +
                    '<div style="font-weight:800; color:#042f2e; font-size:0.96rem; line-height:1.35; word-break:break-word;">' + pEsc(ped.descripcion) + '</div>' +
                    '<div style="margin-top:6px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
                        '<strong style="font-size:1.12rem; color:#0369a1;">$' + pNum(ped.precio).toFixed(2) + '</strong> ' + pBadgeMoneda(mon) +
                        '<small style="color:#134e4a; font-weight:600;">· ' + fechaStr + (ped.creado_por ? (' · 👤 ' + pEsc(ped.creado_por)) : '') + '</small>' +
                    '</div>' +
                    cuandoHtml +
                '</div>' +
            '</div>' +
            urlHtml +
            '<div class="pedido-actions">' +
                '<button class="pedido-act-btn btn-ped-est">' + nextEstLbl + '</button>' +
                '<button class="pedido-act-btn btn-ped-pago">' + (pagado ? '↩️ Sin pagar' : '💵 Marcar Pagado') + '</button>' +
                '<button class="pedido-act-btn btn-ped-edit">✏️ Editar</button>' +
                '<button class="pedido-act-btn btn-ped-del" style="background:rgba(220,38,38,0.12); color:#b91c1c; border-color:rgba(220,38,38,0.25);">🗑️</button>' +
            '</div>';

        const imgBtn = card.querySelector('.btn-p-ver-img');
        if (imgBtn) {
            imgBtn.onclick = function () {
                const full = document.getElementById('p-ver-img-full');
                const descEl = document.getElementById('p-ver-img-desc');
                if (full) full.src = ped.imagen_url;
                if (descEl) descEl.innerText = ped.descripcion || '';
                abrirModal('modal-p-ver-imagen');
            };
        }
        card.querySelector('.btn-ped-est').onclick = function () {
            cambiarEstadoPedidoRapido(ped.id, nextEst);
        };
        card.querySelector('.btn-ped-pago').onclick = function () {
            togglePagoPedidoRapido(ped.id, pagado ? 'PENDIENTE' : 'PAGADO');
        };
        card.querySelector('.btn-ped-edit').onclick = function () {
            abrirModalEditarPedidoPersonal(ped);
        };
        card.querySelector('.btn-ped-del').onclick = function () {
            eliminarPedidoPersonal(ped.id, ped.descripcion);
        };

        cont.appendChild(card);
    });
}

async function pRefrescarBalanceSiAplica() {
    if (pEsSoloPedidos()) return;
    await cargarCuentasPersonal();
    recalcularBalancePersonal();
}

window.guardarPedidoPersonal = async function () {
    const desc = (document.getElementById('p-ped-desc') ? document.getElementById('p-ped-desc').value : '').trim();
    const precio = Math.max(0, pNum(document.getElementById('p-ped-precio') ? document.getElementById('p-ped-precio').value : 0));
    const moneda = document.getElementById('p-ped-moneda') ? document.getElementById('p-ped-moneda').value : 'BCV';
    const estadoPago = document.getElementById('p-ped-estado-pago') ? document.getElementById('p-ped-estado-pago').value : 'PENDIENTE';
    const cuandoPaga = (document.getElementById('p-ped-cuando') ? document.getElementById('p-ped-cuando').value : '').trim();
    const makerUrl = pNormalizarUrlExterna(document.getElementById('p-ped-url') ? document.getElementById('p-ped-url').value : '');

    if (!desc) return alert('Escribe la descripción del pedido.');

    pSetBtnLoading('btn-guardar-pedido-personal', true, 'Guardando pedido...');
    try {
        const res = await db.from('personal_pedidos').insert([{
            descripcion: desc,
            imagen_url: pPedidoImgNueva || null,
            makerworld_url: makerUrl || null,
            precio: precio,
            moneda: moneda,
            estado_pago: estadoPago,
            cuando_paga: cuandoPaga || null,
            estado_pedido: 'PENDIENTE',
            creado_por: pUsuarioActualCorto()
        }]);
        if (res.error) throw res.error;

        document.getElementById('p-ped-desc').value = '';
        document.getElementById('p-ped-precio').value = '';
        document.getElementById('p-ped-cuando').value = '';
        document.getElementById('p-ped-url').value = '';
        document.getElementById('p-ped-estado-pago').value = 'PENDIENTE';
        toggleCuandoPagaPedido('nuevo');
        limpiarImagenPedido('nuevo');

        await cargarPedidosPersonal();
        await pRefrescarBalanceSiAplica();
    } catch (e) {
        alert('Error guardando pedido: ' + e.message);
    } finally {
        pSetBtnLoading('btn-guardar-pedido-personal', false);
    }
};

async function cambiarEstadoPedidoRapido(id, nuevoEstado) {
    try {
        const res = await db.from('personal_pedidos').update({
            estado_pedido: nuevoEstado,
            updated_at: new Date().toISOString()
        }).eq('id', id);
        if (res.error) throw res.error;
        await cargarPedidosPersonal();
    } catch (e) {
        alert('Error actualizando estado: ' + e.message);
    }
}

async function togglePagoPedidoRapido(id, nuevoPago) {
    try {
        const res = await db.from('personal_pedidos').update({
            estado_pago: nuevoPago,
            updated_at: new Date().toISOString()
        }).eq('id', id);
        if (res.error) throw res.error;
        await cargarPedidosPersonal();
        await pRefrescarBalanceSiAplica();
    } catch (e) {
        alert('Error actualizando pago: ' + e.message);
    }
}

function abrirModalEditarPedidoPersonal(ped) {
    pEditPedidoId = ped.id;
    pPedidoImgEdit = ped.imagen_url || '';

    document.getElementById('p-eped-desc').value = ped.descripcion || '';
    document.getElementById('p-eped-precio').value = pNum(ped.precio).toFixed(2);
    document.getElementById('p-eped-moneda').value = ped.moneda === 'USDT' ? 'USDT' : 'BCV';
    document.getElementById('p-eped-estado').value = ped.estado_pedido || 'PENDIENTE';
    document.getElementById('p-eped-estado-pago').value = ped.estado_pago === 'PAGADO' ? 'PAGADO' : 'PENDIENTE';
    document.getElementById('p-eped-cuando').value = ped.cuando_paga || '';
    document.getElementById('p-eped-url').value = ped.makerworld_url || '';
    const inpFile = document.getElementById('p-eped-img-file');
    if (inpFile) inpFile.value = '';

    const prev = document.getElementById('p-eped-img-preview');
    const wrap = document.getElementById('p-eped-img-preview-wrap');
    if (pPedidoImgEdit && prev && wrap) {
        prev.src = pPedidoImgEdit;
        wrap.style.display = 'inline-flex';
    } else if (wrap) {
        wrap.style.display = 'none';
    }

    toggleCuandoPagaPedido('edit');
    abrirModal('modal-p-edit-pedido');
}

window.guardarEdicionPedidoPersonal = async function () {
    const desc = document.getElementById('p-eped-desc').value.trim();
    const precio = Math.max(0, pNum(document.getElementById('p-eped-precio').value));
    const moneda = document.getElementById('p-eped-moneda').value;
    const estadoPedido = document.getElementById('p-eped-estado').value;
    const estadoPago = document.getElementById('p-eped-estado-pago').value;
    const cuandoPaga = document.getElementById('p-eped-cuando').value.trim();
    const makerUrl = pNormalizarUrlExterna(document.getElementById('p-eped-url').value);

    if (!desc) return alert('La descripción no puede quedar vacía.');

    pSetBtnLoading('btn-p-guardar-eped', true, 'Guardando...');
    try {
        const res = await db.from('personal_pedidos').update({
            descripcion: desc,
            imagen_url: pPedidoImgEdit || null,
            makerworld_url: makerUrl || null,
            precio: precio,
            moneda: moneda,
            estado_pago: estadoPago,
            cuando_paga: cuandoPaga || null,
            estado_pedido: estadoPedido,
            updated_at: new Date().toISOString()
        }).eq('id', pEditPedidoId);
        if (res.error) throw res.error;

        cerrarModal('modal-p-edit-pedido');
        await cargarPedidosPersonal();
        await pRefrescarBalanceSiAplica();
    } catch (e) {
        alert('Error guardando pedido: ' + e.message);
    } finally {
        pSetBtnLoading('btn-p-guardar-eped', false);
    }
};

async function eliminarPedidoPersonal(id, desc) {
    if (!confirm('¿Eliminar el pedido "' + desc + '"?')) return;
    try {
        const res = await db.from('personal_pedidos').delete().eq('id', id);
        if (res.error) throw res.error;
        await cargarPedidosPersonal();
        await pRefrescarBalanceSiAplica();
    } catch (e) {
        alert('Error eliminando pedido: ' + e.message);
    }
}
