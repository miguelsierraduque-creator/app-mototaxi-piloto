import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const sb = createClient(window.CONFIG.SUPABASE_URL, window.CONFIG.SUPABASE_ANON_KEY);
const $app = document.getElementById('app');
const DOMINIO_CORREO = 'usuarios.motopiloto.app'; // el teléfono se usa como usuario (no cambiar: rompe cuentas existentes)
const NOMBRE = 'Motorratón Santa Elena';
const ESPERA_LARGA_MIN = 5;

const st = { perfil: null, ajustes: null, zonas: [], timer: null, firma: '', pestana: 'carreras', vistas: new Set(), wakeLock: null };

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pesos = (n) => '$' + Number(n || 0).toLocaleString('es-CO');
const hora = (t) => t ? new Date(t).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '';
const soloHora = (t) => t ? new Date(t).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) : '';
const soloDigitos = (s) => String(s || '').replace(/\D/g, '');
const correoDe = (tel) => `${tel}@${DOMINIO_CORREO}`;
const wa = (tel, txt) => `https://wa.me/57${soloDigitos(tel)}?text=${encodeURIComponent(txt)}`;
const waLibre = (txt) => `https://wa.me/?text=${encodeURIComponent(txt)}`;
const primerNombre = (n) => esc(String(n || '').trim().split(/\s+/)[0]);
const inicial = (n) => esc((String(n || '?').trim()[0] || '?').toUpperCase());
const enlaceApp = () => location.origin + location.pathname;
const inicioHoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const ESTADOS = { buscando: 'Buscando conductor', aceptada: 'Conductor en camino a recogerte', en_camino: 'En viaje', terminada: 'Terminada', cancelada: 'Cancelada' };
const ESTADOS_COND = { aceptada: 'Ve a recoger al cliente', en_camino: 'Llevando al cliente' };
const PASOS = ['buscando', 'aceptada', 'en_camino', 'terminada'];

const ICONO = {
  escudo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  precio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  compartir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
  pago: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
  tel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.7a2 2 0 01-.5 2.1L8 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.7.7a2 2 0 011.7 2z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 01-12.3 7.4L3 21l2.1-5.7A8.4 8.4 0 1121 11.5z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.4 2.1 3.2-.3.9 3.1 2.8 1.6-1.2 3 1.2 3-2.8 1.6-.9 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.9-3.1-2.8-1.6 1.2-3-1.2-3 2.8-1.6.9-3.1 3.2.3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
};

const guardado = {
  leer(k, d) { try { return JSON.parse(localStorage.getItem('mr_' + k)) ?? d; } catch { return d; } },
  poner(k, v) { try { localStorage.setItem('mr_' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
};

function aviso(msg, error = false) {
  const el = document.getElementById('aviso');
  el.textContent = msg; el.className = 'aviso' + (error ? ' error' : ''); el.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => (el.hidden = true), 3500);
}
function errorTexto(e) {
  const m = e?.message || String(e);
  if (m.includes('Invalid login')) return 'Celular o PIN incorrectos';
  if (m.includes('already registered')) return 'Ese celular ya está registrado. Entra con tu PIN.';
  if (m.includes('Password should be')) return 'El PIN debe tener 6 dígitos';
  if (m.includes('Failed to fetch') || m.includes('NetworkError')) return 'Sin conexión. Revisa tus datos o el wifi.';
  return m;
}
async function rpc(nombre, args) {
  const { error } = await sb.rpc(nombre, args);
  if (error) { aviso(errorTexto(error), true); return false; }
  return true;
}
// Consultas opcionales: si la base aún no tiene la mejora, la app sigue funcionando.
async function rpcSilencioso(nombre, args) {
  const { data, error } = await sb.rpc(nombre, args);
  return error ? null : data;
}
async function copiar(texto, msg = 'Copiado') {
  try { await navigator.clipboard.writeText(texto); aviso(msg); } catch { aviso('No se pudo copiar. Mantén presionado el número.', true); }
}

// Sonido: iOS solo deja sonar después de que la persona toca la pantalla.
let audio = null;
document.addEventListener('pointerdown', () => { try { audio ??= new AudioContext(); audio.resume?.(); } catch { /* */ } }, { once: false, passive: true });
function bip(veces = 2) {
  try { navigator.vibrate?.([300, 120, 300, 120, 300]); } catch { /* */ }
  try {
    if (!audio) return;
    for (let i = 0; i < veces; i++) {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.35;
      o.connect(g); g.connect(audio.destination); o.frequency.value = i % 2 ? 660 : 880;
      g.gain.setValueAtTime(0.25, t); o.start(t); o.stop(t + 0.25);
    }
  } catch { /* sin sonido */ }
}
let parpadeo = null;
function avisarEnTitulo(txt) {
  clearInterval(parpadeo);
  if (!document.hidden) return;
  const orig = document.title; let on = false;
  parpadeo = setInterval(() => { document.title = (on = !on) ? txt : orig; }, 1000);
  const parar = () => { clearInterval(parpadeo); document.title = orig; document.removeEventListener('visibilitychange', parar); };
  document.addEventListener('visibilitychange', parar);
}
function sondear(fn, ms = 4000) {
  clearInterval(st.timer);
  st.firma = '';
  fn();
  st.timer = setInterval(fn, ms);
}
// Mantener la pantalla encendida mientras el conductor está en línea.
async function pantallaEncendida(si) {
  try {
    if (si && !st.wakeLock && 'wakeLock' in navigator && !document.hidden) {
      st.wakeLock = await navigator.wakeLock.request('screen');
      st.wakeLock.addEventListener('release', () => (st.wakeLock = null));
    } else if (!si && st.wakeLock) { await st.wakeLock.release(); st.wakeLock = null; }
  } catch { /* no soportado */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && st.perfil?.en_linea) pantallaEncendida(true); });
window.addEventListener('offline', () => aviso('Sin conexión. Revisa tus datos o el wifi.', true));
window.addEventListener('online', () => aviso('Conexión recuperada'));

const pieSoporte = () => st.ajustes?.whatsapp_soporte
  ? `<p class="centro muted pie">¿Algún problema? <a target="_blank" rel="noopener" href="${esc(wa(st.ajustes.whatsapp_soporte, 'Hola, necesito ayuda con Motorratón.'))}">Escríbenos por WhatsApp</a></p>` : '';
const estrellasTxt = (r) => r && r.calificaciones > 0 ? `<span class="estrellas">★ ${String(r.promedio).replace('.', ',')}</span> <span class="muted">(${r.calificaciones})</span>` : '<span class="muted">Conductor nuevo</span>';

// ---------- chat de la carrera ----------
const RAPIDOS = {
  cliente: ['Ya voy saliendo', 'Estoy afuera', '¿Dónde vienes?', 'Espérame un momento'],
  conductor: ['Voy en camino', 'Ya llegué, estoy afuera', '¿Dónde estás exactamente?', 'Llego en 5 minutos'],
};
const chatHTML = (rol) => `
  <section class="chat" id="chat" hidden>
    <h3>Chat</h3>
    <div class="chat-lista" id="chat-lista" aria-live="polite"><p class="muted centro">Escribe un mensaje si necesitas ponerte de acuerdo.</p></div>
    <div class="chips">${RAPIDOS[rol].map((t) => `<button type="button" class="chip-btn" data-rapido="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <form class="chat-form" id="chat-form">
      <input id="chat-texto" maxlength="500" placeholder="Escribe un mensaje" autocomplete="off" aria-label="Mensaje">
      <button class="btn-chico" type="submit">Enviar</button>
    </form>
  </section>`;
function activarChat(carreraId) {
  if (st.chat?.carreraId !== carreraId) st.chat = { carreraId, firma: '', ultimo: 0 };
  const form = document.getElementById('chat-form');
  if (!form) return;
  st.chat.firma = ''; // la sección se acaba de pintar: volver a llenarla
  const enviar = async (texto) => {
    texto = texto.trim();
    if (!texto) return;
    const { error } = await sb.from('mensajes').insert({ carrera_id: carreraId, texto });
    if (error) return aviso(errorTexto(error), true);
    actualizarChat(carreraId);
  };
  form.onsubmit = async (ev) => { ev.preventDefault(); const i = document.getElementById('chat-texto'); const t = i.value; i.value = ''; await enviar(t); };
  form.parentElement.querySelectorAll('[data-rapido]').forEach((b) => (b.onclick = () => enviar(b.dataset.rapido)));
  actualizarChat(carreraId);
}
async function actualizarChat(carreraId) {
  const caja = document.getElementById('chat'), lista = document.getElementById('chat-lista');
  if (!caja || !lista) return;
  const { data, error } = await sb.from('mensajes').select('id, autor_id, texto, creado').eq('carrera_id', carreraId).order('id').limit(200);
  if (error) { caja.hidden = true; return; } // la base aún no tiene el chat
  caja.hidden = false;
  const msgs = data || [];
  const firma = msgs.map((m) => m.id).join(',');
  if (firma === st.chat?.firma) return;
  const ultimo = msgs.at(-1);
  if (st.chat && st.chat.firma !== '' && ultimo && ultimo.id > st.chat.ultimo && ultimo.autor_id !== st.perfil.id) { bip(1); avisarEnTitulo('Nuevo mensaje'); }
  if (st.chat) { st.chat.firma = firma; st.chat.ultimo = ultimo?.id || 0; }
  if (!msgs.length) return;
  lista.innerHTML = msgs.map((m) => `<div class="burbuja ${m.autor_id === st.perfil.id ? 'mia' : ''}">${esc(m.texto)}<span>${soloHora(m.creado)}</span></div>`).join('');
  lista.scrollTop = lista.scrollHeight;
}
// Al repintar la pantalla, conservar lo que la persona estaba escribiendo en el chat.
function repintar(html) {
  const t = document.getElementById('chat-texto'), valor = t?.value, foco = document.activeElement === t;
  $app.innerHTML = html;
  const n = document.getElementById('chat-texto');
  if (n && valor) n.value = valor;
  if (n && foco) n.focus();
}

// ---------- arranque ----------
async function iniciar() {
  document.getElementById('btn-salir').onclick = async () => {
    clearInterval(st.timer);
    if (st.perfil?.rol === 'conductor' && st.perfil.en_linea) await sb.rpc('poner_en_linea', { p_en_linea: false });
    await sb.auth.signOut(); location.reload();
  };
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
  document.title = n && n !== 'MotoPiloto' ? n : NOMBRE;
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
      <div class="portada-cont">
        <h1>Tu moto en <span>Santa Elena</span>, en minutos.</h1>
        <img src="logo.svg" alt="Logo de Motorratón: ratón con casco en moto" width="116" height="116">
      </div>
      <p>Pide desde el celular y te recoge un conductor del pueblo, a cualquier barrio o vereda.</p>
    </section>
    <ul class="confianza">
      <li>${ICONO.escudo}<div><b>Conductores verificados</b><span>Revisamos identidad, moto y placa de cada uno</span></div></li>
      <li>${ICONO.precio}<div><b>Precio fijo antes de pedir</b><span>Sin regateos ni sorpresas al llegar</span></div></li>
      <li>${ICONO.compartir}<div><b>Viaje compartido con tu familia</b><span>Envía por WhatsApp con quién vas y para dónde</span></div></li>
      <li>${ICONO.pago}<div><b>Efectivo o Nequi</b><span>Tú eliges cómo pagar</span></div></li>
    </ul>
    <div class="tarjeta destacada">
      <h2>${reg ? 'Crear cuenta' : 'Entrar'}</h2>
      <form id="f" novalidate>
        ${reg ? `<label for="nombre">Tu nombre</label><input id="nombre" name="nombre" required maxlength="60" autocomplete="name" placeholder="Nombre y apellido">` : ''}
        <label for="tel">Celular</label><input id="tel" name="tel" type="tel" inputmode="numeric" required placeholder="3001234567" maxlength="10" autocomplete="tel-national">
        <label for="pin">PIN de 6 números</label><input id="pin" name="pin" type="password" inputmode="numeric" required minlength="6" maxlength="6" autocomplete="${reg ? 'new-password' : 'current-password'}">
        ${reg ? `
          <label>¿Cómo vas a usar Motorratón?</label>
          <div class="opciones">
            <label><input type="radio" name="rol" value="cliente" checked> Pedir motos</label>
            <label><input type="radio" name="rol" value="conductor"> Soy conductor</label>
          </div>
          <div id="placa" hidden><label for="placa-in">Placa de tu moto</label><input id="placa-in" name="placa" maxlength="8" style="text-transform:uppercase" placeholder="ABC12D"></div>
          <label class="check"><input type="checkbox" name="datos" id="datos"> <span>Acepto que Motorratón use mi nombre, celular y carreras para prestar el servicio, según la Ley 1581 de 2012. <details><summary>Ver más</summary>Tus datos solo se usan para conectar clientes y conductores, llevar las cuentas de las carreras y atender reclamos. No se venden ni se comparten con terceros. Puedes pedir que los corrijamos o borremos escribiéndole al administrador.</details></span></label>` : ''}
        <button class="btn">${reg ? 'Crear cuenta' : 'Entrar'}</button>
      </form>
      <p class="centro"><button class="enlace" id="cambiar">${reg ? 'Ya tengo cuenta, entrar' : 'No tengo cuenta, registrarme'}</button></p>
      ${reg ? '' : '<p class="centro muted">¿Olvidaste tu PIN? Pídele al administrador de Motorratón que te lo restablezca.</p>'}
    </div>
    <p class="ley">Motorratón Santa Elena · Valle del Cauca, Colombia<br>Tus datos se tratan conforme a la Ley 1581 de 2012.</p>`;
  document.getElementById('cambiar').onclick = () => vistaEntrar(reg ? 'entrar' : 'registro');
  const f = document.getElementById('f');
  if (reg) f.querySelectorAll('[name=rol]').forEach((r) => (r.onchange = () => (document.getElementById('placa').hidden = f.rol.value !== 'conductor')));
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const tel = soloDigitos(f.tel.value), pin = soloDigitos(f.pin.value);
    if (reg && f.nombre.value.trim().length < 3) return aviso('Escribe tu nombre', true);
    if (tel.length !== 10 || tel[0] !== '3') return aviso('Escribe un celular de 10 dígitos que empiece por 3', true);
    if (pin.length !== 6) return aviso('El PIN debe tener 6 números', true);
    if (reg && f.rol.value === 'conductor' && f.placa.value.trim().length < 5) return aviso('Escribe la placa de tu moto', true);
    if (reg && !f.datos.checked) return aviso('Para registrarte debes aceptar el uso de tus datos', true);
    const btn = f.querySelector('button.btn'); btn.disabled = true; btn.textContent = 'Un momento…';
    let r;
    if (reg) {
      r = await sb.auth.signUp({ email: correoDe(tel), password: pin, options: { data: { nombre: f.nombre.value.trim(), telefono: tel, rol: f.rol.value, placa: f.placa?.value || '', acepto_datos: 'si' } } });
      if (!r.error && !r.data.session) r = await sb.auth.signInWithPassword({ email: correoDe(tel), password: pin });
    } else {
      r = await sb.auth.signInWithPassword({ email: correoDe(tel), password: pin });
    }
    btn.disabled = false; btn.textContent = reg ? 'Crear cuenta' : 'Entrar';
    if (r.error) return aviso(errorTexto(r.error), true);
    await cargarBase();
  };
}

// ---------- cliente ----------
const SEL_CARRERA = '*, conductor:perfiles!carreras_conductor_id_fkey(nombre,telefono,placa), cliente:perfiles!carreras_cliente_id_fkey(nombre,telefono)';

function vistaCliente() {
  sondear(async () => {
    const [{ data }, enLinea] = await Promise.all([
      sb.from('carreras').select(SEL_CARRERA).eq('cliente_id', st.perfil.id).order('creada', { ascending: false }).limit(6),
      rpcSilencioso('conductores_en_linea'),
    ]);
    const lista = data || [];
    const activa = lista.find((c) => ['buscando', 'aceptada', 'en_camino'].includes(c.estado));
    const omitidas = guardado.leer('sin_calificar', []);
    const porCalificar = !activa && lista.find((c) => c.estado === 'terminada' && 'calificacion' in c && c.calificacion == null
      && !omitidas.includes(c.id) && Date.now() - new Date(c.terminada || c.creada) < 864e5);
    // datos que cambian seguido se actualizan sin repintar (para no borrar lo que la persona escribe)
    const elLinea = document.getElementById('en-linea');
    if (elLinea && enLinea != null) elLinea.innerHTML = textoEnLinea(enLinea);
    const reloj = document.getElementById('reloj');
    if (reloj && activa) reloj.textContent = transcurrido(activa.creada);
    const lenta = document.getElementById('espera-larga');
    if (lenta && activa) lenta.hidden = (Date.now() - new Date(activa.creada)) / 6e4 < ESPERA_LARGA_MIN;
    if (activa && activa.conductor_id) actualizarChat(activa.id);

    const firma = JSON.stringify([activa || null, porCalificar?.id, lista.map((c) => c.id + c.estado)]);
    if (firma === st.firma) return;
    const antes = st.firma; st.firma = firma;
    if (antes && activa?.estado === 'aceptada' && !antes.includes('"estado":"aceptada"')) { bip(3); avisarEnTitulo('¡Conductor asignado!'); }
    if (activa) return pintarCarreraCliente(activa);
    if (porCalificar) return pintarCalificar(porCalificar);
    pintarFormularioCliente(lista, enLinea);
  });
}
const textoEnLinea = (n) => n > 0
  ? `<span class="punto verde"></span> ${n} ${n === 1 ? 'conductor en línea' : 'conductores en línea'} ahora`
  : '<span class="punto"></span> No hay conductores en línea en este momento';
function transcurrido(desde) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(desde)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function pintarFormularioCliente(historial, enLinea) {
  const zonas = st.zonas.filter((z) => z.activa);
  const recientes = guardado.leer('recientes', []);
  const ultMetodo = guardado.leer('metodo', 'efectivo');
  const ultZona = guardado.leer('zona', null);
  const hechas = historial.filter((c) => ['terminada', 'cancelada'].includes(c.estado));
  $app.innerHTML = `
    <h2>Hola, ${primerNombre(st.perfil.nombre)}. ¿Para dónde vamos?</h2>
    <p class="en-linea" id="en-linea">${enLinea == null ? '' : textoEnLinea(enLinea)}</p>
    <form id="f" class="tarjeta destacada" novalidate>
      <label for="recogida" style="margin-top:0">¿Dónde te recogemos?</label>
      <textarea id="recogida" name="recogida" required maxlength="200" placeholder="Ej: frente a la iglesia, casa de rejas verdes"></textarea>
      ${recientes.length ? `<div class="chips">${recientes.map((r, i) => `<button type="button" class="chip-btn" data-rec="${i}">${esc(r)}</button>`).join('')}</div>` : ''}
      <label for="zona">¿A dónde vas?</label>
      <select id="zona" name="zona" required>${zonas.map((z) => `<option value="${z.id}" ${z.id === ultZona ? 'selected' : ''}>${esc(z.nombre)} · ${pesos(z.precio)}</option>`).join('')}</select>
      <label for="nota">Lugar exacto del destino <span class="muted">(opcional)</span></label>
      <input id="nota" name="nota" maxlength="200" placeholder="Ej: la escuela, finca El Paraíso">
      <label>¿Cómo pagas?</label>
      <div class="opciones">
        <label><input type="radio" name="metodo" value="efectivo" ${ultMetodo !== 'nequi' ? 'checked' : ''}> Efectivo</label>
        <label><input type="radio" name="metodo" value="nequi" ${ultMetodo === 'nequi' ? 'checked' : ''}> Nequi</label>
      </div>
      <div class="caja-precio"><span><b>Precio</b><br><span class="muted">fijo, sin sorpresas</span></span><span class="precio" id="precio"></span></div>
      <button class="btn cta">Pedir moto</button>
    </form>
    ${hechas.length ? `<h3>Tus últimas carreras</h3>${hechas.slice(0, 4).map((c) => `
      <div class="tarjeta fila-historial">
        <div><strong>${esc(c.destino)}</strong><br><span class="muted">${hora(c.creada)} · ${c.metodo === 'nequi' ? 'Nequi' : 'Efectivo'}${c.conductor ? ' · ' + primerNombre(c.conductor.nombre) : ''}</span></div>
        <div class="num"><strong>${pesos(c.precio)}</strong><br><span class="chip ${c.estado === 'cancelada' ? 'rojo' : ''}">${c.estado === 'cancelada' ? 'Cancelada' : c.calificacion ? '★ ' + c.calificacion : 'Terminada'}</span></div>
      </div>`).join('')}` : ''}
    ${pieSoporte()}`;
  const f = document.getElementById('f');
  const precio = () => (document.getElementById('precio').textContent = pesos(st.zonas.find((z) => z.id == f.zona.value)?.precio));
  f.zona.onchange = precio; precio();
  f.querySelectorAll('[data-rec]').forEach((b) => (b.onclick = () => { f.recogida.value = recientes[Number(b.dataset.rec)]; }));
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const recogida = f.recogida.value.trim();
    if (recogida.length < 3) { aviso('Escribe dónde te recogemos', true); return f.recogida.focus(); }
    const btn = f.querySelector('button.btn'); btn.disabled = true; btn.textContent = 'Pidiendo…';
    const ok = await rpc('pedir_carrera', { p_recogida: recogida, p_zona: Number(f.zona.value), p_metodo: f.metodo.value, p_nota: f.nota.value });
    if (ok) {
      guardado.poner('recientes', [recogida, ...recientes.filter((r) => r !== recogida)].slice(0, 4));
      guardado.poner('metodo', f.metodo.value); guardado.poner('zona', Number(f.zona.value));
      aviso('Carrera pedida. Buscando conductor…'); vistaCliente();
    } else { btn.disabled = false; btn.textContent = 'Pedir moto'; }
  };
}

function pasos(estado) {
  const i = PASOS.indexOf(estado);
  const nombres = ['Pedida', 'Conductor asignado', 'En viaje', 'Llegaste'];
  return `<ol class="pasos">${nombres.map((n, k) => `<li class="${k < i ? 'hecho' : k === i ? 'actual' : ''}">${n}</li>`).join('')}</ol>`;
}

async function pintarCarreraCliente(c) {
  const a = st.ajustes || {};
  const cond = c.conductor;
  const rep = cond ? (await rpcSilencioso('reputacion_conductor', { p_conductor: c.conductor_id }))?.[0] : null;
  const minutos = (Date.now() - new Date(c.creada)) / 6e4;
  const textoViaje = cond ? `Voy en Motorratón con ${cond.nombre}, moto placa ${cond.placa || 'sin placa'}. Me recogió en: ${c.recogida}. Voy para: ${c.destino}${c.nota ? ' (' + c.nota + ')' : ''}.` : '';
  repintar(`
    ${pasos(c.estado)}
    <div class="tarjeta destacada">
      <span class="chip ${c.estado === 'buscando' ? 'amarillo pulso' : ''}">${ESTADOS[c.estado]}</span>
      <h2>${esc(c.destino)}</h2>
      <p class="muted">Recogida: ${esc(c.recogida)}${c.nota ? `<br>Destino: ${esc(c.nota)}` : ''}</p>
      <div class="caja-precio"><span><b>${c.metodo === 'nequi' ? 'Pagas por Nequi' : 'Pagas en efectivo'}</b><br><span class="muted">al ${c.metodo === 'nequi' ? 'número de la app' : 'conductor'}</span></span><span class="precio">${pesos(c.precio)}</span></div>
      ${c.estado === 'buscando' ? `
        <div class="buscando"><div class="radar"><img src="logo.svg" alt=""></div>
          <p><strong>Buscando conductor</strong> · <span id="reloj">${transcurrido(c.creada)}</span></p>
          <p class="muted">Avisamos a los conductores en línea. Te sonará el celular cuando uno acepte.${c.metodo === 'nequi' ? ' Cuando te asignen conductor te mostramos cómo pagar por Nequi.' : ''}</p>
          <p class="nota-espera" id="espera-larga" ${minutos < ESPERA_LARGA_MIN ? 'hidden' : ''}>Nadie ha aceptado todavía. Puedes seguir esperando o cancelar y volver a pedir en un rato.</p>
        </div>` : ''}
      ${cond ? `
        <h3>Tu conductor</h3>
        <div class="conductor"><div class="avatar">${inicial(cond.nombre)}</div>
          <div><strong>${esc(cond.nombre)}</strong> <span class="placa">${esc(cond.placa || '—')}</span><br>${estrellasTxt(rep)} · <span class="verificado">${ICONO.check} Verificado</span></div></div>
        <p class="muted">Antes de subirte, confirma que la placa sea la misma.</p>
        <div class="fila">
          <a class="btn-chico" href="tel:${esc(soloDigitos(cond.telefono))}">${ICONO.tel} Llamar</a>
          <a class="btn-chico wa" target="_blank" rel="noopener" href="${esc(wa(cond.telefono, 'Hola, soy ' + st.perfil.nombre + ', te pedí la carrera en Motorratón.'))}">${ICONO.chat} WhatsApp</a>
        </div>
        <a class="btn sec btn-enlace" target="_blank" rel="noopener" href="${esc(waLibre(textoViaje))}">${ICONO.compartir} Compartir mi viaje con un familiar</a>` : ''}
      ${c.metodo === 'nequi' && c.estado !== 'buscando' ? `
        <h3>Pago por Nequi</h3>
        ${c.pago_confirmado ? '<p><span class="chip">Pago recibido. ¡Gracias!</span></p>' : c.cliente_dice_pago
          ? '<p class="muted">Marcaste que ya pagaste. Lo estamos verificando.</p>'
          : `<p>Envía <strong>${pesos(c.precio)}</strong> al Nequi${a.nequi_titular ? ` de <strong>${esc(a.nequi_titular)}</strong>` : ''}:</p>
             <div class="nequi"><span>${esc(a.nequi_numero || 'pendiente')}</span>${a.nequi_numero ? '<button class="btn-chico sec" id="copiar-nequi" type="button">Copiar</button>' : ''}</div>
             <button class="btn sec" id="pague">Ya pagué</button>`}` : ''}
      ${cond ? chatHTML('cliente') : ''}
      ${['buscando', 'aceptada'].includes(c.estado) ? '<button class="btn peligro" id="cancelar">Cancelar carrera</button>' : ''}
    </div>
    ${pieSoporte()}`);
  if (cond) activarChat(c.id);
  document.getElementById('copiar-nequi')?.addEventListener('click', () => copiar(soloDigitos(a.nequi_numero), 'Número de Nequi copiado'));
  document.getElementById('pague')?.addEventListener('click', async () => { if (await rpc('marcar_pagado_nequi', { p_id: c.id })) { aviso('Gracias, lo verificamos.'); vistaCliente(); } });
  document.getElementById('cancelar')?.addEventListener('click', async () => {
    if (!confirm(c.estado === 'aceptada' ? 'Un conductor ya va por ti. ¿Seguro que quieres cancelar?' : '¿Cancelar la carrera?')) return;
    if (await rpc('avanzar_carrera', { p_id: c.id, p_estado: 'cancelada' })) vistaCliente();
  });
}

function pintarCalificar(c) {
  $app.innerHTML = `
    <div class="tarjeta destacada centro">
      <img src="logo.svg" alt="" width="96" height="96">
      <h2>¡Llegaste! ¿Cómo te fue con ${primerNombre(c.conductor?.nombre) || 'tu conductor'}?</h2>
      <p class="muted">${esc(c.destino)} · ${pesos(c.precio)} · ${soloHora(c.terminada)}</p>
      <form id="f">
        <div class="calificar" role="radiogroup" aria-label="Calificación">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" aria-label="${n} estrellas">★</button>`).join('')}</div>
        <label for="comentario">Comentario <span class="muted">(opcional)</span></label>
        <textarea id="comentario" name="comentario" maxlength="300" placeholder="¿Algo que debamos saber?"></textarea>
        <button class="btn" id="enviar" disabled>Enviar calificación</button>
      </form>
      <button class="enlace" id="omitir">Ahora no</button>
    </div>`;
  let n = 0;
  const botones = [...$app.querySelectorAll('[data-n]')];
  botones.forEach((b) => (b.onclick = () => {
    n = Number(b.dataset.n);
    botones.forEach((x) => x.classList.toggle('on', Number(x.dataset.n) <= n));
    document.getElementById('enviar').disabled = false;
  }));
  document.getElementById('f').onsubmit = async (ev) => {
    ev.preventDefault();
    if (!n) return;
    if (await rpc('calificar_carrera', { p_id: c.id, p_estrellas: n, p_comentario: document.getElementById('comentario').value })) { aviso('¡Gracias por calificar!'); vistaCliente(); }
  };
  document.getElementById('omitir').onclick = () => { guardado.poner('sin_calificar', [c.id, ...guardado.leer('sin_calificar', [])].slice(0, 20)); vistaCliente(); };
}

// ---------- conductor ----------
function vistaConductor() {
  sondear(async () => {
    const yo = (await sb.from('perfiles').select('*').eq('id', st.perfil.id).single()).data || st.perfil;
    st.perfil = yo;
    if (!yo.activo) {
      pantallaEncendida(false);
      const f = 'inactivo';
      if (st.firma !== f) {
        st.firma = f;
        $app.innerHTML = `<div class="tarjeta destacada centro"><img src="logo.svg" alt="" width="110" height="110"><h2>Tu cuenta está en revisión</h2>
          <p>Hola ${primerNombre(yo.nombre)}. El administrador debe aprobarte antes de que puedas recibir carreras. Esta pantalla se actualiza sola.</p>
          <p class="muted">Placa registrada: <span class="placa">${esc(yo.placa || '—')}</span></p></div>${pieSoporte()}`;
      }
      return;
    }
    const [mias, libres, saldo, hoy] = await Promise.all([
      sb.from('carreras').select(SEL_CARRERA).eq('conductor_id', yo.id).in('estado', ['aceptada', 'en_camino']).limit(1),
      yo.en_linea ? sb.from('carreras').select('*').eq('estado', 'buscando').order('creada') : Promise.resolve({ data: [] }),
      sb.from('saldos_conductores').select('*').eq('conductor_id', yo.id).maybeSingle(),
      sb.from('carreras').select('precio, comision, metodo').eq('conductor_id', yo.id).eq('estado', 'terminada').gte('terminada', inicioHoy()),
    ]);
    const actual = mias.data?.[0], lista = libres.data || [];
    pantallaEncendida(yo.en_linea);
    if (actual) actualizarChat(actual.id);
    const firma = JSON.stringify([yo.en_linea, actual, lista.map((c) => c.id), saldo.data, hoy.data?.length]);
    if (firma === st.firma) return;
    const nuevas = lista.filter((c) => !st.vistas.has(c.id));
    if (nuevas.length && st.firma) { bip(3); avisarEnTitulo('¡Nueva carrera!'); }
    lista.forEach((c) => st.vistas.add(c.id));
    st.firma = firma;
    pintarConductor(yo, actual, lista, saldo.data, hoy.data || []);
  });
}

function pintarConductor(yo, actual, lista, saldo, hoy) {
  const s = saldo?.saldo || 0;
  const ganadoHoy = hoy.reduce((t, c) => t + c.precio - c.comision, 0);
  repintar(`
    <div class="tarjeta interruptor ${yo.en_linea ? 'on' : ''}">
      <div><strong class="grande">${yo.en_linea ? 'Estás en línea' : 'Estás desconectado'}</strong><br>
        <span class="muted">${yo.en_linea ? 'Te sonará el celular con cada solicitud. Deja esta pantalla abierta.' : 'Conéctate para recibir solicitudes.'}</span></div>
      <button class="btn-chico ${yo.en_linea ? 'sec' : 'grande'}" id="linea">${yo.en_linea ? 'Desconectarme' : 'Conectarme'}</button>
    </div>
    <div class="resumen">
      <div><b>${hoy.length}</b><span>carreras hoy</span></div>
      <div><b>${pesos(ganadoHoy)}</b><span>ganado hoy</span></div>
      <div><b>${saldo?.estrellas ? '★ ' + String(saldo.estrellas).replace('.', ',') : '—'}</b><span>tu calificación</span></div>
    </div>
    ${actual ? `
      ${pasos(actual.estado)}
      <div class="tarjeta destacada">
        <span class="chip amarillo">${ESTADOS_COND[actual.estado]}</span>
        <h2>${esc(actual.destino)}</h2>
        <p>Recoger en: <strong>${esc(actual.recogida)}</strong>${actual.nota ? `<br>Destino: <strong>${esc(actual.nota)}</strong>` : ''}</p>
        <div class="conductor"><div class="avatar">${inicial(actual.cliente?.nombre)}</div><div><strong>${esc(actual.cliente?.nombre || 'Cliente')}</strong><br><span class="muted">Cliente</span></div></div>
        <div class="caja-precio"><span><b>${actual.metodo === 'nequi' ? 'Paga por Nequi a la app' : 'Cobra en efectivo'}</b><br><span class="muted">${actual.metodo === 'nequi' ? 'No le cobres. Te llega en tu liquidación.' : 'Recibe el dinero al llegar'}</span></span><span class="precio">${pesos(actual.precio)}</span></div>
        ${actual.metodo === 'nequi' ? `<p class="estado-pago ${actual.pago_confirmado ? 'ok' : ''}">${actual.pago_confirmado ? '✓ Pago Nequi recibido por la app' : actual.cliente_dice_pago ? 'El cliente dice que ya pagó. El administrador lo está confirmando.' : 'El cliente todavía no ha pagado por Nequi.'}</p>` : ''}
        <div class="fila" style="margin-top:12px">
          <a class="btn-chico" href="tel:${esc(soloDigitos(actual.cliente?.telefono))}">${ICONO.tel} Llamar</a>
          <a class="btn-chico wa" target="_blank" rel="noopener" href="${esc(wa(actual.cliente?.telefono, 'Hola, soy ' + yo.nombre + ', tu conductor de Motorratón. Voy por ti.'))}">${ICONO.chat} WhatsApp</a>
        </div>
        ${actual.estado === 'aceptada' ? '<button class="btn cta" data-estado="en_camino">Ya recogí al cliente</button>' : '<button class="btn cta" data-estado="terminada">Llegamos: terminar carrera</button>'}
        <button class="btn peligro" data-estado="cancelada">Soltar carrera</button>
        ${chatHTML('conductor')}
      </div>` : yo.en_linea ? `
      <h3>Solicitudes ${lista.length ? `(${lista.length})` : ''}</h3>
      ${lista.length ? lista.map((c) => `
        <div class="tarjeta destacada solicitud">
          <div class="fila"><strong class="grande">${esc(c.destino)}</strong><span class="num precio" style="flex:none">${pesos(c.precio)}</span></div>
          <p>Recoger en: <strong>${esc(c.recogida)}</strong>${c.nota ? `<br>Destino: ${esc(c.nota)}` : ''}</p>
          <span class="muted">${c.metodo === 'nequi' ? 'Paga por Nequi' : 'Paga en efectivo'} · pedida a las ${soloHora(c.creada)}</span>
          <button class="btn cta" data-aceptar="${c.id}">Aceptar carrera</button>
        </div>`).join('') : '<div class="tarjeta centro espera"><img src="logo.svg" alt="" width="90" height="90"><p class="muted pulso">Esperando solicitudes…</p></div>'}` : ''}
    <div class="tarjeta">
      <h3 style="margin-top:0">Mis cuentas con Motorratón</h3>
      <p class="saldo ${s > 0 ? 'favor' : s < 0 ? 'debe' : ''}">${s > 0 ? `Motorratón te debe <strong>${pesos(s)}</strong>` : s < 0 ? `Le debes a Motorratón <strong>${pesos(-s)}</strong>` : 'Estás al día'}</p>
      <p class="muted">Carreras terminadas: ${saldo?.carreras || 0} · Nequi a tu favor ${pesos(saldo?.nequi_a_favor)} · Comisión de efectivo ${pesos(saldo?.efectivo_debe)} · Ya liquidado ${pesos(saldo?.liquidado)}</p>
      ${s < 0 && st.ajustes?.nequi_numero ? `<p class="muted">Paga tu comisión al Nequi <strong>${esc(st.ajustes.nequi_numero)}</strong> y avísale al administrador.</p>` : ''}
    </div>
    ${pieSoporte()}`);
  if (actual) activarChat(actual.id);
  document.getElementById('linea').onclick = async () => { if (await rpc('poner_en_linea', { p_en_linea: !yo.en_linea })) vistaConductor(); };
  $app.querySelectorAll('[data-aceptar]').forEach((b) => (b.onclick = async () => {
    b.disabled = true; b.textContent = 'Aceptando…';
    if (await rpc('aceptar_carrera', { p_id: Number(b.dataset.aceptar) })) aviso('¡Carrera aceptada! Ve a recoger al cliente.');
    vistaConductor();
  }));
  $app.querySelectorAll('[data-estado]').forEach((b) => (b.onclick = async () => {
    const e = b.dataset.estado;
    if (e === 'cancelada' && !confirm('¿Soltar la carrera? Volverá a quedar disponible para otros conductores.')) return;
    if (e === 'terminada' && !confirm(actual.metodo === 'efectivo' ? `¿Ya cobraste ${pesos(actual.precio)} y terminaste la carrera?` : '¿Confirmas que terminaste la carrera?')) return;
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
    const [{ data }, enLinea] = await Promise.all([
      sb.from('carreras').select(SEL_CARRERA).gte('creada', desde.toISOString()).order('creada', { ascending: false }).limit(200),
      rpcSilencioso('conductores_en_linea'),
    ]);
    const lista = data || [];
    const firma = JSON.stringify([enLinea, lista.map((c) => [c.id, c.estado, c.cliente_dice_pago, c.pago_confirmado, c.calificacion])]);
    if (firma === st.firma || !$panel()) return;
    const primera = !st.firma;
    st.firma = firma;
    const porConfirmar = lista.filter((c) => c.metodo === 'nequi' && !c.pago_confirmado && c.estado !== 'cancelada');
    st.pagosVistos ??= new Set();
    const nuevosPagos = porConfirmar.filter((c) => c.cliente_dice_pago && !st.pagosVistos.has(c.id));
    nuevosPagos.forEach((c) => st.pagosVistos.add(c.id));
    if (!primera && nuevosPagos.length) { bip(1); avisarEnTitulo('Pago Nequi por confirmar'); }
    const activas = lista.filter((c) => ['buscando', 'aceptada', 'en_camino'].includes(c.estado));
    const devolver = lista.filter((c) => c.metodo === 'nequi' && c.estado === 'cancelada' && (c.cliente_dice_pago || c.pago_confirmado));
    const hoy = new Date().toDateString();
    const term = lista.filter((c) => c.estado === 'terminada' && new Date(c.creada).toDateString() === hoy);
    const comentarios = lista.filter((c) => c.comentario || (c.calificacion && c.calificacion <= 3)).slice(0, 10);
    const fila = (c) => `<tr><td>${hora(c.creada)}<br><span class="muted">${esc(c.cliente?.nombre)} → ${esc(c.destino)}</span></td>
      <td>${esc(c.conductor?.nombre || '—')}${c.calificacion ? `<br><span class="estrellas">★ ${c.calificacion}</span>` : ''}</td><td class="num">${pesos(c.precio)}<br><span class="muted">${c.metodo}</span></td>
      <td><span class="chip ${c.estado === 'cancelada' ? 'rojo' : c.estado === 'terminada' ? '' : 'amarillo'}">${c.estado === 'aceptada' ? 'Asignada' : ESTADOS[c.estado]}</span>
      ${['buscando', 'aceptada', 'en_camino'].includes(c.estado) ? `<br><button class="enlace" data-cancelar="${c.id}">Cancelar</button>` : ''}</td></tr>`;
    $panel().innerHTML = `
      <div class="resumen cuatro">
        <div><b>${enLinea ?? '—'}</b><span>en línea ahora</span></div>
        <div><b>${term.length}</b><span>carreras hoy</span></div>
        <div><b>${pesos(term.reduce((s, c) => s + c.precio, 0))}</b><span>movidos hoy</span></div>
        <div><b>${pesos(term.reduce((s, c) => s + c.comision, 0))}</b><span>comisión hoy</span></div>
      </div>
      <h3>Pagos Nequi por confirmar ${porConfirmar.length ? `(${porConfirmar.length})` : ''}</h3>
      ${porConfirmar.length ? porConfirmar.map((c) => `
        <div class="tarjeta ${c.cliente_dice_pago ? 'destacada' : ''}"><div class="fila"><span><strong>${esc(c.cliente?.nombre)}</strong><br><span class="muted">${esc(c.cliente?.telefono)}</span></span><strong class="num precio" style="flex:none">${pesos(c.precio)}</strong></div>
        <span class="muted">${hora(c.creada)} · ${ESTADOS[c.estado]} · ${c.cliente_dice_pago ? '<b>El cliente dice que ya pagó</b>' : 'El cliente aún no marca pago'}</span>
        <button class="btn" data-confirmar="${c.id}">Confirmar: recibí ${pesos(c.precio)} en Nequi</button></div>`).join('') : '<p class="muted">Ninguno pendiente.</p>'}
      ${devolver.length ? `<h3>Pagos de carreras canceladas (${devolver.length})</h3>${devolver.map((c) => `
        <div class="tarjeta destacada"><div class="fila"><span><strong>${esc(c.cliente?.nombre)}</strong><br><span class="muted">${esc(c.cliente?.telefono)} · ${hora(c.creada)}</span></span><strong class="num precio" style="flex:none">${pesos(c.precio)}</strong></div>
        <p class="muted">La carrera se canceló pero el cliente marcó que pagó por Nequi. Si te llegó el dinero, devuélveselo.</p>
        <button class="btn sec" data-devuelto="${c.id}">Ya lo devolví o no llegó</button></div>`).join('')}` : ''}
      <h3>Activas ${activas.length ? `(${activas.length})` : ''}</h3>
      ${activas.length ? `<div class="tarjeta scroll"><table>${activas.map(fila).join('')}</table></div>` : '<p class="muted">No hay carreras activas.</p>'}
      ${comentarios.length ? `<h3>Comentarios y calificaciones bajas</h3>${comentarios.map((c) => `
        <div class="tarjeta"><span class="estrellas">${'★'.repeat(c.calificacion || 0)}</span> <strong>${esc(c.conductor?.nombre || '')}</strong> <span class="muted">· ${hora(c.creada)} · ${esc(c.cliente?.nombre)}</span>${c.comentario ? `<p>“${esc(c.comentario)}”</p>` : ''}</div>`).join('')}` : ''}
      <h3>Últimos 7 días</h3>
      ${lista.length ? `<div class="tarjeta scroll"><table><tr><th>Carrera</th><th>Conductor</th><th class="num">Valor</th><th>Estado</th></tr>${lista.map(fila).join('')}</table></div>` : '<p class="muted">Todavía no hay carreras. Invita conductores y clientes desde las pestañas Conductores y Ajustes.</p>'}`;
    $panel().querySelectorAll('[data-confirmar]').forEach((b) => (b.onclick = async () => {
      if (!confirm('¿Ya viste el dinero en tu Nequi?')) return;
      const { error } = await sb.from('carreras').update({ pago_confirmado: true }).eq('id', Number(b.dataset.confirmar));
      if (error) aviso(errorTexto(error), true); else { aviso('Pago confirmado'); adminCarreras(); }
    }));
    $panel().querySelectorAll('[data-devuelto]').forEach((b) => (b.onclick = async () => {
      const { error } = await sb.from('carreras').update({ cliente_dice_pago: false, pago_confirmado: false }).eq('id', Number(b.dataset.devuelto));
      if (error) aviso(errorTexto(error), true); else { aviso('Listo'); adminCarreras(); }
    }));
    $panel().querySelectorAll('[data-cancelar]').forEach((b) => (b.onclick = async () => {
      if (!confirm('¿Cancelar esta carrera?')) return;
      if (await rpc('avanzar_carrera', { p_id: Number(b.dataset.cancelar), p_estado: 'cancelada' })) adminCarreras();
    }));
  });
}

async function adminConductores() {
  clearInterval(st.timer);
  const { data } = await sb.from('saldos_conductores').select('*').order('activo').order('nombre');
  const lista = data || [];
  const pendientes = lista.filter((c) => !c.activo).length;
  const invitacion = `¡Hola! Te invito a ser conductor de Motorratón Santa Elena, la app para pedir moto en el pueblo. Regístrate aquí eligiendo "Soy conductor": ${enlaceApp()}`;
  $panel().innerHTML = `
    <a class="btn wa-btn btn-enlace" target="_blank" rel="noopener" href="${esc(waLibre(invitacion))}">Invitar conductores por WhatsApp</a>
    <p class="muted">${lista.length} conductores · ${lista.filter((c) => c.en_linea).length} en línea${pendientes ? ` · <strong>${pendientes} por aprobar</strong>` : ''}. Saldo positivo: tú le debes al conductor (su 80 % de lo pagado por Nequi). Negativo: él te debe (20 % de las carreras en efectivo).</p>
    ${lista.map((c) => `
      <div class="tarjeta ${c.activo ? '' : 'destacada'}">
        <div class="conductor sin-fondo"><div class="avatar">${inicial(c.nombre)}</div>
          <div style="flex:1"><strong>${esc(c.nombre)}</strong> <span class="placa">${esc(c.placa || '—')}</span><br>
          <span class="muted">${esc(c.telefono)} · ${c.carreras} carreras${c.estrellas ? ` · <span class="estrellas">★ ${String(c.estrellas).replace('.', ',')}</span>` : ''}</span></div>
          <span class="chip ${c.activo ? (c.en_linea ? '' : 'gris') : 'amarillo'}" style="flex:none">${c.activo ? (c.en_linea ? 'En línea' : 'Activo') : 'Por aprobar'}</span></div>
        <p class="saldo ${c.saldo > 0 ? 'favor' : c.saldo < 0 ? 'debe' : ''}">${c.saldo > 0 ? `Le debes <strong>${pesos(c.saldo)}</strong>` : c.saldo < 0 ? `Te debe <strong>${pesos(-c.saldo)}</strong>` : 'Al día'}</p>
        <div class="fila envolver">
          <button class="btn-chico ${c.activo ? 'sec' : ''}" data-activar="${c.conductor_id}" data-valor="${!c.activo}">${c.activo ? 'Desactivar' : 'Aprobar'}</button>
          ${c.saldo !== 0 ? `<button class="btn-chico sec" data-liquidar="${c.conductor_id}" data-saldo="${c.saldo}">${c.saldo > 0 ? 'Le pagué' : 'Me pagó'} ${pesos(Math.abs(c.saldo))}</button>` : ''}
          <a class="btn-chico wa" target="_blank" rel="noopener" href="${esc(wa(c.telefono, `Hola ${String(c.nombre).split(' ')[0]}, te escribe el administrador de Motorratón.`))}">WhatsApp</a>
        </div>
      </div>`).join('') || '<p class="muted">Aún no hay conductores. Invítalos con el botón de arriba.</p>'}`;
  $panel().querySelectorAll('[data-activar]').forEach((b) => (b.onclick = async () => {
    const activo = b.dataset.valor === 'true';
    if (activo && !confirm('¿Ya revisaste su cédula, licencia de conducción, SOAT y que la placa coincida? La app le muestra a los clientes que es un conductor verificado.')) return;
    const cambios = activo ? { activo } : { activo, en_linea: false };
    const { error } = await sb.from('perfiles').update(cambios).eq('id', b.dataset.activar);
    if (error) aviso(errorTexto(error), true); else { aviso(activo ? 'Conductor aprobado' : 'Conductor desactivado'); adminConductores(); }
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
    <p class="muted">El cliente escoge la zona de destino y paga el precio fijo de esa zona. Usa nombres que todos reconozcan (veredas, barrios, sitios conocidos).</p>
    ${st.zonas.map((z) => `
      <form class="tarjeta" data-zona="${z.id}">
        <div class="fila"><div><label for="zn${z.id}">Zona</label><input id="zn${z.id}" name="nombre" value="${esc(z.nombre)}" required></div>
        <div style="flex:0 0 120px"><label for="zp${z.id}">Precio</label><input id="zp${z.id}" name="precio" inputmode="numeric" value="${z.precio}" required></div></div>
        <label class="check"><input type="checkbox" name="activa" ${z.activa ? 'checked' : ''}> <span>Visible para los clientes</span></label>
        <button class="btn-chico" style="margin-top:8px">Guardar</button>
      </form>`).join('')}
    <form class="tarjeta destacada" id="nueva">
      <h3 style="margin-top:0">Agregar zona</h3>
      <div class="fila"><div><label for="nz">Zona</label><input id="nz" name="nombre" required placeholder="Ej: Vereda El Retiro"></div><div style="flex:0 0 120px"><label for="np">Precio</label><input id="np" name="precio" inputmode="numeric" required placeholder="8000"></div></div>
      <button class="btn-chico" style="margin-top:8px">Agregar</button>
    </form>`;
  $panel().querySelectorAll('[data-zona]').forEach((f) => (f.onsubmit = async (ev) => {
    ev.preventDefault();
    const precio = Number(soloDigitos(f.precio.value));
    if (!f.nombre.value.trim() || precio < 1000) return aviso('Revisa el nombre y el precio', true);
    const { error } = await sb.from('zonas').update({ nombre: f.nombre.value.trim(), precio, activa: f.activa.checked }).eq('id', Number(f.dataset.zona));
    if (error) aviso(errorTexto(error), true); else aviso('Guardado');
  }));
  const n = document.getElementById('nueva');
  n.onsubmit = async (ev) => {
    ev.preventDefault();
    const precio = Number(soloDigitos(n.precio.value));
    if (!n.nombre.value.trim() || precio < 1000) return aviso('Revisa el nombre y el precio', true);
    const { error } = await sb.from('zonas').insert({ nombre: n.nombre.value.trim(), precio });
    if (error) aviso(errorTexto(error), true); else adminZonas();
  };
}

function adminAjustes() {
  clearInterval(st.timer);
  const a = st.ajustes || {};
  const tieneSoporte = 'whatsapp_soporte' in a;
  const invitarClientes = `¡Ya llegó Motorratón Santa Elena! Pide tu moto desde el celular, con precio fijo y pago en efectivo o Nequi. Entra aquí: ${enlaceApp()}`;
  $panel().innerHTML = `
    <form class="tarjeta" id="f">
      <label for="a1" style="margin-top:0">Nombre de la app</label><input id="a1" name="nombre_app" value="${esc(a.nombre_app === 'MotoPiloto' ? NOMBRE : a.nombre_app)}" required>
      <label for="a2">Número Nequi que recibe los pagos</label><input id="a2" name="nequi_numero" inputmode="numeric" value="${esc(a.nequi_numero)}" placeholder="3001234567">
      <label for="a3">Titular de la cuenta Nequi</label><input id="a3" name="nequi_titular" value="${esc(a.nequi_titular)}">
      ${tieneSoporte ? `<label for="a5">WhatsApp de soporte <span class="muted">(clientes y conductores te escriben aquí)</span></label><input id="a5" name="whatsapp_soporte" inputmode="numeric" value="${esc(a.whatsapp_soporte)}" placeholder="3001234567">` : ''}
      <label for="a4">Comisión de la app (%)</label><input id="a4" name="comision_pct" inputmode="numeric" value="${a.comision_pct ?? 20}">
      <p class="muted">La comisión nueva aplica a las carreras que se pidan desde ahora.</p>
      <button class="btn">Guardar</button>
    </form>
    <div class="tarjeta">
      <h3 style="margin-top:0">Compartir la app</h3>
      <div class="nequi"><span class="enlace-app">${esc(enlaceApp())}</span><button class="btn-chico sec" id="copiar-enlace" type="button">Copiar</button></div>
      <a class="btn wa-btn btn-enlace" target="_blank" rel="noopener" href="${esc(waLibre(invitarClientes))}">Invitar clientes por WhatsApp</a>
      <p class="muted">Consejo: en el celular, abre el enlace en Safari o Chrome y toca "Agregar a inicio" para que quede como una app con el logo.</p>
    </div>`;
  document.getElementById('copiar-enlace').onclick = () => copiar(enlaceApp(), 'Enlace copiado');
  const f = document.getElementById('f');
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const cambios = { nombre_app: f.nombre_app.value.trim(), nequi_numero: soloDigitos(f.nequi_numero.value), nequi_titular: f.nequi_titular.value.trim(), comision_pct: Number(soloDigitos(f.comision_pct.value)) };
    if (tieneSoporte) cambios.whatsapp_soporte = soloDigitos(f.whatsapp_soporte.value);
    if (cambios.comision_pct > 50) return aviso('La comisión no debería pasar del 50 %', true);
    const { error } = await sb.from('ajustes').update(cambios).eq('id', 1);
    if (error) return aviso(errorTexto(error), true);
    st.ajustes = { ...a, ...cambios };
    document.title = cambios.nombre_app || NOMBRE;
    aviso('Ajustes guardados');
  };
}

iniciar();
