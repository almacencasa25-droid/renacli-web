create table if not exists public.renacli_historial_acceso_app (
 id bigint generated always as identity primary key,
 matriculado_id bigint not null,
 evento text not null check(evento in ('creada','eliminada','clave_reemplazada','dispositivo_vinculado','dispositivo_desvinculado','dispositivo_cambiado','habilitada','deshabilitada')),
 fecha timestamptz not null default now()
);
alter table public.renacli_historial_acceso_app enable row level security;
revoke all on public.renacli_historial_acceso_app from public,anon,authenticated;
grant select on public.renacli_historial_acceso_app to service_role;

create or replace function public.renacli_auditar_acceso_app()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='INSERT' then
  insert into public.renacli_historial_acceso_app(matriculado_id,evento) values(new.matriculado_id,'creada');
  return new;
 elsif TG_OP='DELETE' then
  insert into public.renacli_historial_acceso_app(matriculado_id,evento) values(old.matriculado_id,'eliminada');
  return old;
 end if;
 if old.clave_hash is distinct from new.clave_hash then
  insert into public.renacli_historial_acceso_app(matriculado_id,evento) values(new.matriculado_id,'clave_reemplazada');
 end if;
 if old.dispositivo_id is distinct from new.dispositivo_id then
  insert into public.renacli_historial_acceso_app(matriculado_id,evento) values(new.matriculado_id,case when new.dispositivo_id is null then 'dispositivo_desvinculado' when old.dispositivo_id is null then 'dispositivo_vinculado' else 'dispositivo_cambiado' end);
 end if;
 if old.habilitada is distinct from new.habilitada then
  insert into public.renacli_historial_acceso_app(matriculado_id,evento) values(new.matriculado_id,case when new.habilitada then 'habilitada' else 'deshabilitada' end);
 end if;
 return new;
end $$;
revoke all on function public.renacli_auditar_acceso_app() from public,anon,authenticated;
create or replace trigger renacli_auditar_acceso_app after insert or update or delete on public.credenciales_app_tecnico for each row execute function public.renacli_auditar_acceso_app();

create or replace function public.renacli_proteger_acceso_vigente()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if TG_TABLE_NAME='matriculados' then
  if lower(coalesce(old.estado,''))='vigente' and exists(select 1 from public.credenciales_app_tecnico c where c.matriculado_id=old.id) then
   raise exception 'No se puede eliminar un matriculado vigente con acceso a la app. Revisar administrativamente.';
  end if;
 else
  if exists(select 1 from public.matriculados m where m.id=old.matriculado_id and lower(coalesce(m.estado,''))='vigente') then
   raise exception 'No se puede eliminar el acceso de una matrícula vigente. Utilizar el procedimiento de reemplazo de clave.';
  end if;
 end if;
 return old;
end $$;
revoke all on function public.renacli_proteger_acceso_vigente() from public,anon,authenticated;
create or replace trigger renacli_proteger_acceso_vigente before delete on public.credenciales_app_tecnico for each row execute function public.renacli_proteger_acceso_vigente();
create or replace trigger renacli_proteger_matriculado_vigente before delete on public.matriculados for each row execute function public.renacli_proteger_acceso_vigente();
