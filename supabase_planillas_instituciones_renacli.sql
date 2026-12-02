create table if not exists public.renacli_planillas_institucionales (
 id uuid primary key default gen_random_uuid(),
 tipo text not null check(tipo in ('plantilla','recepcion')),
 institucion text not null check(char_length(institucion) between 1 and 200),
 nombre_archivo text not null check(char_length(nombre_archivo) between 1 and 200),
 ruta text not null unique,
 bytes integer not null check(bytes between 1 and 2097152),
 observaciones text not null default '' check(char_length(observaciones)<=1000),
 estado text not null default 'pendiente' check(estado in ('pendiente','revisado')),
 creado_en timestamptz not null default now(),
 revisado_en timestamptz
);
alter table public.renacli_planillas_institucionales enable row level security;
revoke all on public.renacli_planillas_institucionales from public,anon,authenticated;
grant select,insert,update on public.renacli_planillas_institucionales to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('renacli-planillas-instituciones','renacli-planillas-instituciones',false,2097152,array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict(id) do nothing;
