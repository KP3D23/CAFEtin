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

let pTasaUsdt = 1090;
let pTasaBcv = 922;
let pSaldoDiezmos = 0;
let pPeriodoDiario = 'hoy';
let pEditCuentaId = null;
let pEditCuentaTipo = 'ME_DEBEN';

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
window.iniciarModuloPersonal = function () {
    const hoy = pHoyISO();
    const elVf = document.getElementById('p-v-fecha');
    const elGf = document.getElementById('p-g-fecha');
    if (elVf && !elVf.value) elVf.value = hoy;
    if (elGf && !elGf.value) elGf.value = hoy;

    mostrarPanelPersonal('p-balance');
    cargarTodoPersonal();
};

window.mostrarPanelPersonal = function (panelId) {
    document.querySelectorAll('.p-panel').forEach(function (p) {
        p.style.display = 'none';
    });
    const target = document.getElementById(panelId);
    if (target) target.style.display = 'block';

    document.querySelectorAll('#nav-personal .btn-sec').forEach(function (btn) {
        btn.classList.remove('active');
    });
    const activeBtn = document.getElementById('btn-nav-' + panelId);
    if (activeBtn) activeBtn.classList.add('active');

    if (panelId === 'p-diario') {
        actualizarPreviewGananciaPersonal();
        renderDiarioPersonal();
    }
    if (panelId === 'p-diezmos') renderDiezmosPersonal();
    if (panelId === 'p-capturas') renderCapturasPersonal();
};

window.cargarTodoPersonal = async function () {
    await cargarConfigPersonal();
    await Promise.all([
        cargarCuentasPersonal(),
        cargarVentasPersonal(),
        cargarGastosPersonal(),
        cargarCapturasPersonal(),
        cargarDiezmosPersonal()
    ]);
    recalcularBalancePersonal();
    renderDiarioPersonal();
    renderDiezmosPersonal();
    renderCapturasPersonal();
};

async function cargarConfigPersonal() {
    try {
        const res = await db.from('personal_config').select('*').eq('id', 1).maybeSingle();
        if (res.error) throw res.error;
        if (res.data) {
            pTasaUsdt = pNum(res.data.tasa_usdt) || 1090;
            pTasaBcv = pNum(res.data.tasa_bcv) || 922;
            pSaldoDiezmos = pNum(res.data.saldo_diezmos);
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
        const res = await db.from('personal_config').upsert([{
            id: 1,
            tasa_usdt: u,
            tasa_bcv: b,
            saldo_diezmos: pSaldoDiezmos
        }]);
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
   2. BALANCE PERSONAL: ME DEBEN Y DEBO (BCV / USDT)
   ========================================================= */
async function cargarCuentasPersonal() {
    try {
        const res = await db.from('personal_cuentas').select('*').order('orden', { ascending: true }).order('id', { ascending: true });
        if (res.error) throw res.error;
        pCuentas = res.data || [];
        renderCuentasPersonal();
    } catch (e) {
        console.warn('Error cargando personal_cuentas:', e.message);
        pCuentas = [];
        renderCuentasPersonal();
    }
}

function renderCuentasPersonal() {
    const contMD = document.getElementById('p-lista-medeben');
    const contDB = document.getElementById('p-lista-debo');
    if (!contMD || !contDB) return;
    contMD.innerHTML = '';
    contDB.innerHTML = '';

    const meDeben = pCuentas.filter(function (c) { return c.tipo === 'ME_DEBEN'; });
    const debo = pCuentas.filter(function (c) { return c.tipo === 'DEBO'; });

    const pintarLista = function (lista, cont, colorMonto, vacioTxt) {
        if (lista.length === 0) {
            cont.innerHTML = '<p style="color:#94a3b8; font-size:0.86rem; text-align:center; padding:10px;">' + vacioTxt + '</p>';
            return;
        }
        lista.forEach(function (item) {
            const mon = item.moneda === 'USDT' ? 'USDT' : 'BCV';
            const orig = pNum(item.monto);
            const enBcv = pConvertirABcv(orig, mon);
            const subUsdt = mon === 'USDT'
                ? '<small style="display:block; color:#4ade80; font-size:0.75rem;">Original: $' + orig.toFixed(2) + ' USDT</small>'
                : '';

            const row = document.createElement('div');
            row.className = 'side-ledger-row';
            row.innerHTML =
                '<div style="flex:1; min-width:110px;">' +
                    '<strong style="color:#fff;">' + pEsc(item.descripcion) + '</strong> ' + pBadgeMoneda(mon) +
                    subUsdt +
                '</div>' +
                '<div style="display:flex; align-items:center; gap:6px; white-space:nowrap;">' +
                    '<b style="color:' + colorMonto + ';">$' + enBcv.toFixed(2) + '</b>' +
                    '<button class="btn-p-edit" style="background:#334155; color:#fff; padding:5px 8px; font-size:0.8rem;">Edit</button>' +
                    '<button class="btn-p-del" style="background:#ef4444; color:#fff; padding:5px 8px; font-size:0.8rem;">X</button>' +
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

    pintarLista(meDeben, contMD, '#4ade80', 'Sin registros en Me Deben / Saldos.');
    pintarLista(debo, contDB, '#f87171', 'Sin registros en Debo.');
}

function recalcularBalancePersonal() {
    let totMD = 0;
    let totDB = 0;

    pCuentas.forEach(function (c) {
        const bcv = pConvertirABcv(c.monto, c.moneda === 'USDT' ? 'USDT' : 'BCV');
        if (c.tipo === 'ME_DEBEN') totMD = pRound2(totMD + bcv);
        else if (c.tipo === 'DEBO') totDB = pRound2(totDB + bcv);
    });

    const neto = pRound2(totMD - totDB);
    const netoUsdt = pConvertirBcvAUsdt(neto);

    const setTxt = function (id, val) {
        const el = document.getElementById(id);
        if (el) el.innerText = val;
    };

    setTxt('p-tot-medeben', totMD.toFixed(2));
    setTxt('p-tot-debo', totDB.toFixed(2));
    setTxt('p-tot-neto', neto.toFixed(2));
    setTxt('p-box-medeben', totMD.toFixed(2));
    setTxt('p-box-debo', totDB.toFixed(2));

    const wrapNeto = document.getElementById('p-tot-neto-wrap');
    if (wrapNeto) wrapNeto.style.color = neto >= 0 ? '#facc15' : '#f87171';

    const elNetoUsdt = document.getElementById('p-tot-neto-usdt');
    if (elNetoUsdt) elNetoUsdt.innerText = '≈ $' + netoUsdt.toFixed(2) + ' USDT';

    return { totalMeDeben: totMD, totalDebo: totDB, balanceNeto: neto };
}

window.agregarCuentaPersonal = async function (tipo) {
    const pref = (tipo === 'ME_DEBEN') ? 'p-md' : 'p-db';
    const desc = document.getElementById(pref + '-desc').value.trim();
    const montoRaw = document.getElementById(pref + '-monto').value;
    const monto = pNum(montoRaw);
    const moneda = document.getElementById(pref + '-moneda').value;

    if (!desc || montoRaw === '' || monto < 0) {
        return alert('Escribe la descripción y un monto válido.');
    }

    const maxOrden = pCuentas
        .filter(function (c) { return c.tipo === tipo; })
        .reduce(function (m, c) { return Math.max(m, parseInt(c.orden, 10) || 0); }, 0);

    try {
        const res = await db.from('personal_cuentas').insert([{
            tipo: tipo,
            descripcion: desc,
            monto: monto,
            moneda: moneda,
            orden: maxOrden + 1
        }]);
        if (res.error) throw res.error;

        document.getElementById(pref + '-desc').value = '';
        document.getElementById(pref + '-monto').value = '';
        await cargarCuentasPersonal();
        recalcularBalancePersonal();
    } catch (e) {
        alert('Error agregando registro personal: ' + e.message);
    }
};

function abrirModalEditarCuentaPersonal(item) {
    pEditCuentaId = item.id;
    pEditCuentaTipo = item.tipo;
    document.getElementById('p-edit-titulo').innerText =
        item.tipo === 'ME_DEBEN' ? '📥 Editar (Me Deben / Saldo)' : '📤 Editar (Debo)';
    document.getElementById('p-edit-desc').value = item.descripcion || '';
    document.getElementById('p-edit-monto').value = pNum(item.monto).toFixed(2);
    document.getElementById('p-edit-moneda').value = item.moneda === 'USDT' ? 'USDT' : 'BCV';
    abrirModal('modal-p-edit-cuenta');
}

window.guardarEdicionCuentaPersonal = async function () {
    const desc = document.getElementById('p-edit-desc').value.trim();
    const monto = Math.max(0, pNum(document.getElementById('p-edit-monto').value));
    const moneda = document.getElementById('p-edit-moneda').value;
    if (!desc) return alert('La descripción no puede quedar vacía.');

    pSetBtnLoading('btn-p-guardar-edit', true, 'Guardando...');
    try {
        const res = await db.from('personal_cuentas').update({
            descripcion: desc,
            monto: monto,
            moneda: moneda,
            updated_at: new Date().toISOString()
        }).eq('id', pEditCuentaId);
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
        '📥 *ME DEBEN / SALDOS:* $' + bal.totalMeDeben.toFixed(2) + ' BCV'
    ];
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

    el.style.color = gan >= 0 ? '#4ade80' : '#f87171';
    if (mon === 'USDT') {
        el.innerText = '$' + gan.toFixed(2) + ' USDT (≈ $' + ganBcv.toFixed(2) + ' BCV)';
    } else {
        el.innerText = '$' + gan.toFixed(2) + ' BCV';
    }
};

window.registrarVentaPersonal = async function () {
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
    if (fechaInput && fechaInput !== pHoyISO()) {
        payload.fecha = fechaInput + 'T12:00:00';
    }

    pSetBtnLoading('btn-guardar-venta-personal', true, 'Guardando...');
    try {
        const res = await db.from('personal_ventas').insert([payload]);
        if (res.error) throw res.error;

        document.getElementById('p-v-desc').value = '';
        document.getElementById('p-v-costo').value = '0';
        document.getElementById('p-v-venta').value = '';
        document.getElementById('p-v-fecha').value = pHoyISO();
        actualizarPreviewGananciaPersonal();

        await cargarVentasPersonal();
        renderDiarioPersonal();
        renderDiezmosPersonal();
    } catch (e) {
        alert('Error guardando venta personal: ' + e.message);
    } finally {
        pSetBtnLoading('btn-guardar-venta-personal', false);
    }
};

window.registrarGastoPersonal = async function () {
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
    if (fechaInput && fechaInput !== pHoyISO()) {
        payload.fecha = fechaInput + 'T12:00:00';
    }

    pSetBtnLoading('btn-guardar-gasto-personal', true, 'Guardando...');
    try {
        const res = await db.from('personal_gastos').insert([payload]);
        if (res.error) throw res.error;

        document.getElementById('p-g-concepto').value = '';
        document.getElementById('p-g-monto').value = '';
        document.getElementById('p-g-fecha').value = pHoyISO();

        await cargarGastosPersonal();
        renderDiarioPersonal();
        renderDiezmosPersonal();
    } catch (e) {
        alert('Error guardando gasto personal: ' + e.message);
    } finally {
        pSetBtnLoading('btn-guardar-gasto-personal', false);
    }
};

window.cambiarPeriodoPersonal = function (periodo) {
    pPeriodoDiario = periodo;
    ['hoy', 'semana', 'mes', 'todo'].forEach(function (p) {
        const btn = document.getElementById('btn-pper-' + p);
        if (btn) {
            btn.style.background = (p === periodo) ? '#38bdf8' : '#334155';
            btn.style.color = (p === periodo) ? '#0f172a' : '#f8fafc';
        }
    });
    renderDiarioPersonal();
};

function obtenerInicioPeriodoPersonal() {
    const ahora = new Date();
    if (pPeriodoDiario === 'hoy') {
        return new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    }
    if (pPeriodoDiario === 'semana') {
        const d = new Date(ahora);
        d.setDate(d.getDate() - 7);
        return d;
    }
    if (pPeriodoDiario === 'mes') {
        return new Date(ahora.getFullYear(), ahora.getMonth(), 1);
    }
    return new Date(0);
}

function renderDiarioPersonal() {
    const titulos = {
        hoy: 'RESUMEN DE HOY (BCV)',
        semana: 'RESUMEN DE LA SEMANA (Últimos 7 días · BCV)',
        mes: 'RESUMEN DEL MES ACTUAL (BCV)',
        todo: 'RESUMEN HISTÓRICO TOTAL (BCV)'
    };
    const elTit = document.getElementById('p-diario-titulo');
    if (elTit) elTit.innerText = titulos[pPeriodoDiario] || titulos.hoy;

    const inicio = obtenerInicioPeriodoPersonal();
    const ventasFil = pVentas.filter(function (v) { return new Date(v.fecha) >= inicio; });
    const gastosFil = pGastos.filter(function (g) { return new Date(g.fecha) >= inicio; });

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
    if (netoWrap) netoWrap.style.color = neto >= 0 ? '#facc15' : '#f87171';

    const contV = document.getElementById('p-lista-ventas');
    if (contV) {
        contV.innerHTML = '';
        if (ventasFil.length === 0) {
            contV.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:12px;">Sin ventas en este período.</p>';
        } else {
            ventasFil.slice(0, 80).forEach(function (v) {
                const mon = v.moneda === 'USDT' ? 'USDT' : 'BCV';
                const fechaStr = new Date(v.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' });
                const gan = pNum(v.ganancia);
                const div = document.createElement('div');
                div.className = 'historial-item';
                div.style.borderLeftColor = '#4ade80';
                div.innerHTML =
                    '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
                        '<div>' +
                            '<small style="color:#38bdf8; font-weight:bold;">' + fechaStr + '</small> ' + pBadgeMoneda(mon) +
                            (v.cerrado ? ' <span class="badge-moneda badge-pagada">CERRADO</span>' : '') + '<br>' +
                            '<strong style="color:#fff;">' + pEsc(v.descripcion) + '</strong>' +
                            '<small style="display:block; color:#94a3b8;">Venta: $' + pNum(v.venta).toFixed(2) + ' | Costo: $' + pNum(v.costo).toFixed(2) + '</small>' +
                        '</div>' +
                        '<div style="display:flex; align-items:center; gap:8px;">' +
                            '<div style="text-align:right;">' +
                                '<small style="color:#94a3b8; display:block; font-size:0.72rem;">Ganancia</small>' +
                                '<strong style="color:' + (gan >= 0 ? '#4ade80' : '#f87171') + ';">$' + gan.toFixed(2) + '</strong>' +
                            '</div>' +
                            '<button class="btn-del-pv" style="background:#7f1d1d; color:#fecaca; padding:5px 8px; font-size:0.78rem; border:1px solid #ef4444;">X</button>' +
                        '</div>' +
                    '</div>';
                div.querySelector('.btn-del-pv').onclick = function () { eliminarVentaPersonal(v.id, v.descripcion); };
                contV.appendChild(div);
            });
        }
    }

    const contG = document.getElementById('p-lista-gastos');
    if (contG) {
        contG.innerHTML = '';
        if (gastosFil.length === 0) {
            contG.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:12px;">Sin gastos en este período.</p>';
        } else {
            gastosFil.slice(0, 80).forEach(function (g) {
                const mon = g.moneda === 'USDT' ? 'USDT' : 'BCV';
                const fechaStr = new Date(g.fecha).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' });
                const div = document.createElement('div');
                div.className = 'historial-item';
                div.style.borderLeftColor = '#f87171';
                div.innerHTML =
                    '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
                        '<div>' +
                            '<small style="color:#38bdf8; font-weight:bold;">' + fechaStr + '</small> ' + pBadgeMoneda(mon) +
                            (g.cerrado ? ' <span class="badge-moneda badge-pagada">CERRADO</span>' : '') + '<br>' +
                            '<strong style="color:#fff;">' + pEsc(g.concepto) + '</strong>' +
                        '</div>' +
                        '<div style="display:flex; align-items:center; gap:8px;">' +
                            '<strong style="color:#f87171;">-$' + pNum(g.monto).toFixed(2) + '</strong>' +
                            '<button class="btn-del-pg" style="background:#7f1d1d; color:#fecaca; padding:5px 8px; font-size:0.78rem; border:1px solid #ef4444;">X</button>' +
                        '</div>' +
                    '</div>';
                div.querySelector('.btn-del-pg').onclick = function () { eliminarGastoPersonal(g.id, g.concepto); };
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
    let ventas = 0;
    let ganBruta = 0;
    let gastos = 0;

    pVentas.forEach(function (v) {
        if (!v.cerrado) {
            const mon = v.moneda === 'USDT' ? 'USDT' : 'BCV';
            ventas = pRound2(ventas + pConvertirABcv(v.venta, mon));
            ganBruta = pRound2(ganBruta + pConvertirABcv(v.ganancia, mon));
        }
    });

    pGastos.forEach(function (g) {
        if (!g.cerrado) {
            const mon = g.moneda === 'USDT' ? 'USDT' : 'BCV';
            gastos = pRound2(gastos + pConvertirABcv(g.monto, mon));
        }
    });

    const ganNeta = pRound2(ganBruta - gastos);
    const diezmo10 = ganNeta > 0 ? pRound2(ganNeta * 0.10) : 0;
    return { ventas: ventas, ganBruta: ganBruta, gastos: gastos, ganNeta: ganNeta, diezmo10: diezmo10 };
}

function renderDiezmosPersonal() {
    const elSaldo = document.getElementById('p-saldo-diezmos');
    if (elSaldo) elSaldo.innerText = pSaldoDiezmos.toFixed(2);

    const curso = calcularSemanaSinCerrarPersonal();
    const setTxt = function (id, val) {
        const el = document.getElementById(id);
        if (el) el.innerText = val;
    };
    setTxt('p-dz-curso-ventas', curso.ventas.toFixed(2));
    setTxt('p-dz-curso-ganbruta', curso.ganBruta.toFixed(2));
    setTxt('p-dz-curso-gastos', curso.gastos.toFixed(2));
    setTxt('p-dz-curso-neta', curso.ganNeta.toFixed(2));
    setTxt('p-dz-curso-10', curso.diezmo10.toFixed(2));

    const contC = document.getElementById('p-lista-diezmos-cierres');
    if (contC) {
        contC.innerHTML = '';
        if (pDiezmosCierres.length === 0) {
            contC.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:12px;">Sin cierres semanales de diezmos aún.</p>';
        } else {
            pDiezmosCierres.forEach(function (c) {
                const fechaStr = new Date(c.fecha).toLocaleDateString('es-VE');
                contC.innerHTML +=
                    '<div class="historial-item" style="border-left-color:#38bdf8;">' +
                        '<b>' + fechaStr + '</b>' +
                        '<div style="margin-top:4px; font-size:0.9rem; display:flex; gap:10px; flex-wrap:wrap;">' +
                            '<span>Ventas: <b style="color:#38bdf8;">$' + pNum(c.ventas_total).toFixed(2) + '</b></span>' +
                            '<span>| Gan. Neta: <b style="color:#4ade80;">$' + pNum(c.ganancia_neta).toFixed(2) + '</b></span>' +
                            '<span>| <b>Diezmos (10%): <span style="color:#facc15;">$' + pNum(c.monto_diezmo).toFixed(2) + '</span></b></span>' +
                        '</div>' +
                    '</div>';
            });
        }
    }

    const contP = document.getElementById('p-lista-diezmos-pagos');
    if (contP) {
        contP.innerHTML = '';
        if (pDiezmosPagos.length === 0) {
            contP.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:12px;">Sin entregas de diezmos registradas.</p>';
        } else {
            pDiezmosPagos.forEach(function (p) {
                const fechaStr = new Date(p.fecha).toLocaleString('es-VE');
                contP.innerHTML +=
                    '<div class="historial-item" style="border-left-color:#f87171; display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
                        '<div>' +
                            '<small style="color:#94a3b8;">' + fechaStr + '</small><br>' +
                            '<strong style="color:#fff;">' + pEsc(p.nota || 'Entrega de Diezmos') + '</strong>' +
                        '</div>' +
                        '<b style="color:#f87171; font-size:1.05rem;">-$' + pNum(p.monto).toFixed(2) + '</b>' +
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
    const ok = confirm(
        '¿Cerrar semana y calcular el 10% de Diezmos?\n\n' +
        'Ventas (BCV): $' + curso.ventas.toFixed(2) + '\n' +
        'Ganancia Bruta: $' + curso.ganBruta.toFixed(2) + '\n' +
        'Gastos: -$' + curso.gastos.toFixed(2) + '\n' +
        'Ganancia Neta: $' + curso.ganNeta.toFixed(2) + '\n' +
        '🙏 Diezmos (10%): $' + curso.diezmo10.toFixed(2)
    );
    if (!ok) return;

    pSetBtnLoading('btn-cerrar-diezmos-personal', true, 'Cerrando semana...');
    try {
        const nuevoSaldo = pRound2(pSaldoDiezmos + curso.diezmo10);
        const rCfg = await db.from('personal_config').upsert([{
            id: 1,
            tasa_usdt: pTasaUsdt,
            tasa_bcv: pTasaBcv,
            saldo_diezmos: nuevoSaldo
        }]);
        if (rCfg.error) throw rCfg.error;

        if (sinCerrarV.length > 0) {
            const rv = await db.from('personal_ventas').update({ cerrado: true }).eq('cerrado', false);
            if (rv.error) throw rv.error;
        }
        if (sinCerrarG.length > 0) {
            const rg = await db.from('personal_gastos').update({ cerrado: true }).eq('cerrado', false);
            if (rg.error) throw rg.error;
        }

        const rIns = await db.from('personal_diezmos_cierres').insert([{
            ventas_total: curso.ventas,
            ganancia_bruta: curso.ganBruta,
            gastos_total: curso.gastos,
            ganancia_neta: curso.ganNeta,
            monto_diezmo: curso.diezmo10
        }]);
        if (rIns.error) throw rIns.error;

        alert('✅ Semana cerrada.\n🙏 Diezmos (10%) sumados: $' + curso.diezmo10.toFixed(2) + ' BCV');
        await cargarTodoPersonal();
    } catch (e) {
        alert('Error cerrando semana de diezmos: ' + e.message);
    } finally {
        pSetBtnLoading('btn-cerrar-diezmos-personal', false);
    }
};

window.abrirModalEntregaDiezmosPersonal = function () {
    document.getElementById('p-liq-max').innerText = pSaldoDiezmos.toFixed(2);
    document.getElementById('p-liq-monto').value = '';
    document.getElementById('p-liq-nota').value = '';
    abrirModal('modal-p-liq-diezmos');
};

window.llenarEntregaTotalDiezmos = function () {
    document.getElementById('p-liq-monto').value = pSaldoDiezmos.toFixed(2);
};

window.confirmarEntregaDiezmosPersonal = async function () {
    const monto = pRound2(pNum(document.getElementById('p-liq-monto').value));
    const nota = document.getElementById('p-liq-nota').value.trim() || 'Entrega de Diezmos';
    if (monto <= 0) return alert('Ingresa un monto mayor a 0.');
    if (monto > pRound2(pSaldoDiezmos + 0.01)) return alert('No puedes entregar más del saldo acumulado ($' + pSaldoDiezmos.toFixed(2) + ').');

    pSetBtnLoading('btn-p-confirmar-liq', true, 'Guardando...');
    try {
        const nuevoSaldo = Math.max(0, pRound2(pSaldoDiezmos - monto));
        const rCfg = await db.from('personal_config').upsert([{
            id: 1,
            tasa_usdt: pTasaUsdt,
            tasa_bcv: pTasaBcv,
            saldo_diezmos: nuevoSaldo
        }]);
        if (rCfg.error) throw rCfg.error;

        const rPag = await db.from('personal_diezmos_pagos').insert([{
            monto: monto,
            nota: nota
        }]);
        if (rPag.error) throw rPag.error;

        cerrarModal('modal-p-liq-diezmos');
        alert('✅ Entrega de Diezmos registrada por $' + monto.toFixed(2) + ' BCV.');
        await cargarTodoPersonal();
    } catch (e) {
        alert('Error registrando entrega: ' + e.message);
    } finally {
        pSetBtnLoading('btn-p-confirmar-liq', false);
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
    if (!confirm('¿Guardar captura con la fecha de hoy?\n\nMe Deben: $' + bal.totalMeDeben.toFixed(2) + ' BCV\nDebo: $' + bal.totalDebo.toFixed(2) + ' BCV\nBalance Neto: $' + bal.balanceNeto.toFixed(2) + ' BCV')) {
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
            me_deben: pCuentas.filter(function (c) { return c.tipo === 'ME_DEBEN'; }).map(function (c) {
                return { descripcion: c.descripcion, monto: pNum(c.monto), moneda: c.moneda, bcv: pConvertirABcv(c.monto, c.moneda) };
            }),
            debo: pCuentas.filter(function (c) { return c.tipo === 'DEBO'; }).map(function (c) {
                return { descripcion: c.descripcion, monto: pNum(c.monto), moneda: c.moneda, bcv: pConvertirABcv(c.monto, c.moneda) };
            })
        };

        const res = await db.from('personal_cierres').insert([{
            tasa_usdt: pTasaUsdt,
            tasa_bcv: pTasaBcv,
            total_me_deben: bal.totalMeDeben,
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
        cont.innerHTML = '<p style="color:#94a3b8; text-align:center; padding:14px;">Aún no has guardado capturas. Pulsa "📸 Guardar Captura" cuando quieras registrar un cierre.</p>';
        return;
    }

    pCapturas.forEach(function (cap, idx) {
        const fechaStr = new Date(cap.fecha).toLocaleString('es-VE');
        const varBal = pNum(cap.variacion_balance);
        const varColor = varBal >= 0 ? '#4ade80' : '#f87171';
        const varTxt = (idx === pCapturas.length - 1) ? '(Captura inicial)' : ('Var: ' + (varBal >= 0 ? '+' : '') + '$' + varBal.toFixed(2));
        const det = cap.detalle_json || {};
        const mdItems = Array.isArray(det.me_deben) ? det.me_deben : [];
        const dbItems = Array.isArray(det.debo) ? det.debo : [];

        const mdHtml = mdItems.map(function (it) {
            const extra = it.moneda === 'USDT' ? (' (' + pNum(it.monto).toFixed(2) + ' USDT)') : '';
            return '<div class="factura-row"><span>📥 ' + pEsc(it.descripcion) + extra + '</span><b style="color:#4ade80;">$' + pNum(it.bcv).toFixed(2) + '</b></div>';
        }).join('');

        const dbHtml = dbItems.map(function (it) {
            const extra = it.moneda === 'USDT' ? (' (' + pNum(it.monto).toFixed(2) + ' USDT)') : '';
            return '<div class="factura-row"><span>📤 ' + pEsc(it.descripcion) + extra + '</span><b style="color:#f87171;">-$' + pNum(it.bcv).toFixed(2) + '</b></div>';
        }).join('');

        cont.innerHTML +=
            '<div class="deudor-item">' +
                '<div class="deudor-header" onclick="document.getElementById(\'p-cap-body-' + idx + '\').classList.toggle(\'open\')">' +
                    '<div>' +
                        '<strong style="color:#d8b4fe;">' + fechaStr + '</strong><br>' +
                        '<small style="color:#94a3b8;">Me Deben: $' + pNum(cap.total_me_deben).toFixed(2) + ' | Debo: $' + pNum(cap.total_debo).toFixed(2) + ' | Tasas: ' + pNum(cap.tasa_usdt) + '/' + pNum(cap.tasa_bcv) + '</small><br>' +
                        '<small style="color:#94a3b8;">Período → Ventas: $' + pNum(cap.ventas_periodo).toFixed(2) + ' | Ganancia: $' + pNum(cap.ganancia_periodo).toFixed(2) + ' | Gastos: $' + pNum(cap.gastos_periodo).toFixed(2) + '</small>' +
                    '</div>' +
                    '<div style="display:flex; align-items:center; gap:10px;">' +
                        '<div style="text-align:right;">' +
                            '<b style="color:#facc15; font-size:1.08rem; display:block;">Neto: $' + pNum(cap.balance_neto).toFixed(2) + ' BCV</b>' +
                            '<small style="color:' + varColor + '; font-weight:bold;">' + varTxt + ' &#9660;</small>' +
                        '</div>' +
                        '<button onclick="event.stopPropagation(); exportarCapturaPersonalExcel(' + idx + ')" style="background:#10b981; color:#052e16; padding:7px 10px; font-size:0.8rem;">📥 Excel</button>' +
                    '</div>' +
                '</div>' +
                '<div id="p-cap-body-' + idx + '" class="deudor-body">' +
                    (mdHtml || '<p style="color:#94a3b8;">Sin Me Deben.</p>') +
                    (dbHtml || '<p style="color:#94a3b8;">Sin Debo.</p>') +
                '</div>' +
            '</div>';
    });
}

window.exportarCapturaPersonalExcel = function (idx) {
    const cap = pCapturas[idx];
    if (!cap) return;
    const fechaIso = new Date(cap.fecha).toISOString().slice(0, 10);
    const det = cap.detalle_json || {};
    const md = Array.isArray(det.me_deben) ? det.me_deben : [];
    const dbList = Array.isArray(det.debo) ? det.debo : [];

    const filas = [
        ['CAPTURA BALANCE PERSONAL (BCV)', 'Fecha: ' + new Date(cap.fecha).toLocaleString('es-VE'), 'USDT: ' + pNum(cap.tasa_usdt), 'BCV: ' + pNum(cap.tasa_bcv)],
        [],
        ['Tipo', 'Descripción', 'Monto Original', 'Moneda', 'Equivalente BCV']
    ];
    md.forEach(function (it) {
        filas.push(['ME DEBEN', it.descripcion, pNum(it.monto).toFixed(2), it.moneda, pNum(it.bcv).toFixed(2)]);
    });
    dbList.forEach(function (it) {
        filas.push(['DEBO', it.descripcion, pNum(it.monto).toFixed(2), it.moneda, pNum(it.bcv).toFixed(2)]);
    });
    filas.push([]);
    filas.push(['Total Me Deben (BCV)', pNum(cap.total_me_deben).toFixed(2)]);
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
