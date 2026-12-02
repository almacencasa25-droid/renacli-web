-- First production pilot: collect an existing registration without extending it.
create table public.renacli_ordenes_pago (
 id uuid primary key default gen_random_uuid(),
 tipo text not null check (tipo in ('alta','renovacion','regularizacion')),
 consulta_id bigint references public.consultas_contacto(id) on delete restrict,
 matriculado_id bigint references public.matriculados(id) on delete restrict,
 matricula_snapshot text,
 vencimiento_snapshot date,
 acreditacion_snapshot date,
 importe numeric(12,2) not null check (importe > 0),
 estado text not null default 'pendiente' check (estado in ('pendiente','pagado','aplicado','revision','cancelado')),
 orden_mp_id text unique,
 vendedor_mp_id text,
 enlace text,
 pago_id text unique,
 estado_proveedor text,
 detalle text,
 creado_en timestamptz not null default now(),
 pagado_en timestamptz,
 aplicado_en timestamptz,
 check ((tipo='alta' and consulta_id is not null and matriculado_id is null) or
        (tipo in ('renovacion','regularizacion') and matriculado_id is not null and matricula_snapshot is not null and vencimiento_snapshot is not null))
);
alter table public.renacli_ordenes_pago enable row level security;
revoke all on public.renacli_ordenes_pago from public, anon, authenticated;
grant select,insert,update on public.renacli_ordenes_pago to service_role;
create unique index renacli_pago_alta_abierta on public.renacli_ordenes_pago(consulta_id) where tipo='alta' and estado <> 'cancelado';
create unique index renacli_pago_renovacion_abierta on public.renacli_ordenes_pago(matriculado_id) where tipo='renovacion' and estado in ('pendiente','pagado','revision');
create unique index renacli_pago_regularizacion_unica on public.renacli_ordenes_pago(matriculado_id,vencimiento_snapshot) where tipo='regularizacion' and estado <> 'cancelado';
create function public.renacli_aplicar_pago(p_orden uuid,p_pago text,p_importe numeric,p_estado text)
returns text language plpgsql security invoker set search_path='' as $$
declare
 o public.renacli_ordenes_pago%rowtype;
 m public.matriculados%rowtype;
begin
 select * into o from public.renacli_ordenes_pago where id=p_orden for update;
 if not found then return 'desconocido'; end if;
 if p_pago is null or p_pago !~ '^ORD[0-9A-Z]{20,40}$' or p_pago like 'ORDTST%' or o.orden_mp_id is distinct from p_pago or o.vendedor_mp_id is null then return 'invalido'; end if;
 if o.tipo <> 'regularizacion' then return 'no_habilitado'; end if;
 if p_estado in ('refunded','partially_refunded','charged_back','in_mediation') then
   update public.renacli_ordenes_pago set estado='revision',estado_proveedor=p_estado,detalle='Reembolso o disputa: revisar manualmente.' where id=o.id;
   return 'revision';
 end if;
 if p_estado='canceled' and o.estado='pendiente' then
   update public.renacli_ordenes_pago set estado='cancelado',estado_proveedor=p_estado where id=o.id;
   return 'cancelado';
 end if;
 if p_estado is distinct from 'approved' then
   if o.estado='pendiente' then update public.renacli_ordenes_pago set estado_proveedor=p_estado where id=o.id; end if;
   return 'no_aprobado';
 end if;
 if o.pago_id=p_pago then return o.estado; end if;
 if p_importe is null or o.importe <> p_importe or o.estado <> 'pendiente' then
   update public.renacli_ordenes_pago set estado='revision',pago_id=p_pago,estado_proveedor=p_estado,detalle='Importe o estado de orden no coincide.' where id=o.id;
   return 'revision';
 end if;
 select * into m from public.matriculados where id=o.matriculado_id for update;
 if not found or m.estado is distinct from 'vigente' or m.numero_matricula is distinct from o.matricula_snapshot
    or m.fecha_vencimiento is distinct from o.vencimiento_snapshot
    or m.fecha_ultima_acreditacion is distinct from o.acreditacion_snapshot then
   update public.renacli_ordenes_pago set estado='revision',pago_id=p_pago,estado_proveedor=p_estado,pagado_en=now(),detalle='Pago recibido. Matrícula cambió; revisar manualmente.' where id=o.id;
   return 'revision';
 end if;
 update public.renacli_ordenes_pago set estado='aplicado',pago_id=p_pago,estado_proveedor=p_estado,pagado_en=now(),aplicado_en=now(),detalle='Pago de matrícula acreditado. Vencimiento original conservado.' where id=o.id;
 return 'aplicado';
end $$;
revoke all on function public.renacli_aplicar_pago(uuid,text,numeric,text) from public,anon,authenticated;
grant execute on function public.renacli_aplicar_pago(uuid,text,numeric,text) to service_role;
