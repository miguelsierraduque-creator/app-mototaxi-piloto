-- Esquema de la prueba piloto (Supabase / PostgreSQL)
-- Pegar completo en Supabase > SQL Editor > New query > Run.

-- ============ Tablas ============

create table if not exists public.ajustes (
  id int primary key default 1 check (id = 1),
  nombre_app text not null default 'Motorratón Santa Elena',
  nequi_numero text not null default '',
  nequi_titular text not null default '',
  comision_pct int not null default 20 check (comision_pct between 0 and 100)
);
insert into public.ajustes (id) values (1) on conflict do nothing;

create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  telefono text not null unique,
  rol text not null default 'cliente' check (rol in ('cliente','conductor','admin')),
  placa text,
  activo boolean not null default false,   -- conductores: aprobado por el admin
  en_linea boolean not null default false,
  creado timestamptz not null default now()
);

create table if not exists public.zonas (
  id serial primary key,
  nombre text not null,
  precio int not null check (precio > 0),
  activa boolean not null default true
);

create table if not exists public.carreras (
  id bigserial primary key,
  cliente_id uuid not null references public.perfiles(id),
  conductor_id uuid references public.perfiles(id),
  recogida text not null,
  zona_id int not null references public.zonas(id),
  destino text not null,          -- nombre de la zona al momento de pedir
  nota text,
  precio int not null,
  comision int not null,          -- parte de la app
  metodo text not null check (metodo in ('efectivo','nequi')),
  estado text not null default 'buscando'
    check (estado in ('buscando','aceptada','en_camino','terminada','cancelada')),
  cliente_dice_pago boolean not null default false,   -- Nequi: el cliente marcó "ya pagué"
  pago_confirmado boolean not null default false,     -- Nequi: el admin vio el dinero
  creada timestamptz not null default now(),
  aceptada timestamptz,
  terminada timestamptz
);
create index if not exists carreras_estado_idx on public.carreras (estado);
create index if not exists carreras_conductor_idx on public.carreras (conductor_id);

-- Pagos entre Miguel y cada conductor (liquidaciones).
-- monto > 0: el admin le pagó al conductor.  monto < 0: el conductor le pagó al admin.
create table if not exists public.liquidaciones (
  id bigserial primary key,
  conductor_id uuid not null references public.perfiles(id),
  monto int not null,
  nota text,
  creada timestamptz not null default now()
);

-- ============ Funciones auxiliares ============

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and rol = 'admin');
$$;

create or replace function public.es_conductor_activo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and rol = 'conductor' and activo);
$$;

-- Crea el perfil al registrarse. Nunca permite registrarse como admin.
create or replace function public.nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'rol', 'cliente');
begin
  if r not in ('cliente','conductor') then r := 'cliente'; end if;
  insert into perfiles (id, nombre, telefono, rol, placa)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'nombre', 'Sin nombre'),
          coalesce(new.raw_user_meta_data->>'telefono', new.id::text),
          r,
          nullif(upper(trim(new.raw_user_meta_data->>'placa')), ''));
  return new;
end $$;
drop trigger if exists al_registrarse on auth.users;
create trigger al_registrarse after insert on auth.users
  for each row execute function public.nuevo_usuario();

-- ============ Acciones (RPC) ============

create or replace function public.pedir_carrera(p_recogida text, p_zona int, p_metodo text, p_nota text)
returns bigint language plpgsql security definer set search_path = public as $$
declare z zonas; pct int; nueva bigint;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if exists (select 1 from carreras where cliente_id = auth.uid()
             and estado in ('buscando','aceptada','en_camino')) then
    raise exception 'Ya tienes una carrera activa';
  end if;
  select * into z from zonas where id = p_zona and activa;
  if not found then raise exception 'Zona no válida'; end if;
  if p_metodo not in ('efectivo','nequi') then raise exception 'Método no válido'; end if;
  if length(trim(coalesce(p_recogida,''))) < 3 then raise exception 'Escribe dónde te recogen'; end if;
  select comision_pct into pct from ajustes where id = 1;
  insert into carreras (cliente_id, recogida, zona_id, destino, nota, precio, comision, metodo)
  values (auth.uid(), trim(p_recogida), z.id, z.nombre, nullif(trim(p_nota),''),
          z.precio, round(z.precio * pct / 100.0), p_metodo)
  returning id into nueva;
  return nueva;
end $$;

create or replace function public.aceptar_carrera(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_conductor_activo() then raise exception 'Tu cuenta de conductor no está activa'; end if;
  if exists (select 1 from carreras where conductor_id = auth.uid() and estado in ('aceptada','en_camino')) then
    raise exception 'Ya tienes una carrera en curso';
  end if;
  update carreras set conductor_id = auth.uid(), estado = 'aceptada', aceptada = now()
   where id = p_id and estado = 'buscando';
  if not found then raise exception 'Otro conductor ya tomó esta carrera'; end if;
end $$;

create or replace function public.avanzar_carrera(p_id bigint, p_estado text) returns void
language plpgsql security definer set search_path = public as $$
declare c carreras;
begin
  select * into c from carreras where id = p_id;
  if not found then raise exception 'Carrera no encontrada'; end if;
  if p_estado = 'cancelada' then
    if c.estado in ('terminada','cancelada') then raise exception 'La carrera ya terminó'; end if;
    if c.cliente_id = auth.uid() or es_admin() then
      update carreras set estado = 'cancelada' where id = p_id;
    elsif c.conductor_id = auth.uid() then
      -- el conductor la suelta y vuelve a quedar disponible
      update carreras set estado = 'buscando', conductor_id = null, aceptada = null where id = p_id;
    else raise exception 'No autorizado'; end if;
    return;
  end if;
  if c.conductor_id is distinct from auth.uid() then raise exception 'No autorizado'; end if;
  if p_estado = 'en_camino' and c.estado = 'aceptada' then
    update carreras set estado = 'en_camino' where id = p_id;
  elsif p_estado = 'terminada' and c.estado in ('aceptada','en_camino') then
    update carreras set estado = 'terminada', terminada = now() where id = p_id;
  else raise exception 'Cambio de estado no válido'; end if;
end $$;

create or replace function public.marcar_pagado_nequi(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update carreras set cliente_dice_pago = true
   where id = p_id and cliente_id = auth.uid() and metodo = 'nequi';
end $$;

create or replace function public.poner_en_linea(p_en_linea boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_en_linea and not es_conductor_activo() then
    raise exception 'Tu cuenta de conductor aún no ha sido aprobada';
  end if;
  update perfiles set en_linea = p_en_linea where id = auth.uid() and rol = 'conductor';
end $$;

-- Saldo de cada conductor con la app.
-- saldo > 0: Miguel le debe al conductor.  saldo < 0: el conductor le debe a Miguel.
create or replace view public.saldos_conductores with (security_invoker = true) as
select p.id as conductor_id, p.nombre, p.telefono, p.placa, p.activo, p.en_linea,
  coalesce(sum(case when c.metodo = 'nequi' and c.pago_confirmado then c.precio - c.comision end), 0)::int as nequi_a_favor,
  coalesce(sum(case when c.metodo = 'efectivo' then c.comision end), 0)::int as efectivo_debe,
  coalesce((select sum(l.monto) from liquidaciones l where l.conductor_id = p.id), 0)::int as liquidado,
  count(c.id)::int as carreras,
  (coalesce(sum(case when c.metodo = 'nequi' and c.pago_confirmado then c.precio - c.comision end), 0)
   - coalesce(sum(case when c.metodo = 'efectivo' then c.comision end), 0)
   - coalesce((select sum(l.monto) from liquidaciones l where l.conductor_id = p.id), 0))::int as saldo
from perfiles p
left join carreras c on c.conductor_id = p.id and c.estado = 'terminada'
where p.rol = 'conductor'
group by p.id;

-- ============ Seguridad (RLS) ============

alter table public.ajustes enable row level security;
alter table public.perfiles enable row level security;
alter table public.zonas enable row level security;
alter table public.carreras enable row level security;
alter table public.liquidaciones enable row level security;

drop policy if exists ajustes_leer on public.ajustes;
create policy ajustes_leer on public.ajustes for select to authenticated using (true);
drop policy if exists ajustes_admin on public.ajustes;
create policy ajustes_admin on public.ajustes for update to authenticated using (es_admin());

drop policy if exists zonas_leer on public.zonas;
create policy zonas_leer on public.zonas for select to authenticated using (true);
drop policy if exists zonas_admin on public.zonas;
create policy zonas_admin on public.zonas for all to authenticated using (es_admin()) with check (es_admin());

-- Perfiles: cada quien ve el suyo; el admin ve todos; se ven los perfiles
-- de la contraparte en una carrera compartida (nombre, teléfono, placa).
drop policy if exists perfiles_leer on public.perfiles;
create policy perfiles_leer on public.perfiles for select to authenticated using (
  id = auth.uid() or es_admin() or exists (
    select 1 from carreras c where
      (c.cliente_id = auth.uid() and c.conductor_id = perfiles.id) or
      (c.conductor_id = auth.uid() and c.cliente_id = perfiles.id)));
drop policy if exists perfiles_admin on public.perfiles;
create policy perfiles_admin on public.perfiles for update to authenticated using (es_admin());

-- Carreras: el cliente ve las suyas; el conductor activo ve las que buscan conductor y las suyas.
drop policy if exists carreras_leer on public.carreras;
create policy carreras_leer on public.carreras for select to authenticated using (
  cliente_id = auth.uid() or conductor_id = auth.uid() or es_admin()
  or (estado = 'buscando' and es_conductor_activo()));
drop policy if exists carreras_admin on public.carreras;
create policy carreras_admin on public.carreras for update to authenticated using (es_admin());

drop policy if exists liq_leer on public.liquidaciones;
create policy liq_leer on public.liquidaciones for select to authenticated using (
  conductor_id = auth.uid() or es_admin());
drop policy if exists liq_admin on public.liquidaciones;
create policy liq_admin on public.liquidaciones for insert to authenticated with check (es_admin());

-- Acceso por la API (necesario si el proyecto no da acceso automático a tablas nuevas).
-- Lo que cada usuario puede ver o cambiar lo limitan las reglas RLS de arriba.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.es_admin, public.es_conductor_activo to authenticated;

-- Funciones: solo usuarios con sesión.
revoke execute on function public.pedir_carrera, public.aceptar_carrera, public.avanzar_carrera,
  public.marcar_pagado_nequi, public.poner_en_linea from anon, public;
grant execute on function public.pedir_carrera, public.aceptar_carrera, public.avanzar_carrera,
  public.marcar_pagado_nequi, public.poner_en_linea to authenticated;

-- ============ Datos iniciales (editables desde el panel) ============
insert into public.zonas (nombre, precio)
select * from (values ('Dentro del pueblo', 6000), ('Barrios de las afueras', 8000), ('Veredas cercanas', 10000)) v
where not exists (select 1 from public.zonas);

-- Para volverte administrador después de registrarte en la app, cambia el número y ejecuta:
-- update public.perfiles set rol = 'admin', activo = true where telefono = '3001234567';
