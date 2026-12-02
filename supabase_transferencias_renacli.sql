create table if not exists public.renacli_transferencia_config (
 id integer primary key check(id=1), alias text not null check(alias ~ '^[A-Za-z0-9.-]{6,20}$'), titular text not null check(length(btrim(titular)) between 2 and 150), actualizado_en timestamptz not null default now()
);
alter table public.renacli_transferencia_config enable row level security;
revoke all on public.renacli_transferencia_config from public,anon,authenticated;
grant select,insert,update on public.renacli_transferencia_config to service_role;
alter table public.renacli_ordenes_pago
 add column if not exists canal_pago text not null default 'link' check(canal_pago in ('link','transferencia')),
 add column if not exists transferencia_token uuid unique,
 add column if not exists transferencia_alias text,
 add column if not exists transferencia_titular text,
 add column if not exists transferencia_aviso_en timestamptz,
 add column if not exists transferencia_referencia text,
 add column if not exists transferencia_operacion text unique;
-- Only the verified administrator can invoke this from the backend.
create or replace function public.renacli_confirmar_transferencia(p_id uuid,p_operacion text,p_importe numeric,p_fecha date)
returns text language plpgsql set search_path='' as $$
declare o public.renacli_ordenes_pago%rowtype; m public.matriculados%rowtype;
begin
 if p_operacion is null or btrim(p_operacion) !~ '^[A-Za-z0-9_-]{4,100}$' or p_fecha is null or p_fecha>(now() at time zone 'America/Argentina/Buenos_Aires')::date then return 'datos'; end if;
 select * into o from public.renacli_ordenes_pago where id=p_id for update;
 if not found or o.canal_pago<>'transferencia' or o.estado<>'pendiente' or o.tipo<>'regularizacion' or o.orden_mp_id is not null or o.enlace is not null or o.importe is distinct from p_importe or p_fecha<(o.creado_en at time zone 'America/Argentina/Buenos_Aires')::date then return 'datos'; end if;
 select * into m from public.matriculados where id=o.matriculado_id for update;
 if not found or m.estado is distinct from 'vigente' or m.numero_matricula is distinct from o.matricula_snapshot or m.fecha_vencimiento is distinct from o.vencimiento_snapshot or m.fecha_ultima_acreditacion is distinct from o.acreditacion_snapshot then return 'revision'; end if;
 if exists(select 1 from public.renacli_ordenes_pago where transferencia_operacion=upper(btrim(p_operacion)) or pago_id=btrim(p_operacion)) then return 'duplicado'; end if;
 update public.renacli_ordenes_pago set estado='pagado_manual',fecha_contable=p_fecha,origen_contable='cuenta',medio_contable='Transferencia directa',transferencia_operacion=upper(btrim(p_operacion)),aplicado_en=now(),detalle='Transferencia comprobada en cuenta por Administración. Vencimiento conservado.' where id=o.id;
 return 'confirmado';
exception when unique_violation then return 'duplicado';
end $$;
revoke execute on function public.renacli_confirmar_transferencia(uuid,text,numeric,date) from public,anon,authenticated;
grant execute on function public.renacli_confirmar_transferencia(uuid,text,numeric,date) to service_role;
