# Motorratón Santa Elena — prueba piloto

App web para conectar conductores de moto con clientes en Santa Elena (Valle del Cauca).
Funciona en el navegador del celular, sin instalar nada. Sin GPS: el cliente escribe dónde lo
recogen y elige la zona de destino, que tiene precio fijo.

## Qué hace

- **Cliente**: se registra con su celular y un PIN, pide una moto, ve el precio, paga en efectivo o por Nequi,
  ve el nombre y la placa del conductor y lo puede llamar o escribirle por WhatsApp.
- **Conductor**: se registra con su placa, espera aprobación, se conecta, ve las solicitudes, acepta,
  termina la carrera y ve sus cuentas con la app.
- **Administrador**: aprueba conductores, confirma pagos Nequi, ve cuánto le debe a cada conductor
  (80 % de lo pagado por Nequi) y cuánto le deben (20 % de las carreras en efectivo), registra los pagos,
  edita zonas, precios, comisión y el número Nequi.

## Puesta en marcha (una sola vez)

1. **Supabase** (base de datos gratis): crear proyecto en supabase.com.
   - SQL Editor → New query → pegar todo `supabase/schema.sql` → Run. Luego, en otras consultas, `supabase/mejoras-1.sql` y `supabase/mejoras-2.sql` → Run.
   - Authentication → Sign In / Providers → Email: **desactivar "Confirm email"**
     (el usuario es el número de celular; no se envían correos).
   - Settings → API: copiar **Project URL** y la clave **anon public** en `docs/config.js`.
2. **Publicar**: GitHub Pages sirve la carpeta `docs/` de la rama `main`
3. Abrir la app, registrarse como cliente con tu celular y luego, en Supabase → SQL Editor, ejecutar:
   `update public.perfiles set rol = 'admin', activo = true where telefono = 'TU_CELULAR';`
4. En la app (pestaña Ajustes) poner el número Nequi, el titular y el nombre de la app.
5. Compartir el enlace con los conductores; aprobarlos en la pestaña Conductores.

## Estructura

- `docs/` página estática (HTML, CSS, JS sin compilación). Usa `@supabase/supabase-js` desde CDN.
- `supabase/schema.sql` tablas, reglas de seguridad (RLS) y funciones de la app.

## Límites del piloto

- Sin GPS ni mapa. Las actualizaciones llegan cada 4 segundos con la página abierta.
- Pagos Nequi se confirman a mano en el panel. Más adelante: pasarela (p. ej. Wompi) para automatizarlo.
- Si un usuario olvida el PIN, el administrador lo restablece en Supabase → Authentication → Users.
