-- Registro nuevo, separado de los convenios históricos de renacli_instituciones.
begin;
create table if not exists public.renacli_convenios_numerados (
 id uuid primary key default gen_random_uuid(),
 folio bigint generated always as identity,
 anio integer not null default (extract(year from now() at time zone 'America/Argentina/Buenos_Aires')::int),
 numero text generated always as ('RNC-CV-' || anio::text || '-' || case when folio<10000 then lpad(folio::text,4,'0') else folio::text end) stored unique,
 modalidad text not null check (modalidad in ('digital','papel')),
 estado text not null default 'reservado' check (estado in ('reservado','vigente','finalizado','anulado')),
 institucion_id uuid references public.renacli_instituciones(id),
 institucion text not null default '' check (char_length(institucion)<=200),
 datos jsonb not null default '{}'::jsonb,
 archivo_ruta text,
 archivo_sha256 text check (archivo_sha256 is null or archivo_sha256 ~ '^[a-f0-9]{64}$'),
 fecha_firma date,
 creado_en timestamptz not null default now(),
 firmado_en timestamptz,
 cerrado_en timestamptz,
 motivo_cierre text,
 constraint convenio_documento_coherente check (
   (archivo_ruta is null and archivo_sha256 is null and firmado_en is null and fecha_firma is null)
   or (archivo_ruta is not null and archivo_sha256 is not null and firmado_en is not null and fecha_firma is not null and length(trim(institucion))>0)
 ),
 constraint convenio_estado_coherente check (
   (estado='reservado' and archivo_ruta is null)
   or (estado in ('vigente','finalizado') and archivo_ruta is not null)
   or estado='anulado'
 ),
 constraint convenio_cierre_coherente check (
   (estado in ('anulado','finalizado') and cerrado_en is not null and length(trim(coalesce(motivo_cierre,'')))>0)
   or (estado in ('reservado','vigente') and cerrado_en is null and motivo_cierre is null)
 )
);
create index if not exists renacli_convenios_numerados_inst_idx on public.renacli_convenios_numerados(institucion_id);
create index if not exists renacli_convenios_numerados_creado_idx on public.renacli_convenios_numerados(creado_en desc);
alter table public.renacli_convenios_numerados enable row level security;
revoke all on public.renacli_convenios_numerados from public,anon,authenticated;
grant select, insert, update on public.renacli_convenios_numerados to service_role;
revoke all on sequence public.renacli_convenios_numerados_folio_seq from public,anon,authenticated;
grant usage,select on sequence public.renacli_convenios_numerados_folio_seq to service_role;

create or replace function public.renacli_convenio_proteger() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
 if new.id is distinct from old.id or new.folio is distinct from old.folio or new.anio is distinct from old.anio or new.modalidad is distinct from old.modalidad or new.creado_en is distinct from old.creado_en then
   raise exception 'Identidad de convenio inmutable';
 end if;
 if old.estado in ('finalizado','anulado') then raise exception 'Convenio cerrado'; end if;
 if old.estado='vigente' then
   if new.estado not in ('finalizado','anulado') then raise exception 'Convenio firmado inmutable'; end if;
   if new.institucion_id is distinct from old.institucion_id or new.institucion is distinct from old.institucion or new.datos is distinct from old.datos or new.archivo_ruta is distinct from old.archivo_ruta or new.archivo_sha256 is distinct from old.archivo_sha256 or new.fecha_firma is distinct from old.fecha_firma or new.firmado_en is distinct from old.firmado_en then
      raise exception 'No se puede modificar el documento firmado';
   end if;
 elsif old.estado='reservado' and new.estado not in ('vigente','anulado') then
   raise exception 'Transición inválida';
 end if;
 return new;
end;
$$;
revoke all on function public.renacli_convenio_proteger() from public,anon,authenticated;
drop trigger if exists renacli_convenio_proteger on public.renacli_convenios_numerados;
create trigger renacli_convenio_proteger before update on public.renacli_convenios_numerados for each row execute function public.renacli_convenio_proteger();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('renacli-convenios-numerados','renacli-convenios-numerados',false,4000000,array['application/pdf'])
on conflict(id) do nothing;
commit;
