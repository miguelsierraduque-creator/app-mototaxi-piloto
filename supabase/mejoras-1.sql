-- Mejoras 1: calificaciones, conductores en línea, WhatsApp de soporte, aceptación de datos.
-- Se puede ejecutar varias veces sin problema.

alter table public.ajustes add column if not exists whatsapp_soporte text not null default '';

alter table public.carreras add column if not exists calificacion int check (calificacion between 1 and 5);
alter table public.carreras add column if not exists comentario text;

alter table public.perfiles add column if not exists acepto_datos timestamptz;

-- Guarda la aceptación del tratamiento de datos (Ley 1581 de 2012) al registrarse.
create or replace function public.nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'rol', 'cliente');
begin
  if r not in ('cliente','conductor') then r := 'cliente'; end if;
  insert into perfiles (id, nombre, telefono, rol, placa, acepto_datos)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'nombre', 'Sin nombre'),
          coalesce(new.raw_user_meta_data->>'telefono', new.id::text),
          r,
          nullif(upper(trim(new.raw_user_meta_data->>'placa')), ''),
          case when new.raw_user_meta_data->>'acepto_datos' = 'si' then now() end);
  return new;
end $$;

-- El cliente califica una carrera terminada (una sola vez).
create or replace function public.calificar_carrera(p_id bigint, p_estrellas int, p_comentario text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_estrellas not between 1 and 5 then raise exception 'Calificación no válida'; end if;
  update carreras set calificacion = p_estrellas, comentario = nullif(left(trim(coalesce(p_comentario,'')), 300), '')
   where id = p_id and cliente_id = auth.uid() and estado = 'terminada' and calificacion is null;
  if not found then raise exception 'No se pudo calificar esta carrera'; end if;
end $$;

-- Promedio de estrellas de un conductor (lo ven el cliente, el conductor y el admin).
create or replace function public.reputacion_conductor(p_conductor uuid)
returns table (promedio numeric, calificaciones int, carreras int)
language sql stable security definer set search_path = public as $$
  select round(avg(calificacion)::numeric, 1), count(calificacion)::int, count(*)::int
    from carreras where conductor_id = p_conductor and estado = 'terminada';
$$;

-- Cuántos conductores están conectados ahora (sin mostrar quiénes).
create or replace function public.conductores_en_linea() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from perfiles where rol = 'conductor' and activo and en_linea;
$$;

revoke execute on function public.calificar_carrera, public.reputacion_conductor, public.conductores_en_linea from anon, public;
grant execute on function public.calificar_carrera, public.reputacion_conductor, public.conductores_en_linea to authenticated;

-- El saldo por conductor ahora incluye su promedio de estrellas.
drop view if exists public.saldos_conductores;
create view public.saldos_conductores with (security_invoker = true) as
select p.id as conductor_id, p.nombre, p.telefono, p.placa, p.activo, p.en_linea,
  coalesce(sum(case when c.metodo = 'nequi' and c.pago_confirmado then c.precio - c.comision end), 0)::int as nequi_a_favor,
  coalesce(sum(case when c.metodo = 'efectivo' then c.comision end), 0)::int as efectivo_debe,
  coalesce((select sum(l.monto) from liquidaciones l where l.conductor_id = p.id), 0)::int as liquidado,
  count(c.id)::int as carreras,
  round(avg(c.calificacion)::numeric, 1) as estrellas,
  (coalesce(sum(case when c.metodo = 'nequi' and c.pago_confirmado then c.precio - c.comision end), 0)
   - coalesce(sum(case when c.metodo = 'efectivo' then c.comision end), 0)
   - coalesce((select sum(l.monto) from liquidaciones l where l.conductor_id = p.id), 0))::int as saldo
from perfiles p
left join carreras c on c.conductor_id = p.id and c.estado = 'terminada'
where p.rol = 'conductor'
group by p.id;
grant select on public.saldos_conductores to authenticated;

update public.ajustes set nombre_app = 'Motorratón Santa Elena' where nombre_app = 'MotoPiloto';
