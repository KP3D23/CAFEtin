// ==========================================
// 1. CONFIGURACIÓN
// ==========================================
const supabaseUrl = 'https://rdoecgupwqhzrxfbrbrf.supabase.co';
const supabaseKey = 'sb_publishable_UNxJedkIOD45NhRU1C2ZNA_9ehyLc5C';
const db = window.supabase.createClient(supabaseUrl, supabaseKey);

const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const navAdmin = document.getElementById('nav-admin');
const bolsasWrapper = document.getElementById('bolsas-wrapper');
const userGreeting = document.getElementById('user-greeting');

const panels = {
    dashboard: document.getElementById('panel-dashboard'),
    pos: document.getElementById('panel-pos'),
    inventario: document.getElementById('panel-inventario'),
    deudores: document.getElementById('panel-deudores'),
    pastor: document.getElementById('panel-pastor'),
    historial: document.getElementById('panel-historial')
};

let currentUser = null;
let currentRole = null;
let isSuperAdmin = false;
let deudorActualId = null;
let deudorActualNombre = null;
let deudorActualDeuda = null;

// ==========================================
// 2. AUTENTICACIÓN Y ROLES
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    const { data: { session } } = await db.auth.getSession();
    if (session) await cargarApp(session.user);
    else {
        loginScreen.style.display = 'block';
        appScreen.style.display = 'none';
    }
});

document.getElementById('btn-login').onclick = async () => {
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!email || !password) return alert('Ingresa correo y contraseña');
    try {
        const { data, error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await cargarApp(data.user);
    } catch (error) {
        alert('Error: ' + error.message);
    }
};

document.getElementById('btn-logout').onclick = async () => {
    await db.auth.signOut();
    location.reload();
};

async function cargarApp(user) {
    currentUser = user;
    loginScreen.style.display = 'none';
    appScreen.style.display = 'block';
    userGreeting.innerText = `Hola, ${user.email.split('@')[0]}`;

    try {
        const { data, error } = await db.from('roles').select('rol').eq('user_id', user.id).single();
        if (error) throw error;
        currentRole = data.rol;
        isSuperAdmin = (currentRole === 'SUPERADMIN');
        configurarVistasPorRol();
    } catch (error) {
        alert('Error de permisos: verifica que el usuario tenga un rol asignado en la tabla roles.');
    }
}

function ocultarTodosLosModulos() {
    document.body.classList.remove('personal-glass-mode');
    Object.values(panels).forEach(p => { if (p) p.style.display = 'none'; });
    if (navAdmin) navAdmin.style.display = 'none';
    if (bolsasWrapper) bolsasWrapper.style.display = 'none';
    const personalWrapper = document.getElementById('personal-wrapper');
    if (personalWrapper) personalWrapper.style.display = 'none';
    const superHub = document.getElementById('superadmin-hub');
    if (superHub) superHub.style.display = 'none';
    const btnSqlAdmin = document.getElementById('btn-sql-admin');
    if (btnSqlAdmin) btnSqlAdmin.style.display = 'none';
}

window.volverAlHubSuperAdmin = function () {
    if (!isSuperAdmin) return;
    ocultarTodosLosModulos();
    currentRole = 'SUPERADMIN';
    const superHub = document.getElementById('superadmin-hub');
    if (superHub) superHub.style.display = 'block';
    const btnHub = document.getElementById('btn-superadmin-hub');
    if (btnHub) btnHub.style.display = 'none';
    const lblEspacio = document.getElementById('header-espacio-actual');
    if (lblEspacio) lblEspacio.innerText = 'Panel Super Usuario';
};

window.seleccionarEspacioSuperAdmin = function (espacio) {
    if (!isSuperAdmin) return;
    ocultarTodosLosModulos();
    const btnHub = document.getElementById('btn-superadmin-hub');
    if (btnHub) btnHub.style.display = 'inline-flex';
    const lblEspacio = document.getElementById('header-espacio-actual');

    if (espacio === 'CAFETIN') {
        currentRole = 'ADMIN';
        if (lblEspacio) lblEspacio.innerText = '☕ Cafetín (Admin)';
        navAdmin.style.display = 'flex';
        const btnSqlAdmin = document.getElementById('btn-sql-admin');
        if (btnSqlAdmin) btnSqlAdmin.style.display = 'inline-flex';
        mostrarPanel('dashboard');
        cargarTodo();
    } else if (espacio === 'BOLSAS_VENDEDOR') {
        currentRole = 'BOLSAS_VENDEDOR';
        if (lblEspacio) lblEspacio.innerText = '🚚 Bolsas (Vendedor)';
        if (bolsasWrapper) bolsasWrapper.style.display = 'block';
        if (typeof iniciarModuloBolsas === 'function') iniciarModuloBolsas();
    } else if (espacio === 'BOLSAS_ADMIN') {
        currentRole = 'BOLSAS';
        if (lblEspacio) lblEspacio.innerText = '📦 Bolsas (Admin)';
        if (bolsasWrapper) bolsasWrapper.style.display = 'block';
        if (typeof iniciarModuloBolsas === 'function') iniciarModuloBolsas();
    } else if (espacio === 'PERSONAL') {
        currentRole = 'PERSONAL';
        document.body.classList.add('personal-glass-mode');
        if (lblEspacio) lblEspacio.innerText = '💼 Espacio Personal';
        const personalWrapper = document.getElementById('personal-wrapper');
        if (personalWrapper) personalWrapper.style.display = 'block';
        if (typeof iniciarModuloPersonal === 'function') iniciarModuloPersonal();
    }
};

function configurarVistasPorRol() {
    ocultarTodosLosModulos();
    const btnHub = document.getElementById('btn-superadmin-hub');
    if (btnHub) btnHub.style.display = 'none';
    const lblEspacio = document.getElementById('header-espacio-actual');
    if (lblEspacio) lblEspacio.innerText = '';

    if (currentRole === 'SUPERADMIN') {
        volverAlHubSuperAdmin();
        return;
    }

    const btnSqlAdmin = document.getElementById('btn-sql-admin');
    if (currentRole === 'ADMIN') {
        navAdmin.style.display = 'flex';
        if (btnSqlAdmin) btnSqlAdmin.style.display = 'inline-flex';
        mostrarPanel('dashboard');
        cargarTodo();
    } else if (currentRole === 'BOLSAS' || currentRole === 'BOLSAS_VENDEDOR') {
        if (bolsasWrapper) bolsasWrapper.style.display = 'block';
        if (typeof iniciarModuloBolsas === 'function') {
            iniciarModuloBolsas();
        }
    } else if (currentRole === 'PASTOR') {
        mostrarPanel('dashboard');
        navAdmin.style.display = 'flex';
        navAdmin.innerHTML = `
            <button onclick="mostrarPanel('dashboard')" class="btn-sec" id="btn-nav-dashboard">📊 Dashboard</button>
            <button onclick="mostrarPanel('pastor')" class="btn-sec" id="btn-nav-pastor">🙏 Fondo Pastor</button>
            <button onclick="mostrarPanel('historial')" class="btn-sec" id="btn-nav-historial">📒 Libro Mayor</button>
        `;
        cargarTodo();
    } else if (currentRole === 'PERSONAL_PEDIDOS') {
        document.body.classList.add('personal-glass-mode');
        if (lblEspacio) lblEspacio.innerText = '🖨️ Pedidos Pendientes';
        const personalWrapper = document.getElementById('personal-wrapper');
        if (personalWrapper) personalWrapper.style.display = 'block';
        if (typeof iniciarModuloPersonal === 'function') iniciarModuloPersonal();
    } else if (currentRole === 'COBRADOR') {
        mostrarPanel('deudores');
        cargarDeudores();
    }
}

window.mostrarPanel = function (panelId) {
    Object.values(panels).forEach(p => p.style.display = 'none');
    if (panels[panelId]) panels[panelId].style.display = 'block';

    document.querySelectorAll('#nav-admin .btn-sec').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.getElementById(`btn-nav-${panelId}`);
    if (activeBtn) activeBtn.classList.add('active');
};

function cargarTodo() {
    cargarDashboard();
    cargarInventario();
    cargarPOS();
    cargarHistorialPOS();
    cargarDeudores();
    cargarPastor();
    cargarHistorialGeneral();
}

// ==========================================
// 3. UTILIDADES (MODALES Y CONSOLA SQL)
// ==========================================
window.abrirModal = id => {
    document.getElementById(id).style.display = 'flex';
    if (id === 'modal-sql') {
        document.getElementById('sql-console-status').innerHTML = '';
    }
};

window.cerrarModal = id => {
    document.getElementById(id).style.display = 'none';
    const inputs = document.getElementById(id).querySelectorAll('input');
    inputs.forEach(input => input.value = '');
};

window.ejecutarSQLConsola = async () => {
    const query = document.getElementById('sql-console-input').value.trim();
    const statusEl = document.getElementById('sql-console-status');

    if (!query) {
        statusEl.innerHTML = '<span style="color:#f87171;">⚠️ Escribe o pega un código SQL primero.</span>';
        return;
    }

    if (!confirm('¿Seguro que deseas ejecutar este código SQL directamente en la base de datos?')) return;

    statusEl.innerHTML = '<span style="color:#38bdf8;">⏳ Ejecutando...</span>';

    try {
        const { data, error } = await db.rpc('ejecutar_sql_admin', { sql_query: query });
        if (error) throw error;

        statusEl.innerHTML = `<span style="color:#4ade80;">✅ ${data || 'SQL ejecutado correctamente.'}</span>`;
        document.getElementById('sql-console-input').value = '';

        if (currentRole === 'BOLSAS' && typeof cargarTodoBolsas === 'function') {
            cargarTodoBolsas();
        } else {
            cargarTodo();
        }
    } catch (e) {
        statusEl.innerHTML = `<span style="color:#f87171;">❌ Error: ${e.message}</span>`;
    }
};

// ==========================================
// 4. DASHBOARD CAFETÍN (CAJA Y EGRESOS)
// ==========================================
function round2Caf(n) {
    return Math.round(((parseFloat(n) || 0) + Number.EPSILON) * 100) / 100;
}

function escHtmlCaf(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function etiquetaBolsilloCafetin(codigo) {
    const map = {
        BANCO: 'Banco / Bs',
        EFECTIVO: 'Efectivo ($)',
        USDT_FRANCISCO: 'USDT Francisco',
        USDT_CARLOS: 'USDT Carlos',
        USDT: 'USDT',
        CREDITO: 'Crédito'
    };
    return map[codigo] || codigo || '-';
}

async function cargarDashboard() {
    try {
        const { data: caja } = await db.from('caja_principal').select('*').eq('id', 1).single();
        const banco = caja ? parseFloat(caja.banco) || 0 : 0;
        const efectivo = caja ? parseFloat(caja.efectivo) || 0 : 0;
        const usdtFrancisco = caja ? parseFloat(caja.usdt_francisco) || 0 : 0;
        const usdtCarlos = caja ? parseFloat(caja.usdt_carlos) || 0 : 0;
        const usdtLegacy = caja ? parseFloat(caja.usdt) || 0 : 0;
        const totalCaja = banco + efectivo + usdtFrancisco + usdtCarlos + usdtLegacy;

        document.getElementById('dash-banco').innerText = banco.toFixed(2);
        document.getElementById('dash-efectivo').innerText = efectivo.toFixed(2);
        const elUsdtF = document.getElementById('dash-usdt-francisco');
        const elUsdtC = document.getElementById('dash-usdt-carlos');
        if (elUsdtF) elUsdtF.innerText = usdtFrancisco.toFixed(2);
        if (elUsdtC) elUsdtC.innerText = usdtCarlos.toFixed(2);

        const elLegacyRow = document.getElementById('dash-usdt-legacy-row');
        const elLegacyVal = document.getElementById('dash-usdt');
        if (elLegacyVal) elLegacyVal.innerText = usdtLegacy.toFixed(2);
        if (elLegacyRow) elLegacyRow.style.display = usdtLegacy > 0.005 ? 'list-item' : 'none';

        document.getElementById('dash-caja').innerText = totalCaja.toFixed(2);

        const { data: deudores } = await db.from('deudores').select('deuda_acumulada');
        let totalCalle = 0;
        if (deudores) deudores.forEach(d => totalCalle += parseFloat(d.deuda_acumulada) || 0);
        document.getElementById('dash-calle').innerText = totalCalle.toFixed(2);

        document.getElementById('dash-capital').innerText = (totalCaja + totalCalle).toFixed(2);
    } catch (e) {
        console.error('Error en dashboard:', e);
    }
}

window.abrirModalEgreso = () => abrirModal('modal-egreso');

window.procesarEgreso = async () => {
    const concepto = document.getElementById('egreso-concepto').value.trim();
    let montoVal = document.getElementById('egreso-monto').value.replace(',', '.');
    const monto = round2Caf(parseFloat(montoVal));
    const bolsillo = document.getElementById('egreso-bolsillo').value;
    const colCaja = bolsillo.toLowerCase();

    if (!concepto || isNaN(monto) || monto <= 0) return alert('Datos inválidos o monto incorrecto');

    try {
        const { data: caja, error: errCaja } = await db.from('caja_principal').select('*').eq('id', 1).single();
        if (errCaja) throw errCaja;

        if (!(colCaja in caja)) {
            return alert(`Falta crear la columna "${colCaja}" en la tabla caja_principal de Supabase antes de registrar movimientos en ${etiquetaBolsilloCafetin(bolsillo)}.`);
        }

        const saldoBolsillo = parseFloat(caja[colCaja]) || 0;
        if (monto > saldoBolsillo + 0.005) return alert(`No hay suficiente dinero en ${etiquetaBolsilloCafetin(bolsillo)} (Disponible: $${saldoBolsillo.toFixed(2)})`);

        const { error: errUpd } = await db.from('caja_principal').update({ [colCaja]: round2Caf(saldoBolsillo - monto) }).eq('id', 1);
        if (errUpd) throw errUpd;

        const { error: errMov } = await db.from('movimientos_caja').insert([{
            tipo: 'EGRESO', monto, bolsillo, concepto, usuario: currentUser.email
        }]);
        if (errMov) throw errMov;

        alert('✅ Egreso registrado.');
        cerrarModal('modal-egreso');
        cargarDashboard();
        cargarHistorialGeneral();
    } catch (e) {
        alert('Error: ' + e.message);
    }
};

// ==========================================
// 5. INVENTARIO CAFETÍN (TABLA ORDENADA)
// ==========================================
let productoEditandoId = null;
let cafetinInventarioData = [];

async function cargarInventario() {
    try {
        const { data } = await db.from('inventario').select('*').order('nombre');
        cafetinInventarioData = data || [];
        renderInventarioCafetin();
    } catch (e) {
        console.error('Error inventario:', e);
    }
}

window.renderInventarioCafetin = () => {
    const tbody = document.getElementById('lista-inventario');
    if (!tbody) return;
    tbody.innerHTML = '';

    let totalInvGlobal = 0;
    cafetinInventarioData.forEach(p => {
        totalInvGlobal += (parseFloat(p.costo_compra) || 0) * (parseFloat(p.stock) || 0);
    });

    const elDashInv = document.getElementById('dash-inv');
    const elInvTotal = document.getElementById('inv-cafetin-total');
    const elInvCount = document.getElementById('inv-cafetin-count');
    if (elDashInv) elDashInv.innerText = totalInvGlobal.toFixed(2);
    if (elInvTotal) elInvTotal.innerText = totalInvGlobal.toFixed(2);
    if (elInvCount) elInvCount.innerText = cafetinInventarioData.length;

    const q = (document.getElementById('inv-cafetin-buscar')?.value || '').trim().toLowerCase();
    const orden = document.getElementById('inv-cafetin-orden')?.value || 'ALFA';

    let lista = cafetinInventarioData.filter(p => !q || (p.nombre || '').toLowerCase().includes(q));

    lista.sort((a, b) => {
        if (orden === 'STOCK_DESC') return (parseFloat(b.stock) || 0) - (parseFloat(a.stock) || 0);
        if (orden === 'STOCK_ASC') return (parseFloat(a.stock) || 0) - (parseFloat(b.stock) || 0);
        if (orden === 'PRECIO_DESC') return (parseFloat(b.precio_venta) || 0) - (parseFloat(a.precio_venta) || 0);
        return (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' });
    });

    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#94a3b8; padding:16px;">No se encontraron productos.</td></tr>';
        return;
    }

    lista.forEach(p => {
        const costo = parseFloat(p.costo_compra) || 0;
        const venta = parseFloat(p.precio_venta) || 0;
        const stock = parseInt(p.stock) || 0;
        const gan = venta - costo;
        const totalCosto = costo * stock;

        let stockColor = '#4ade80';
        if (stock <= 0) stockColor = '#f87171';
        else if (stock <= 3) stockColor = '#facc15';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong style="color:#fff;">${escHtmlCaf(p.nombre)}</strong></td>
            <td style="color:#94a3b8;">$${costo.toFixed(2)}</td>
            <td style="color:#38bdf8; font-weight:700;">$${venta.toFixed(2)}</td>
            <td style="color:${gan >= 0 ? '#4ade80' : '#f87171'}; font-weight:700;">$${gan.toFixed(2)}</td>
            <td><b style="color:${stockColor};">${stock}</b></td>
            <td style="color:#facc15; font-weight:700;">$${totalCosto.toFixed(2)}</td>
            <td><button class="btn-edit-caf-inv" style="background:#334155; color:white; padding:6px 10px; font-size:0.85rem;">✏️</button></td>
        `;
        tr.querySelector('.btn-edit-caf-inv').onclick = () => editarProducto(p.id, p.nombre, costo, venta, stock);
        tbody.appendChild(tr);
    });
};

window.cancelarEdicionProductoCafetin = () => {
    productoEditandoId = null;
    document.getElementById('inv-nombre').value = '';
    document.getElementById('inv-costo').value = '';
    document.getElementById('inv-precio').value = '';
    document.getElementById('inv-stock').value = '';
    document.getElementById('btn-guardar-inv').innerText = 'Guardar Producto';
    const btnCancel = document.getElementById('btn-cancelar-edit-inv');
    if (btnCancel) btnCancel.style.display = 'none';
};

document.getElementById('btn-guardar-inv').onclick = async () => {
    const nombre = document.getElementById('inv-nombre').value.trim();
    const costo_compra = round2Caf(parseFloat(document.getElementById('inv-costo').value.replace(',', '.')));
    const precio_venta = round2Caf(parseFloat(document.getElementById('inv-precio').value.replace(',', '.')));
    const stock = parseInt(document.getElementById('inv-stock').value);

    if (!nombre || isNaN(costo_compra) || isNaN(precio_venta) || isNaN(stock)) return alert('Llena todos los campos correctamente.');

    try {
        if (productoEditandoId) {
            await db.from('inventario').update({ nombre, costo_compra, precio_venta, stock }).eq('id', productoEditandoId);
            productoEditandoId = null;
        } else {
            const { data: ext } = await db.from('inventario').select('id').ilike('nombre', nombre).maybeSingle();
            if (ext) await db.from('inventario').update({ costo_compra, precio_venta, stock }).eq('id', ext.id);
            else await db.from('inventario').insert([{ nombre, costo_compra, precio_venta, stock }]);
        }
        cancelarEdicionProductoCafetin();
        cargarTodo();
    } catch (e) {
        alert(e.message);
    }
};

window.editarProducto = (id, nombre, costo, precio, stock) => {
    productoEditandoId = id;
    document.getElementById('inv-nombre').value = nombre;
    document.getElementById('inv-costo').value = costo;
    document.getElementById('inv-precio').value = precio;
    document.getElementById('inv-stock').value = stock;
    document.getElementById('btn-guardar-inv').innerText = 'Actualizar Producto';
    const btnCancel = document.getElementById('btn-cancelar-edit-inv');
    if (btnCancel) btnCancel.style.display = 'inline-block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

// ==========================================
// 6. POS CAFETÍN (RENOVADO CON CATÁLOGO TÁCTIL)
// ==========================================
let productosPOS = [];
let carrito = [];

async function cargarPOS() {
    try {
        const { data } = await db.from('inventario').select('*').order('nombre');
        productosPOS = (data || []).filter(p => p.stock > 0);
        renderCatalogoCafetin(productosPOS);
    } catch (e) {
        console.error(e);
    }
}

window.filtrarCatalogoCafetin = () => {
    const q = (document.getElementById('cafetin-pos-buscar').value || '').toLowerCase();
    const filtrados = productosPOS.filter(p => p.nombre.toLowerCase().includes(q));
    renderCatalogoCafetin(filtrados);
};

function renderCatalogoCafetin(lista) {
    const cont = document.getElementById('cafetin-pos-catalogo');
    if (!cont) return;
    cont.innerHTML = '';

    if (lista.length === 0) {
        cont.innerHTML = '<p style="color:#64748b; grid-column:1/-1; text-align:center;">Sin productos con stock.</p>';
        return;
    }

    lista.forEach(p => {
        const tile = document.createElement('div');
        tile.className = 'prod-tile';
        tile.innerHTML = `
            <div class="p-name">${p.nombre}</div>
            <div>
                <div class="p-price">$${parseFloat(p.precio_venta).toFixed(2)}</div>
                <div class="p-stock">Disp: ${p.stock}</div>
            </div>
        `;
        tile.onclick = () => agregarProductoCafetin(p.id);
        cont.appendChild(tile);
    });
}

function agregarProductoCafetin(pId) {
    const prod = productosPOS.find(p => p.id === pId);
    if (!prod) return;

    const enCarrito = carrito.find(item => item.id === pId);
    const cantEnCarrito = enCarrito ? enCarrito.cantidad : 0;

    if (cantEnCarrito + 1 > prod.stock) {
        return alert(`Stock insuficiente. Solo tienes ${prod.stock} disponibles.`);
    }

    if (enCarrito) {
        enCarrito.cantidad += 1;
    } else {
        carrito.push({
            id: prod.id,
            nombre: prod.nombre,
            precio: parseFloat(prod.precio_venta),
            costo: parseFloat(prod.costo_compra),
            stock: prod.stock,
            cantidad: 1
        });
    }
    actualizarCarrito();
}

window.cambiarCantidadCafetin = (index, delta) => {
    const item = carrito[index];
    if (!item) return;

    const nuevaCant = item.cantidad + delta;
    if (nuevaCant <= 0) {
        carrito.splice(index, 1);
    } else if (nuevaCant > item.stock) {
        return alert(`Solo hay ${item.stock} disponibles de ${item.nombre}.`);
    } else {
        item.cantidad = nuevaCant;
    }
    actualizarCarrito();
};

function actualizarCarrito() {
    const lista = document.getElementById('lista-carrito');
    const totalEl = document.getElementById('venta-total');

    if (carrito.length === 0) {
        lista.innerHTML = '<p style="color: #64748b; text-align: center; padding: 14px;">El carrito está vacío</p>';
        totalEl.innerText = '0.00';
        return;
    }

    lista.innerHTML = '';
    let total = 0;

    carrito.forEach((item, index) => {
        const subtotal = item.precio * item.cantidad;
        total += subtotal;
        lista.innerHTML += `
            <div class="cart-row">
                <div>
                    <strong style="color:#38bdf8;">${item.nombre}</strong><br>
                    <small style="color:#94a3b8;">$${item.precio.toFixed(2)} c/u → <b style="color:#4ade80;">$${subtotal.toFixed(2)}</b></small>
                </div>
                <div class="qty-ctrl">
                    <button class="qty-btn" onclick="cambiarCantidadCafetin(${index}, -1)">−</button>
                    <span style="min-width:24px; text-align:center; font-weight:bold;">${item.cantidad}</span>
                    <button class="qty-btn" onclick="cambiarCantidadCafetin(${index}, 1)">+</button>
                </div>
            </div>`;
    });
    totalEl.innerText = total.toFixed(2);
}

document.getElementById('btn-procesar-venta').onclick = async () => {
    if (carrito.length === 0) return alert('El carrito está vacío.');

    const cliente = document.getElementById('venta-cliente').value.trim();
    const metodo = document.getElementById('venta-metodo').value;
    const ref = document.getElementById('venta-ref').value.trim();
    const bsVal = document.getElementById('venta-bs').value.replace(',', '.');
    const bs = parseFloat(bsVal) || 0;

    if (!cliente) return alert('Por favor, ingresa el nombre del cliente o deudor.');

    let ventaTotal = 0;
    let gananciaTotal = 0;
    let descripciones = [];

    try {
        for (let item of carrito) {
            const subtotal = item.precio * item.cantidad;
            const costoTotalItem = item.costo * item.cantidad;

            ventaTotal += subtotal;
            gananciaTotal += (subtotal - costoTotalItem);
            descripciones.push(`${item.cantidad}x ${item.nombre}`);

            const { data: stockActual } = await db.from('inventario').select('stock').eq('id', item.id).single();
            if (stockActual) {
                await db.from('inventario').update({ stock: stockActual.stock - item.cantidad }).eq('id', item.id);
            }
        }

        const descripcionFinal = descripciones.join(', ');

        await db.from('ventas_registro').insert([{
            producto: descripcionFinal,
            ganancia_neta: gananciaTotal,
            cliente: cliente,
            total: ventaTotal,
            metodo_pago: metodo,
            referencia: ref || null,
            monto_bs: bs
        }]);

        if (metodo !== 'CREDITO') {
            const colCaja = metodo.toLowerCase();
            const { data: caja, error: errCaja } = await db.from('caja_principal').select('*').eq('id', 1).single();
            if (errCaja) throw errCaja;
            if (!(colCaja in caja)) {
                throw new Error(`Falta crear la columna "${colCaja}" en caja_principal de Supabase.`);
            }
            const { error: errUpd } = await db.from('caja_principal').update({
                [colCaja]: round2Caf((parseFloat(caja[colCaja]) || 0) + ventaTotal)
            }).eq('id', 1);
            if (errUpd) throw errUpd;
        } else {
            const { data: dExistente } = await db.from('deudores').select('id, deuda_acumulada').ilike('nombre', cliente).maybeSingle();
            if (dExistente) {
                await db.from('deudores').update({ deuda_acumulada: round2Caf((parseFloat(dExistente.deuda_acumulada) || 0) + ventaTotal) }).eq('id', dExistente.id);
            } else {
                await db.from('deudores').insert([{ nombre: cliente, deuda_acumulada: round2Caf(ventaTotal) }]);
            }
        }

        alert('✅ Venta procesada con éxito');

        carrito = [];
        actualizarCarrito();
        document.getElementById('venta-cliente').value = '';
        document.getElementById('venta-ref').value = '';
        document.getElementById('venta-bs').value = '';
        cargarTodo();
    } catch (e) {
        alert('Error al procesar la venta: ' + e.message);
    }
};

async function cargarHistorialPOS() {
    try {
        const { data } = await db.from('ventas_registro').select('*').order('fecha', { ascending: false }).limit(100);
        const contenedor = document.getElementById('lista-ventas-pos');
        contenedor.innerHTML = '';

        if (!data || data.length === 0) {
            contenedor.innerHTML = '<p style="color:#94a3b8;">No hay ventas registradas.</p>';
            return;
        }

        let html = '';
        let fechaActual = '';

        data.forEach(v => {
            const fechaStr = new Date(v.fecha).toLocaleDateString();
            if (fechaStr !== fechaActual) {
                html += `<h4 style="color:#facc15; border-bottom:1px solid #334155; padding-bottom:5px; margin-top:15px; margin-bottom:10px;">📅 ${fechaStr}</h4>`;
                fechaActual = fechaStr;
            }

            const colorMetodo = v.metodo_pago === 'CREDITO' ? '#f87171' : '#4ade80';
            let detallesStr = '';
            if (v.metodo_pago === 'BANCO') detallesStr = ` | Ref/Nota: ${v.referencia || '-'} | Bs: ${v.monto_bs || 0}`;

            html += `
                <div class="historial-item" style="border-left-color: ${colorMetodo};">
                    <div style="display:flex; justify-content:space-between; margin-bottom:5px;">
                        <strong style="color: #fff;">${escHtmlCaf(v.cliente || 'Cliente General')}</strong>
                        <b style="color:${colorMetodo};">$${(parseFloat(v.total) || 0).toFixed(2)}</b>
                    </div>
                    <div style="color:#cbd5e1; font-size:0.88rem;">
                        Venta: ${escHtmlCaf(v.producto)} <br>
                        <small style="color:#94a3b8;">Pago: ${escHtmlCaf(etiquetaBolsilloCafetin(v.metodo_pago))} ${detallesStr}</small>
                    </div>
                </div>
            `;
        });

        contenedor.innerHTML = html;
    } catch (e) {
        console.error('Error cargando historial pos', e);
    }
}

// ==========================================
// 7. DEUDORES, ABONOS Y COBRO WHATSAPP CAFETÍN
// ==========================================
const CAF_WA_STORAGE_KEY = 'cafetin_wa_telefonos_v1';
let cafetinDeudoresData = [];
let cafWaClienteActual = '';

function cargarAgendaWaCafetin() {
    try {
        const raw = localStorage.getItem(CAF_WA_STORAGE_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch (e) {
        return {};
    }
}

function guardarTelWaCafetin(nombre, tel) {
    const k = (nombre || '').trim().toLowerCase();
    if (!k) return;
    const ag = cargarAgendaWaCafetin();
    const limpio = (tel || '').trim();
    if (limpio) ag[k] = limpio;
    else delete ag[k];
    try {
        localStorage.setItem(CAF_WA_STORAGE_KEY, JSON.stringify(ag));
    } catch (e) {}
}

function normalizarTelVeCafetin(tel) {
    let digits = String(tel || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (digits.startsWith('0') && digits.length === 11) digits = '58' + digits.slice(1);
    else if (digits.length === 10 && (digits.startsWith('41') || digits.startsWith('42') || digits.startsWith('2'))) digits = '58' + digits;
    return digits;
}

async function cargarDeudores() {
    try {
        const [resDeud, resCred] = await Promise.all([
            db.from('deudores').select('*').order('nombre'),
            db.from('ventas_registro').select('cliente, fecha').eq('metodo_pago', 'CREDITO').order('fecha', { ascending: true })
        ]);

        const fechasPorCliente = {};
        (resCred.data || []).forEach(v => {
            const k = (v.cliente || '').trim().toLowerCase();
            const ts = v.fecha ? new Date(v.fecha).getTime() : 0;
            if (!k || !ts) return;
            if (!fechasPorCliente[k]) fechasPorCliente[k] = { min: ts, max: ts };
            else {
                if (ts < fechasPorCliente[k].min) fechasPorCliente[k].min = ts;
                if (ts > fechasPorCliente[k].max) fechasPorCliente[k].max = ts;
            }
        });

        cafetinDeudoresData = (resDeud.data || []).map(d => {
            const k = (d.nombre || '').trim().toLowerCase();
            const fallbackTs = d.updated_at || d.created_at || d.fecha ? new Date(d.updated_at || d.created_at || d.fecha).getTime() : 0;
            const infoF = fechasPorCliente[k];
            return {
                id: d.id,
                nombre: d.nombre,
                deuda: round2Caf(d.deuda_acumulada),
                fechaMin: infoF ? infoF.min : fallbackTs,
                fechaMax: infoF ? infoF.max : fallbackTs
            };
        });

        renderDeudoresCafetin();
    } catch (e) {
        console.error('Error cargando deudores:', e);
    }
}

window.renderDeudoresCafetin = () => {
    const lista = document.getElementById('lista-deudores');
    if (!lista) return;
    lista.innerHTML = '';

    const q = (document.getElementById('deudores-cafetin-buscar')?.value || '').trim().toLowerCase();
    const orden = document.getElementById('deudores-cafetin-orden')?.value || 'ALFA';

    let items = cafetinDeudoresData.filter(d => !q || (d.nombre || '').toLowerCase().includes(q));

    if (items.length === 0) {
        lista.innerHTML = '<li class="historial-item" style="color:#94a3b8; text-align:center;">No hay deudores para mostrar.</li>';
        return;
    }

    items.sort((a, b) => {
        if (orden === 'MONTO_DESC') return b.deuda - a.deuda;
        if (orden === 'MONTO_ASC') return a.deuda - b.deuda;
        if (orden === 'FECHA_ASC') return (a.fechaMin || Number.MAX_SAFE_INTEGER) - (b.fechaMin || Number.MAX_SAFE_INTEGER);
        if (orden === 'FECHA_DESC') return (b.fechaMax || 0) - (a.fechaMax || 0);
        return (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' });
    });

    items.forEach(d => {
        const fechaTxt = d.fechaMax
            ? `<small style="display:block; color:#94a3b8; font-size:0.78rem;">Últ. crédito: ${new Date(d.fechaMax).toLocaleDateString('es-VE')}</small>`
            : '';

        const li = document.createElement('li');
        li.className = 'historial-item';
        li.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;';
        li.innerHTML = `
            <div>
                <strong style="color: #f87171; font-size:1.05rem;">${escHtmlCaf(d.nombre)}</strong><br>
                Deuda: <b style="color:#fff;">$${d.deuda.toFixed(2)}</b>
                ${fechaTxt}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button class="btn-caf-wa" style="background:#22c55e; color:#052e16; padding:9px 12px; font-size:0.88rem;">💬 Cobrar</button>
                <button class="btn-caf-abonar" style="background:#38bdf8; color:#0f172a; padding:9px 14px; font-size:0.88rem;">Abonar</button>
            </div>
        `;
        li.querySelector('.btn-caf-wa').onclick = () => abrirWhatsAppCafetin(d.nombre, d.deuda);
        li.querySelector('.btn-caf-abonar').onclick = () => prepararAbono(d.id, d.nombre, d.deuda);
        lista.appendChild(li);
    });
};

window.abrirWhatsAppCafetin = (nombre, deuda) => {
    cafWaClienteActual = nombre;
    const agenda = cargarAgendaWaCafetin();
    const tel = agenda[(nombre || '').trim().toLowerCase()] || '';
    document.getElementById('caf-wa-nombre').innerText = nombre;
    document.getElementById('caf-wa-telefono').value = tel;
    document.getElementById('caf-wa-mensaje').value = `Buen día hermano, le recordamos su cuenta pendiente de $${parseFloat(deuda).toFixed(2)} en el cafetín CDO`;
    abrirModal('modal-wa-cafetin');
};

window.enviarWhatsAppCafetin = () => {
    const tel = document.getElementById('caf-wa-telefono').value.trim();
    const msg = document.getElementById('caf-wa-mensaje').value.trim();
    if (!msg) return alert('El mensaje está vacío.');
    if (tel) guardarTelWaCafetin(cafWaClienteActual, tel);
    const num = normalizarTelVeCafetin(tel);
    const url = num
        ? `https://wa.me/${num}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener');
};

window.copiarMensajeWhatsAppCafetin = async () => {
    const tel = document.getElementById('caf-wa-telefono').value.trim();
    if (tel) guardarTelWaCafetin(cafWaClienteActual, tel);
    const msg = document.getElementById('caf-wa-mensaje').value.trim();
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(msg);
        } else {
            const ta = document.createElement('textarea');
            ta.value = msg;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
        }
        alert('Mensaje de cobro copiado.');
    } catch (e) {
        alert('No se pudo copiar automáticamente.');
    }
};

window.prepararAbono = (id, nombre, deuda) => {
    deudorActualId = id;
    deudorActualNombre = nombre;
    deudorActualDeuda = round2Caf(deuda);
    document.getElementById('abono-nombre-lbl').innerText = nombre;
    abrirModal('modal-abono');
};

window.procesarAbonoDeudor = async () => {
    let montoVal = document.getElementById('abono-monto').value.replace(',', '.');
    const monto = round2Caf(parseFloat(montoVal));
    const metodo = document.getElementById('abono-metodo').value;
    const colCaja = metodo.toLowerCase();
    const ref = document.getElementById('abono-ref').value || '-';
    const bsVal = document.getElementById('abono-bs').value.replace(',', '.');
    const bs = parseFloat(bsVal) || 0;

    if (isNaN(monto) || monto <= 0) return alert('Monto inválido.');
    if (monto > deudorActualDeuda + 0.005) return alert(`No puedes abonar más de lo que debe ($${deudorActualDeuda.toFixed(2)}).`);

    try {
        const { data: caja, error: errCaja } = await db.from('caja_principal').select('*').eq('id', 1).single();
        if (errCaja) throw errCaja;
        if (!(colCaja in caja)) {
            return alert(`Falta crear la columna "${colCaja}" en caja_principal de Supabase antes de abonar en ${etiquetaBolsilloCafetin(metodo)}.`);
        }

        const nuevaDeuda = round2Caf(deudorActualDeuda - monto);

        if (nuevaDeuda <= 0.005) await db.from('deudores').delete().eq('id', deudorActualId);
        else await db.from('deudores').update({ deuda_acumulada: nuevaDeuda }).eq('id', deudorActualId);

        const { error: errUpd } = await db.from('caja_principal').update({
            [colCaja]: round2Caf((parseFloat(caja[colCaja]) || 0) + monto)
        }).eq('id', 1);
        if (errUpd) throw errUpd;

        const userEmail = currentUser && currentUser.email ? currentUser.email : 'Usuario';
        await db.from('historial_deudores').insert([{
            deudor_nombre: deudorActualNombre,
            monto: monto,
            metodo_pago: metodo,
            referencia: ref,
            monto_bs: bs,
            usuario: userEmail
        }]);

        alert('✅ Abono registrado correctamente');
        cerrarModal('modal-abono');
        cargarTodo();
    } catch (e) {
        alert('Error guardando abono: ' + e.message);
    }
};

// ==========================================
// 8. PASTOR (CIERRES CON VENTA TOTAL Y 2 DECIMALES)
// ==========================================
async function cargarPastor() {
    try {
        const [resCuenta, resCierres, resHist, resVentas] = await Promise.all([
            db.from('cuenta_pastor').select('saldo_acumulado').eq('id', 1).single(),
            db.from('cierres_semanales').select('*').order('fecha', { ascending: false }),
            db.from('historial_pastor').select('*').order('fecha', { ascending: false }),
            db.from('ventas_registro').select('fecha, total, ganancia_neta, cerrado')
        ]);

        const c = resCuenta.data;
        document.getElementById('saldo-pastor').innerText = c ? (parseFloat(c.saldo_acumulado) || 0).toFixed(2) : '0.00';

        const todasVentas = resVentas.data || [];
        let cursoVentas = 0;
        let cursoGanancia = 0;
        todasVentas.forEach(v => {
            if (!v.cerrado) {
                cursoVentas += parseFloat(v.total) || 0;
                cursoGanancia += parseFloat(v.ganancia_neta) || 0;
            }
        });
        const elCV = document.getElementById('pastor-curso-ventas');
        const elCG = document.getElementById('pastor-curso-ganancia');
        const elC25 = document.getElementById('pastor-curso-25');
        if (elCV) elCV.innerText = round2Caf(cursoVentas).toFixed(2);
        if (elCG) elCG.innerText = round2Caf(cursoGanancia).toFixed(2);
        if (elC25) elC25.innerText = round2Caf(cursoGanancia * 0.25).toFixed(2);

        const cierres = resCierres.data || [];
        const lc = document.getElementById('lista-cierres-pastor');
        lc.innerHTML = '';

        if (cierres.length === 0) {
            lc.innerHTML = '<li class="historial-item" style="color:#94a3b8; text-align:center;">No hay cierres semanales registrados.</li>';
        } else {
            cierres.forEach((cierre, idx) => {
                const fechaCierre = new Date(cierre.fecha);
                const fechaAnterior = (idx + 1 < cierres.length) ? new Date(cierres[idx + 1].fecha) : new Date(0);
                const ganTotal = round2Caf(cierre.ganancia_total);
                const porcion = round2Caf(cierre.porcion_pastor);

                let ventaTotal = null;
                if (cierre.venta_total !== undefined && cierre.venta_total !== null && !isNaN(parseFloat(cierre.venta_total))) {
                    ventaTotal = round2Caf(cierre.venta_total);
                } else {
                    let suma = 0;
                    todasVentas.forEach(v => {
                        const fv = new Date(v.fecha);
                        if (fv > fechaAnterior && fv <= fechaCierre) {
                            suma += parseFloat(v.total) || 0;
                        }
                    });
                    ventaTotal = round2Caf(suma);
                }

                lc.innerHTML += `
                    <li class="historial-item" style="border-left-color: #38bdf8;">
                        <b>${fechaCierre.toLocaleDateString('es-VE')}</b>
                        <div style="margin-top:4px; display:flex; gap:10px; flex-wrap:wrap; font-size:0.92rem;">
                            <span>Venta Total: <b style="color:#38bdf8;">$${ventaTotal.toFixed(2)}</b></span>
                            <span>| Ganancia Neta: <b style="color:#4ade80;">$${ganTotal.toFixed(2)}</b></span>
                            <span>| <b>25% Pastor: <span style="color:#facc15;">$${porcion.toFixed(2)}</span></b></span>
                        </div>
                    </li>`;
            });
        }

        const hist = resHist.data || [];
        const lh = document.getElementById('lista-historial-pastor');
        lh.innerHTML = '';
        if (hist.length === 0) {
            lh.innerHTML = '<li class="historial-item" style="color:#94a3b8; text-align:center;">No hay liquidaciones registradas.</li>';
        } else {
            hist.forEach(h => {
                const usuarioStr = h.usuario ? h.usuario.split('@')[0] : 'Desconocido';
                const montoFmt = round2Caf(h.monto).toFixed(2);
                lh.innerHTML += `
                    <li class="historial-item" style="border-left-color: #f87171;">
                        <span style="color:#94a3b8; font-size:0.8rem;">${new Date(h.fecha).toLocaleString('es-VE')}</span><br>
                        Retiro/Pago: <b style="color:#f87171;">-$${montoFmt}</b> <br> <small>Registrado por: ${escHtmlCaf(usuarioStr)}</small>
                    </li>`;
            });
        }
    } catch (e) {
        console.error('Error cargando pastor', e);
    }
}

window.cerrarSemana = async () => {
    if (!confirm('¿Seguro que deseas calcular el 25% de todas las ventas pendientes desde el último cierre?')) return;
    try {
        const { data: ventas } = await db.from('ventas_registro').select('total, ganancia_neta').eq('cerrado', false);
        if (!ventas || ventas.length === 0) return alert('No hay ventas nuevas registradas desde el último cierre.');

        let ventaTotal = 0;
        let gananciaTotal = 0;
        ventas.forEach(v => {
            ventaTotal += parseFloat(v.total) || 0;
            gananciaTotal += parseFloat(v.ganancia_neta) || 0;
        });
        ventaTotal = round2Caf(ventaTotal);
        gananciaTotal = round2Caf(gananciaTotal);
        const porcion = round2Caf(gananciaTotal * 0.25);

        const { data: fondo } = await db.from('cuenta_pastor').select('saldo_acumulado').eq('id', 1).single();
        await db.from('cuenta_pastor').update({ saldo_acumulado: round2Caf((parseFloat(fondo.saldo_acumulado) || 0) + porcion) }).eq('id', 1);

        await db.from('ventas_registro').update({ cerrado: true }).eq('cerrado', false);

        const resIns = await db.from('cierres_semanales').insert([{
            venta_total: ventaTotal,
            ganancia_total: gananciaTotal,
            porcion_pastor: porcion
        }]);
        if (resIns.error) {
            const msg = String(resIns.error.message || '');
            if (resIns.error.code === 'PGRST204' || msg.toLowerCase().includes('venta_total')) {
                const resFallback = await db.from('cierres_semanales').insert([{
                    ganancia_total: gananciaTotal,
                    porcion_pastor: porcion
                }]);
                if (resFallback.error) throw resFallback.error;
            } else {
                throw resIns.error;
            }
        }

        alert(`✅ Semana cerrada exitosamente.\nVenta Total: $${ventaTotal.toFixed(2)}\nGanancia Neta: $${gananciaTotal.toFixed(2)}\n25% agregado al Pastor: $${porcion.toFixed(2)}`);
        cargarPastor();
    } catch (e) {
        alert(e.message);
    }
};

window.abrirModalLiquidacion = async () => {
    const { data: c } = await db.from('cuenta_pastor').select('saldo_acumulado').eq('id', 1).single();
    const saldo = round2Caf(c ? c.saldo_acumulado : 0);

    let montoVal = prompt(`Saldo actual del Pastor: $${saldo.toFixed(2)}\n¿Cuánto dinero se le va a abonar/entregar al pastor?`);
    if (!montoVal) return;
    montoVal = montoVal.replace(',', '.');
    const monto = round2Caf(parseFloat(montoVal));

    if (isNaN(monto) || monto <= 0) return alert('Monto inválido.');
    if (monto > saldo + 0.005) return alert('No puedes retirar más de lo que tiene acumulado.');

    try {
        const userEmail = currentUser && currentUser.email ? currentUser.email : 'Usuario';
        await db.from('cuenta_pastor').update({ saldo_acumulado: round2Caf(saldo - monto) }).eq('id', 1);
        await db.from('historial_pastor').insert([{ monto: monto, concepto: 'Liquidación de porcentaje', usuario: userEmail }]);
        alert('✅ Pago al pastor registrado.');
        cargarPastor();
    } catch (e) {
        alert(e.message);
    }
};

// ==========================================
// 9. LIBRO MAYOR CAFETÍN (FILTROS, RESUMEN Y EXCEL)
// ==========================================
let cafetinMovimientosData = [];

async function cargarHistorialGeneral() {
    try {
        const [{ data: abonos }, { data: egresos }] = await Promise.all([
            db.from('historial_deudores').select('*'),
            db.from('movimientos_caja').select('*')
        ]);

        const movimientos = [];

        if (abonos) {
            abonos.forEach(a => {
                const metodoLbl = etiquetaBolsilloCafetin(a.metodo_pago);
                const det = a.metodo_pago === 'BANCO'
                    ? `${metodoLbl} | Ref: ${a.referencia || '-'} | Bs: ${a.monto_bs || 0}`
                    : metodoLbl;
                movimientos.push({
                    fecha: new Date(a.fecha),
                    monto: round2Caf(a.monto),
                    tipo: 'INGRESO',
                    descripcion: `Abono de Deuda - ${a.deudor_nombre}`,
                    detalles: det,
                    usuario: a.usuario || 'Desconocido'
                });
            });
        }

        if (egresos) {
            egresos.forEach(e => {
                movimientos.push({
                    fecha: new Date(e.fecha),
                    monto: round2Caf(e.monto),
                    tipo: 'EGRESO',
                    descripcion: `Egreso de Caja (${etiquetaBolsilloCafetin(e.bolsillo)}) - ${e.concepto}`,
                    detalles: 'Salida de dinero registrada',
                    usuario: e.usuario || 'Desconocido'
                });
            });
        }

        movimientos.sort((a, b) => b.fecha - a.fecha);
        cafetinMovimientosData = movimientos;
        renderHistorialGeneralCafetin();
    } catch (e) {
        console.error('Error cargando historial general', e);
    }
}

function obtenerHistorialCafetinFiltrado() {
    const q = (document.getElementById('hist-cafetin-buscar')?.value || '').trim().toLowerCase();
    const tipo = document.getElementById('hist-cafetin-tipo')?.value || 'TODOS';
    const periodo = document.getElementById('hist-cafetin-periodo')?.value || '30';

    let fechaCorte = null;
    if (periodo === '7' || periodo === '30') {
        fechaCorte = new Date();
        fechaCorte.setDate(fechaCorte.getDate() - parseInt(periodo));
    }

    return cafetinMovimientosData.filter(m => {
        if (tipo !== 'TODOS' && m.tipo !== tipo) return false;
        if (fechaCorte && m.fecha < fechaCorte) return false;
        if (!q) return true;
        return (m.descripcion || '').toLowerCase().includes(q)
            || (m.detalles || '').toLowerCase().includes(q)
            || (m.usuario || '').toLowerCase().includes(q);
    });
}

window.renderHistorialGeneralCafetin = () => {
    const lista = document.getElementById('lista-historial-general');
    if (!lista) return;
    lista.innerHTML = '';

    const filtrados = obtenerHistorialCafetinFiltrado();

    let totIng = 0;
    let totEgr = 0;
    filtrados.forEach(m => {
        if (m.tipo === 'INGRESO') totIng += m.monto;
        else totEgr += m.monto;
    });

    const elIng = document.getElementById('hist-cafetin-tot-ing');
    const elEgr = document.getElementById('hist-cafetin-tot-egr');
    const elCnt = document.getElementById('hist-cafetin-count');
    if (elIng) elIng.innerText = round2Caf(totIng).toFixed(2);
    if (elEgr) elEgr.innerText = round2Caf(totEgr).toFixed(2);
    if (elCnt) elCnt.innerText = filtrados.length;

    if (filtrados.length === 0) {
        lista.innerHTML = '<li class="historial-item" style="color:#94a3b8; text-align:center;">No hay movimientos para ese filtro.</li>';
        return;
    }

    filtrados.slice(0, 150).forEach(m => {
        const esIngreso = m.tipo === 'INGRESO';
        const color = esIngreso ? '#4ade80' : '#f87171';
        const signo = esIngreso ? '+' : '-';
        const usuarioStr = m.usuario ? m.usuario.split('@')[0] : 'Desconocido';

        lista.innerHTML += `
            <li class="historial-item" style="border-left-color: ${color};">
                <div style="display:flex; justify-content:space-between; margin-bottom:5px;">
                    <span style="color:#94a3b8; font-size:0.8rem;">${m.fecha.toLocaleString('es-VE')}</span>
                    <b style="color:${color};">${signo}$${m.monto.toFixed(2)}</b>
                </div>
                <div style="color:#fff; font-size:1rem; margin-bottom: 5px;">${escHtmlCaf(m.descripcion)}</div>
                <div style="color:#cbd5e1; font-size:0.85rem;">${escHtmlCaf(m.detalles)}<br><small style="color:#64748b;">Operado por: ${escHtmlCaf(usuarioStr)}</small></div>
            </li>`;
    });
};

window.exportarLibroMayorCafetinExcel = () => {
    const filtrados = obtenerHistorialCafetinFiltrado();
    if (filtrados.length === 0) return alert('No hay registros para exportar.');

    const csvCellCaf = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const filas = [
        ['LIBRO MAYOR CAFETIN'],
        [],
        ['Fecha', 'Tipo', 'Monto ($)', 'Descripción', 'Detalles', 'Usuario']
    ];
    filtrados.forEach(m => {
        filas.push([
            m.fecha.toLocaleString('es-VE'),
            m.tipo,
            (m.tipo === 'EGRESO' ? '-' : '') + m.monto.toFixed(2),
            m.descripcion,
            m.detalles,
            m.usuario
        ]);
    });

    const contenido = '\uFEFF' + filas.map(r => r.map(csvCellCaf).join(';')).join('\r\n');
    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Libro_Mayor_Cafetin_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};
