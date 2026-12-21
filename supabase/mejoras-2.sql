-- Mejoras 2: chat entre cliente y conductor durante la carrera.
-- Se puede ejecutar varias veces sin problema.

create table if not exists public.mensajes (
  id bigserial primary key,
  carrera_id bigint not null references public.carreras(id) on delete cascade,
  autor_id uuid not null default auth.uid() references public.perfiles(id),
  texto text not null check (length(trim(texto)) between 1 and 500),
  creado timestamptz not null default now()
);
create index if not exists mensajes_carrera_idx on public.mensajes (carrera_id, id);

alter table public.mensajes enable row level security;

-- Leen el chat: el cliente y el conductor de esa carrera, y el administrador.
drop policy if exists mensajes_leer on public.mensajes;
create policy mensajes_leer on public.mensajes for select to authenticated using (
  es_admin() or exists (select 1 from carreras c where c.id = mensajes.carrera_id
    and (c.cliente_id = auth.uid() or c.conductor_id = auth.uid())));

-- Escriben solo los dos participantes, y solo mientras la carrera está en curso.
drop policy if exists mensajes_escribir on public.mensajes;
create policy mensajes_escribir on public.mensajes for insert to authenticated with check (
  autor_id = auth.uid() and exists (select 1 from carreras c where c.id = mensajes.carrera_id
    and c.estado in ('aceptada','en_camino')
    and (c.cliente_id = auth.uid() or c.conductor_id = auth.uid())));

grant select, insert on public.mensajes to authenticated;
grant usage, select on sequence public.mensajes_id_seq to authenticated;
