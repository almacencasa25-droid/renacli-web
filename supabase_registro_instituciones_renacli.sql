-- Registro privado de instituciones colaboradoras y control de publicación.
create table if not exists public.renacli_instituciones (
 id uuid primary key default gen_random_uuid(),
 nombre text not null check(char_length(trim(nombre)) between 1 and 200),
 responsable text not null default '' check(char_length(responsable)<=200),
 provincia text not null default '' check(char_length(provincia)<=100),
 localidad text not null default '' check(char_length(localidad)<=100),
 whatsapp text not null default '' check(whatsapp='' or whatsapp ~ '^[1-9][0-9]{9,14}$'),
 correo text not null default '' check(char_length(correo)<=254),
 sitio text not null default '' check(char_length(sitio)<=500),
 descripcion text not null default '' check(char_length(descripcion)<=1500),
 observaciones text not null default '' check(char_length(observaciones)<=3000),
 descuento numeric(5,2) check(descuento between 0 and 100),
 estado text not null default 'en_gestion' check(estado in ('en_gestion','vigente','finalizado')),
 publicada boolean not null default false,
 logo_ruta text,
 convenio_ruta text,
 convenio_nombre text,
 creado_en timestamptz not null default now(),
 actualizado_en timestamptz not null default now()
);
create unique index if not exists renacli_instituciones_nombre_unico on public.renacli_instituciones(lower(trim(nombre)));
alter table public.renacli_instituciones enable row level security;
revoke all on public.renacli_instituciones from public,anon,authenticated;
grant select,insert,update on public.renacli_instituciones to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('renacli-convenios-instituciones','renacli-convenios-instituciones',false,2097152,array['image/webp','application/pdf'])
on conflict(id) do nothing;
alter table public.renacli_planillas_institucionales add column if not exists institucion_id uuid references public.renacli_instituciones(id) on delete set null;
create index if not exists renacli_planillas_institucion_id_idx on public.renacli_planillas_institucionales(institucion_id);
insert into public.renacli_instituciones(nombre,whatsapp,sitio,descripcion,estado,publicada,logo_ruta)
values('ENFRI.AR Refrigeración','5491138473222','https://www.enfriar.com.ar/','Formación y capacitación técnica en refrigeración, aire acondicionado y climatización. Su colaboración con RENACLI busca impulsar la profesionalización del sector y facilitar el acceso a la acreditación de técnicos.','vigente',true,'original:enfriar')
on conflict do nothing;
