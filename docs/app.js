import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const sb = createClient(window.CONFIG.SUPABASE_URL, window.CONFIG.SUPABASE_ANON_KEY);
const $app = document.getElementById('app');
const DOMINIO_CORREO = 'usuarios.motopiloto.app'; // el teléfono se usa como usuario

const st = { perfil: null, ajustes: null, zonas: [], timer: null, firma: '', pestana: 'carreras', vistas: new Set() };

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pesos = (n) => '$' + Number(n || 0).toLocaleString('es-CO');
const hora = (t) => t ? new Date(t).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '';
const soloDigitos = (s) => String(s || '').replace(/\D/g, '');
const correoDe = (tel) => `${tel}@${DOMINIO_CORREO}`;
const wa = (tel, txt) => `https://wa.me/57${soloDigitos(tel)}?text=${encodeURIComponent(txt)}`;
const ESTADOS = { buscando: 'Buscando conductor', aceptada: 'Conductor asignado', en_camino: 'En camino', terminada: 'Terminada', cancelada: 'Cancelada' };

function aviso(msg, error = false) {
  const el = document.getElementById('aviso');
  el.textContent = msg; el.className = 'aviso' + (error ? ' error' : ''); el.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => (el.hidden = true), 3500);
}
function errorTexto(e) {
  const m = e?.message || String(e);
  if (m.includes('Invalid login')) return 'Teléfono o PIN incorrectos';
  if (m.includes('already registered')) return 'Ese teléfono ya está registrado. Inicia sesión.';
  if (m.includes('Password should be')) return 'El PIN debe tener al menos 6 dígitos';
  return m;
}
async function rpc(nombre, args) {
  const { error } = await sb.rpc(nombre, args);
  if (error) { aviso(errorTexto(error), true); return false; }
  return true;
}
function bip() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    const ctx = new AudioContext(); const o = ctx.createOscillator();
    o.connect(ctx.destination); o.frequency.value = 880; o.start(); o.stop(ctx.currentTime + 0.3);
  } catch { /* sin sonido */ }
}
function sondear(fn, ms = 4000) {
  clearInterval(st.timer);
  st.firma = '';
  fn();
  st.timer = setInterval(fn, ms);
}

// ---------- arranque ----------
async function iniciar() {
  document.getElementById('btn-salir').onclick = async () => { clearInterval(st.timer); await sb.auth.signOut(); location.reload(); };
  const { data } = await sb.auth.getSession();
  if (!data.session) return vistaEntrar();
  await cargarBase();
}

async function cargarBase() {
  const uid = (await sb.auth.getUser()).data.user?.id;
  const [p, a, z] = await Promise.all([
    sb.from('perfiles').select('*').eq('id', uid).single(),
    sb.from('ajustes').select('*').eq('id', 1).single(),
    sb.from('zonas').select('*').order('precio'),
  ]);
  if (p.error) { aviso('No se pudo cargar tu perfil', true); return vistaEntrar(); }
  st.perfil = p.data; st.ajustes = a.data; st.zonas = z.data || [];
  const n = st.ajustes?.nombre_app;
  document.title = n && n !== 'MotoPiloto' ? n : 'Motorratón Santa Elena';
  document.getElementById('btn-salir').hidden = false;
  if (st.perfil.rol === 'admin') return vistaAdmin();
  if (st.perfil.rol === 'conductor') return vistaConductor();
  return vistaCliente();
}

// ---------- entrar / registrarse ----------
function vistaEntrar(modo = 'entrar') {
  const reg = modo === 'registro';
  $app.innerHTML = `
    <section class="portada">
      <img src="logo.svg" alt="Ratón en moto, logo de Motorratón" width="220" height="220">
      <h1>Motorratón</h1>
      <span class="lugar">Santa Elena</span>
      <p>Pide tu moto y llega rápido a donde vayas en el pueblo y las veredas.</p>
    </section>
    <div class="ventajas">
      <div><b>Rápido</b>conductores cerca</div>
      <div><b>Precio fijo</b>sin sorpresas</div>
      <div><b>Efectivo</b>o Nequi</div>
    </div>
    <div class="tarjeta destacada">
      <h2>${reg ? 'Crear cuenta' : 'Entrar'}</h2>
      <form id="f">
        ${reg ? `<label>Tu nombre</label><input name="nombre" required maxlength="60" autocomplete="name">` : ''}
        <label>Celular</label><input name="tel" inputmode="numeric" required placeholder="3001234567" maxlength="10">
        <label>PIN (6 dígitos)</label><input name="pin" type="password" inputmode="numeric" required minlength="6" maxlength="6">
        ${reg ? `
          <label>¿Cómo vas a usar la app?</label>
          <div class="opciones">
            <label><input type="radio" name="rol" value="cliente" checked> Pedir carreras</label>
            <label><input type="radio" name="rol" value="conductor"> Soy conductor</label>
          </div>
          <div id="placa" hidden><label>Placa de la moto</label><input name="placa" maxlength="8" style="text-transform:uppercase"></div>` : ''}
        <button class="btn">${reg ? 'Crear cuenta' : 'Entrar'}</button>
      </form>
      <p class="centro"><button class="enlace" id="cambiar">${reg ? 'Ya tengo cuenta' : 'No tengo cuenta, registrarme'}</button></p>
    </div>`;
  document.getElementById('cambiar').onclick = () => vistaEntrar(reg ? 'entrar' : 'registro');
  const f = document.getElementById('f');
  if (reg) f.querySelectorAll('[name=rol]').forEach((r) => (r.onchange = () => (document.getElementById('placa').hidden = f.rol.value !== 'conductor')));
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const tel = soloDigitos(f.tel.value), pin = soloDigitos(f.pin.value);
    if (tel.length !== 10) return aviso('El celular debe tener 10 dígitos', true);
    if (pin.length !== 6) return aviso('El PIN debe tener 6 dígitos', true);
    const btn = f.querySelector('button.btn'); btn.disabled = true;
    let r;
    if (reg) {
      if (f.rol.value === 'conductor' && !f.placa.value.trim()) { btn.disabled = false; return aviso('Escribe la placa de tu moto', true); }
      r = await sb.auth.signUp({ email: correoDe(tel), password: pin, options: { data: { nombre: f.nombre.value.trim(), telefono: tel, rol: f.rol.value, placa: f.placa?.value || '' } } });
      if (!r.error && !r.data.session) r = await sb.auth.signInWithPassword({ email: correoDe(tel), password: pin });
    } else {
      r = await sb.auth.signInWithPassword({ email: correoDe(tel), password: pin });
    }
    btn.disabled = false;
    if (r.error) return aviso(errorTexto(r.error), true);
    await cargarBase();
  };
}

// ---------- cliente ----------
const SEL_CARRERA = '*, conductor:perfiles!carreras_conductor_id_fkey(nombre,telefono,placa), cliente:perfiles!carreras_cliente_id_fkey(nombre,telefono)';

function vistaCliente() {
  sondear(async () => {
    const { data } = await sb.from('carreras').select(SEL_CARRERA).eq('cliente_id', st.perfil.id).order('creada', { ascending: false }).limit(5);
    const lista = data || [];
    const activa = lista.find((c) => ['buscando', 'aceptada', 'en_camino'].includes(c.estado));
    const firma = JSON.stringify(activa || null) + lista.length + (lista[0]?.estado || '');
    if (firma === st.firma) return;
    const antes = st.firma; st.firma = firma;
    if (antes && activa?.estado === 'aceptada' && !antes.includes('"aceptada"')) bip();
    activa ? pintarCarreraCliente(activa) : pintarFormularioCliente(lista);
  });
}

function pintarFormularioCliente(historial) {
  const zonas = st.zonas.filter((z) => z.activa);
  $app.innerHTML = `
    <h2>Hola, ${esc(st.perfil.nombre.split(' ')[0])}. ¿A dónde vas?</h2>
    <form id="f" class="tarjeta destacada">
      <label style="margin-top:0">¿Dónde te recogemos?</label>
      <textarea name="recogida" required maxlength="200" placeholder="Ej: frente a la iglesia, casa de rejas verdes"></textarea>
      <label>¿A dónde vas?</label>
      <select name="zona" required>${zonas.map((z) => `<option value="${z.id}">${esc(z.nombre)} · ${pesos(z.precio)}</option>`).join('')}</select>
      <label>Dirección o referencia del destino (opcional)</label>
      <input name="nota" maxlength="200" placeholder="Ej: la escuela, finca El Paraíso">
      <label>¿Cómo pagas?</label>
      <div class="opciones">
        <label><input type="radio" name="metodo" value="efectivo" checked> Efectivo</label>
        <label><input type="radio" name="metodo" value="nequi"> Nequi</label>
      </div>
      <div class="caja-precio"><span><b>Precio</b><br><span class="muted">fijo por zona</span></span><span class="precio" id="precio"></span></div>
      <button class="btn cta">Pedir moto</button>
    </form>
    ${historial.length ? `<h3>Tus últimas carreras</h3>${historial.map((c) => `
      <div class="tarjeta"><div class="fila"><span>${esc(c.destino)}</span><span class="num">${pesos(c.precio)}</span></div>
      <span class="muted">${hora(c.creada)} · ${ESTADOS[c.estado]} · ${c.metodo === 'nequi' ? 'Nequi' : 'Efectivo'}</span></div>`).join('')}` : ''}`;
  const f = document.getElementById('f');
  const precio = () => (document.getElementById('precio').textContent = pesos(st.zonas.find((z) => z.id == f.zona.value)?.precio));
  f.zona.onchange = precio; precio();
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    f.querySelector('button').disabled = true;
    const ok = await rpc('pedir_carrera', { p_recogida: f.recogida.value, p_zona: Number(f.zona.value), p_metodo: f.metodo.value, p_nota: f.nota.value });
    if (ok) { aviso('Carrera pedida. Buscando conductor…'); vistaCliente(); } else f.querySelector('button').disabled = false;
  };
}

function pintarCarreraCliente(c) {
  const a = st.ajustes || {};
  const cond = c.conductor;
  $app.innerHTML = `
    <div class="tarjeta destacada">
      <span class="chip ${c.estado === 'buscando' ? 'amarillo pulso' : ''}">${ESTADOS[c.estado]}</span>
      <h2>${esc(c.destino)}</h2>
      <p class="muted">Recogida: ${esc(c.recogida)}${c.nota ? `<br>Destino: ${esc(c.nota)}` : ''}</p>
      <p><span class="precio">${pesos(c.precio)}</span> · ${c.metodo === 'nequi' ? 'Nequi' : 'Efectivo'}</p>
      ${c.estado === 'buscando' ? `<div class="buscando"><img src="logo.svg" alt=""><p class="muted">Avisamos a los conductores en línea. Espera un momento…</p></div>` : ''}
      ${cond ? `
        <h3>Tu conductor</h3>
        <div class="conductor"><div class="avatar">${esc((cond.nombre || '?').trim()[0].toUpperCase())}</div>
          <div><strong>${esc(cond.nombre)}</strong><br><span class="placa">${esc(cond.placa || '—')}</span></div></div>
        <div class="fila" style="margin-top:10px">
          <a class="btn-chico" href="tel:${esc(soloDigitos(cond.telefono))}">Llamar</a>
          <a class="btn-chico wa" target="_blank" rel="noopener" href="${esc(wa(cond.telefono, 'Hola, soy ' + st.perfil.nombre + ', te pedí la carrera.'))}">WhatsApp</a>
        </div>` : ''}
      ${c.metodo === 'nequi' ? `
        <h3>Pago por Nequi</h3>
        ${c.pago_confirmado ? '<p><span class="chip">Pago recibido</span></p>' : c.cliente_dice_pago
          ? '<p class="muted">Marcaste que ya pagaste. Lo estamos verificando.</p>'
          : `<p>Envía <strong>${pesos(c.precio)}</strong> al Nequi <strong>${esc(a.nequi_numero || '(pendiente)')}</strong>${a.nequi_titular ? ` a nombre de ${esc(a.nequi_titular)}` : ''}.</p>
             <button class="btn sec" id="pague">Ya pagué</button>`}` : ''}
      ${['buscando', 'aceptada'].includes(c.estado) ? '<button class="btn peligro" id="cancelar">Cancelar carrera</button>' : ''}
    </div>`;
  document.getElementById('pague')?.addEventListener('click', async () => { if (await rpc('marcar_pagado_nequi', { p_id: c.id })) { aviso('Gracias, lo verificamos.'); vistaCliente(); } });
  document.getElementById('cancelar')?.addEventListener('click', async () => {
    if (!confirm('¿Cancelar la carrera?')) return;
    if (await rpc('avanzar_carrera', { p_id: c.id, p_estado: 'cancelada' })) vistaCliente();
  });
}

// ---------- conductor ----------
function vistaConductor() {
  sondear(async () => {
    const yo = (await sb.from('perfiles').select('*').eq('id', st.perfil.id).single()).data || st.perfil;
    st.perfil = yo;
    if (!yo.activo) {
      const f = 'inactivo';
      if (st.firma !== f) { st.firma = f; $app.innerHTML = `<div class="tarjeta"><h2>Cuenta en revisión</h2><p>Hola ${esc(yo.nombre)}. El administrador debe aprobar tu cuenta antes de que puedas recibir carreras. Esta pantalla se actualiza sola.</p></div>`; }
      return;
    }
    const [mias, libres, saldo] = await Promise.all([
      sb.from('carreras').select(SEL_CARRERA).eq('conductor_id', yo.id).in('estado', ['aceptada', 'en_camino']).limit(1),
      yo.en_linea ? sb.from('carreras').select('*').eq('estado', 'buscando').order('creada') : Promise.resolve({ data: [] }),
      sb.from('saldos_conductores').select('*').eq('conductor_id', yo.id).maybeSingle(),
    ]);
    const actual = mias.data?.[0], lista = libres.data || [];
    const firma = JSON.stringify([yo.en_linea, actual, lista.map((c) => c.id), saldo.data?.saldo, saldo.data?.carreras]);
    if (firma === st.firma) return;
    const idsAntes = st.vistas; const nuevas = lista.filter((c) => !idsAntes.has(c.id));
    if (nuevas.length && st.firma) bip();
    lista.forEach((c) => st.vistas.add(c.id));
    st.firma = firma;
    pintarConductor(yo, actual, lista, saldo.data);
  });
}

function pintarConductor(yo, actual, lista, saldo) {
  const s = saldo?.saldo || 0;
  $app.innerHTML = `
    <div class="tarjeta interruptor ${yo.en_linea ? 'on' : ''}">
      <div><strong>${yo.en_linea ? 'En línea' : 'Fuera de línea'}</strong><br><span class="muted">${yo.en_linea ? 'Recibes solicitudes' : 'No recibes solicitudes'}</span></div>
      <button class="btn-chico ${yo.en_linea ? 'sec' : ''}" id="linea">${yo.en_linea ? 'Desconectarme' : 'Conectarme'}</button>
    </div>
    ${actual ? `
      <div class="tarjeta destacada">
        <span class="chip">${ESTADOS[actual.estado]}</span>
        <h2>${esc(actual.destino)} · ${pesos(actual.precio)}</h2>
        <p>Recoger en: <strong>${esc(actual.recogida)}</strong>${actual.nota ? `<br>Destino: ${esc(actual.nota)}` : ''}</p>
        <p>Cliente: <strong>${esc(actual.cliente?.nombre || '')}</strong><br>
          Pago: <strong>${actual.metodo === 'nequi' ? 'Nequi (no le cobres en efectivo)' : 'Efectivo, cóbrale ' + pesos(actual.precio)}</strong></p>
        <div class="fila">
          <a class="btn-chico" href="tel:${esc(soloDigitos(actual.cliente?.telefono))}">Llamar</a>
          <a class="btn-chico wa" target="_blank" rel="noopener" href="${esc(wa(actual.cliente?.telefono, 'Hola, soy ' + yo.nombre + ', tu conductor. Voy por ti.'))}">WhatsApp</a>
        </div>
        ${actual.estado === 'aceptada' ? '<button class="btn" data-estado="en_camino">Ya recogí al cliente</button>' : ''}
        <button class="btn" data-estado="terminada">Terminar carrera</button>
        <button class="btn peligro" data-estado="cancelada">Soltar carrera</button>
      </div>` : yo.en_linea ? `
      <h3>Solicitudes (${lista.length})</h3>
      ${lista.length ? lista.map((c) => `
        <div class="tarjeta">
          <div class="fila"><strong>${esc(c.destino)}</strong><span class="num precio" style="font-size:1.6rem;flex:none">${pesos(c.precio)}</span></div>
          <p>Recoger en: ${esc(c.recogida)}${c.nota ? `<br>Destino: ${esc(c.nota)}` : ''}</p>
          <span class="muted">${c.metodo === 'nequi' ? 'Paga por Nequi' : 'Paga en efectivo'} · ${hora(c.creada)}</span>
          <button class="btn cta" data-aceptar="${c.id}">Aceptar</button>
        </div>`).join('') : '<p class="muted centro pulso">Esperando solicitudes…</p>'}` : ''}
    <div class="tarjeta">
      <h3 style="margin-top:0">Mis cuentas</h3>
      <p class="muted">Carreras terminadas: ${saldo?.carreras || 0}</p>
      <p>${s > 0 ? `La app te debe <strong>${pesos(s)}</strong>` : s < 0 ? `Le debes a la app <strong>${pesos(-s)}</strong>` : 'Estás al día'}</p>
      <p class="muted">Nequi a tu favor ${pesos(saldo?.nequi_a_favor)} · Comisión efectivo ${pesos(saldo?.efectivo_debe)} · Liquidado ${pesos(saldo?.liquidado)}</p>
    </div>`;
  document.getElementById('linea').onclick = async () => { if (await rpc('poner_en_linea', { p_en_linea: !yo.en_linea })) vistaConductor(); };
  $app.querySelectorAll('[data-aceptar]').forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    if (await rpc('aceptar_carrera', { p_id: Number(b.dataset.aceptar) })) aviso('¡Carrera aceptada!');
    vistaConductor();
  }));
  $app.querySelectorAll('[data-estado]').forEach((b) => (b.onclick = async () => {
    const e = b.dataset.estado;
    if (e === 'cancelada' && !confirm('¿Soltar la carrera? Volverá a quedar disponible para otros conductores.')) return;
    if (e === 'terminada' && !confirm('¿Confirmas que terminaste la carrera?')) return;
    if (await rpc('avanzar_carrera', { p_id: actual.id, p_estado: e })) vistaConductor();
  }));
}

// ---------- administrador ----------
function vistaAdmin() {
  clearInterval(st.timer);
  const tabs = { carreras: 'Carreras', conductores: 'Conductores', zonas: 'Zonas y precios', ajustes: 'Ajustes' };
  $app.innerHTML = `<div class="pestanas">${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" class="${st.pestana === k ? 'activa' : ''}">${v}</button>`).join('')}</div><div id="panel"></div>`;
  $app.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { st.pestana = b.dataset.tab; vistaAdmin(); }));
  ({ carreras: adminCarreras, conductores: adminConductores, zonas: adminZonas, ajustes: adminAjustes })[st.pestana]();
}
const $panel = () => document.getElementById('panel');

function adminCarreras() {
  sondear(async () => {
    const desde = new Date(); desde.setDate(desde.getDate() - 7);
    const { data } = await sb.from('carreras').select(SEL_CARRERA).gte('creada', desde.toISOString()).order('creada', { ascending: false }).limit(200);
    const lista = data || [];
    const firma = JSON.stringify(lista.map((c) => [c.id, c.estado, c.cliente_dice_pago, c.pago_confirmado]));
    if (firma === st.firma || !$panel()) return;
    st.firma = firma;
    const porConfirmar = lista.filter((c) => c.metodo === 'nequi' && !c.pago_confirmado && c.estado !== 'cancelada');
    const activas = lista.filter((c) => ['buscando', 'aceptada', 'en_camino'].includes(c.estado));
    const hoy = new Date().toDateString();
    const term = lista.filter((c) => c.estado === 'terminada' && new Date(c.creada).toDateString() === hoy);
    const fila = (c) => `<tr><td>${hora(c.creada)}<br><span class="muted">${esc(c.cliente?.nombre)} → ${esc(c.destino)}</span></td>
      <td>${esc(c.conductor?.nombre || '—')}</td><td class="num">${pesos(c.precio)}<br><span class="muted">${c.metodo}</span></td>
      <td><span class="chip ${c.estado === 'cancelada' ? 'rojo' : c.estado === 'terminada' ? '' : 'gris'}">${ESTADOS[c.estado]}</span></td></tr>`;
    $panel().innerHTML = `
      <div class="resumen">
        <div><b>${term.length}</b><span>carreras hoy</span></div>
        <div><b>${pesos(term.reduce((s, c) => s + c.precio, 0))}</b><span>movidos hoy</span></div>
        <div><b>${pesos(term.reduce((s, c) => s + c.comision, 0))}</b><span>comisión hoy</span></div>
      </div>
      <h3>Pagos Nequi por confirmar (${porConfirmar.length})</h3>
      ${porConfirmar.length ? porConfirmar.map((c) => `
        <div class="tarjeta"><div class="fila"><span>${esc(c.cliente?.nombre)} · ${esc(c.cliente?.telefono)}</span><strong class="num">${pesos(c.precio)}</strong></div>
        <span class="muted">${hora(c.creada)} · ${ESTADOS[c.estado]} · ${c.cliente_dice_pago ? 'El cliente dice que ya pagó' : 'El cliente aún no marca pago'}</span>
        <button class="btn" data-confirmar="${c.id}">Confirmar: recibí ${pesos(c.precio)} en Nequi</button></div>`).join('') : '<p class="muted">Ninguno pendiente.</p>'}
      <h3>Activas (${activas.length})</h3>
      ${activas.length ? `<div class="tarjeta"><table>${activas.map(fila).join('')}</table></div>` : '<p class="muted">No hay carreras activas.</p>'}
      <h3>Últimos 7 días</h3>
      <div class="tarjeta"><table><tr><th>Carrera</th><th>Conductor</th><th class="num">Valor</th><th>Estado</th></tr>${lista.map(fila).join('')}</table></div>`;
    $panel().querySelectorAll('[data-confirmar]').forEach((b) => (b.onclick = async () => {
      if (!confirm('¿Ya viste el dinero en tu Nequi?')) return;
      const { error } = await sb.from('carreras').update({ pago_confirmado: true }).eq('id', Number(b.dataset.confirmar));
      if (error) aviso(errorTexto(error), true); else { aviso('Pago confirmado'); adminCarreras(); }
    }));
  });
}

async function adminConductores() {
  clearInterval(st.timer);
  const { data } = await sb.from('saldos_conductores').select('*').order('activo').order('nombre');
  const lista = data || [];
  const pendientes = lista.filter((c) => !c.activo);
  $panel().innerHTML = `
    <p class="muted">Saldo positivo: tú le debes al conductor (su 80 % de las carreras pagadas por Nequi). Negativo: él te debe (20 % de las carreras en efectivo).</p>
    ${pendientes.length ? `<h3>Por aprobar o inactivos (${pendientes.length})</h3>` : ''}
    ${lista.map((c) => `
      <div class="tarjeta">
        <div class="fila"><strong>${esc(c.nombre)}</strong><span class="chip ${c.activo ? '' : 'gris'}" style="flex:0">${c.activo ? (c.en_linea ? 'En línea' : 'Activo') : 'Inactivo'}</span></div>
        <span class="muted">${esc(c.telefono)} · Placa ${esc(c.placa || '—')} · ${c.carreras} carreras</span>
        <p>${c.saldo > 0 ? `Le debes <strong>${pesos(c.saldo)}</strong>` : c.saldo < 0 ? `Te debe <strong>${pesos(-c.saldo)}</strong>` : 'Al día'}</p>
        <div class="fila">
          <button class="btn-chico ${c.activo ? 'sec' : ''}" data-activar="${c.conductor_id}" data-valor="${!c.activo}">${c.activo ? 'Desactivar' : 'Aprobar'}</button>
          ${c.saldo !== 0 ? `<button class="btn-chico sec" data-liquidar="${c.conductor_id}" data-saldo="${c.saldo}">${c.saldo > 0 ? 'Le pagué' : 'Me pagó'} ${pesos(Math.abs(c.saldo))}</button>` : ''}
        </div>
      </div>`).join('') || '<p class="muted">Aún no hay conductores registrados. Comparte el enlace de la app y pídeles que se registren como conductores.</p>'}`;
  $panel().querySelectorAll('[data-activar]').forEach((b) => (b.onclick = async () => {
    const activo = b.dataset.valor === 'true';
    const cambios = activo ? { activo } : { activo, en_linea: false };
    const { error } = await sb.from('perfiles').update(cambios).eq('id', b.dataset.activar);
    if (error) aviso(errorTexto(error), true); else adminConductores();
  }));
  $panel().querySelectorAll('[data-liquidar]').forEach((b) => (b.onclick = async () => {
    const saldo = Number(b.dataset.saldo);
    if (!confirm(saldo > 0 ? `¿Le pagaste ${pesos(saldo)} al conductor?` : `¿El conductor te pagó ${pesos(-saldo)}?`)) return;
    const { error } = await sb.from('liquidaciones').insert({ conductor_id: b.dataset.liquidar, monto: saldo, nota: saldo > 0 ? 'Pago al conductor' : 'Pago del conductor' });
    if (error) aviso(errorTexto(error), true); else { aviso('Registrado'); adminConductores(); }
  }));
}

async function adminZonas() {
  clearInterval(st.timer);
  const { data } = await sb.from('zonas').select('*').order('precio');
  st.zonas = data || [];
  $panel().innerHTML = `
    <p class="muted">El cliente escoge la zona de destino y paga el precio fijo de esa zona.</p>
    ${st.zonas.map((z) => `
      <form class="tarjeta" data-zona="${z.id}">
        <div class="fila"><div><label>Zona</label><input name="nombre" value="${esc(z.nombre)}" required></div>
        <div><label>Precio</label><input name="precio" inputmode="numeric" value="${z.precio}" required></div></div>
        <label style="font-weight:500"><input type="checkbox" name="activa" style="width:auto" ${z.activa ? 'checked' : ''}> Visible para los clientes</label>
        <button class="btn-chico" style="margin-top:8px">Guardar</button>
      </form>`).join('')}
    <form class="tarjeta" id="nueva">
      <h3 style="margin-top:0">Agregar zona</h3>
      <div class="fila"><div><label>Zona</label><input name="nombre" required></div><div><label>Precio</label><input name="precio" inputmode="numeric" required></div></div>
      <button class="btn-chico" style="margin-top:8px">Agregar</button>
    </form>`;
  $panel().querySelectorAll('[data-zona]').forEach((f) => (f.onsubmit = async (ev) => {
    ev.preventDefault();
    const { error } = await sb.from('zonas').update({ nombre: f.nombre.value.trim(), precio: Number(soloDigitos(f.precio.value)), activa: f.activa.checked }).eq('id', Number(f.dataset.zona));
    if (error) aviso(errorTexto(error), true); else aviso('Guardado');
  }));
  const n = document.getElementById('nueva');
  n.onsubmit = async (ev) => {
    ev.preventDefault();
    const { error } = await sb.from('zonas').insert({ nombre: n.nombre.value.trim(), precio: Number(soloDigitos(n.precio.value)) });
    if (error) aviso(errorTexto(error), true); else adminZonas();
  };
}

function adminAjustes() {
  clearInterval(st.timer);
  const a = st.ajustes || {};
  $panel().innerHTML = `
    <form class="tarjeta" id="f">
      <label>Nombre de la app</label><input name="nombre_app" value="${esc(a.nombre_app)}" required>
      <label>Número Nequi que recibe los pagos</label><input name="nequi_numero" inputmode="numeric" value="${esc(a.nequi_numero)}">
      <label>Titular de la cuenta Nequi</label><input name="nequi_titular" value="${esc(a.nequi_titular)}">
      <label>Comisión de la app (%)</label><input name="comision_pct" inputmode="numeric" value="${a.comision_pct ?? 20}">
      <p class="muted">La comisión nueva aplica a las carreras que se pidan desde ahora.</p>
      <button class="btn">Guardar</button>
    </form>
    <div class="tarjeta"><h3 style="margin-top:0">Enlace para compartir</h3><p>${esc(location.origin + location.pathname)}</p>
      <p class="muted">Clientes y conductores se registran desde ese enlace. Los conductores quedan en "Por aprobar" hasta que los apruebes en la pestaña Conductores.</p></div>`;
  const f = document.getElementById('f');
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const cambios = { nombre_app: f.nombre_app.value.trim(), nequi_numero: soloDigitos(f.nequi_numero.value), nequi_titular: f.nequi_titular.value.trim(), comision_pct: Number(soloDigitos(f.comision_pct.value)) };
    const { error } = await sb.from('ajustes').update(cambios).eq('id', 1);
    if (error) return aviso(errorTexto(error), true);
    st.ajustes = { ...a, ...cambios };
    document.title = cambios.nombre_app || 'Motorratón Santa Elena';
    aviso('Ajustes guardados');
  };
}

iniciar();
