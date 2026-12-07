begin;
create table public.renacli_drive_conexion (
 id smallint primary key check (id=1),
 configuracion_id uuid not null default gen_random_uuid(),
 cliente_id text,
 cliente_secreto_cifrado text,
 cuenta_email text,
 cuenta_sub text,
 cliente_activo_id text,
 cliente_activo_secreto_cifrado text,
 refresh_cifrado text,
 carpeta_id text,
 archivo_prueba_id text,
 verificado_en timestamptz,
 actualizado_en timestamptz not null default now(),
 constraint renacli_drive_config_par check ((cliente_id is null)=(cliente_secreto_cifrado is null))
);
insert into public.renacli_drive_conexion(id) values(1);
alter table public.renacli_drive_conexion enable row level security;
revoke all on public.renacli_drive_conexion from public,anon,authenticated;
grant select,update on public.renacli_drive_conexion to service_role;
commit;
