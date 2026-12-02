-- Administración interna: tarifas, caja, constancias y liquidación de socios.
create table public.renacli_valores (
 codigo text primary key check(codigo in ('alta','renovacion','base_inverter','base_superior','inverter_superior')),
 importe numeric(12,2) check(importe is null or importe>0),
 descuento numeric(5,2) not null default 0 check(descuento between 0 and 100),
 actualizado_en timestamptz not null default now()
);
insert into public.renacli_valores(codigo) values ('alta'),('renovacion'),('base_inverter'),('base_superior'),('inverter_superior');
create table public.renacli_socios_config (
 id integer primary key check(id=1),
 socio1 text not null default 'Socio 1' check(length(btrim(socio1)) between 1 and 100),
 socio2 text not null default 'Socio 2' check(length(btrim(socio2)) between 1 and 100)
);
insert into public.renacli_socios_config(id) values(1);
create table public.renacli_movimientos (
 id uuid primary key default gen_random_uuid(),
 fecha date not null,
 tipo text not null check(tipo in ('egreso','retiro')),
 detalle text not null check(length(btrim(detalle)) between 3 and 500),
 importe numeric(12,2) not null check(importe>0),
 origen text not null check(origen in ('cuenta','socio1','socio2')),
 creado_en timestamptz not null default now(),
 anulado_en timestamptz,
 check(tipo<>'retiro' or origen in ('socio1','socio2'))
);
create index renacli_movimientos_fecha on public.renacli_movimientos(fecha);
alter table public.renacli_valores enable row level security;
alter table public.renacli_socios_config enable row level security;
alter table public.renacli_movimientos enable row level security;
revoke all on public.renacli_valores, public.renacli_socios_config, public.renacli_movimientos from public,anon,authenticated;
grant select,update on public.renacli_valores,public.renacli_socios_config to service_role;
grant select,insert,update on public.renacli_movimientos to service_role;

alter table public.renacli_ordenes_pago
 add column fecha_contable date,
 add column origen_contable text check(origen_contable in ('cuenta','socio1','socio2')),
 add column medio_contable text check(medio_contable is null or length(btrim(medio_contable)) between 1 and 100),
 add column comprobante_numero text unique,
 add column comprobante_emitido_en timestamptz,
 add column comprobante_titular text,
 add column comprobante_ciudad text,
 add column comprobante_concepto text,
 drop constraint renacli_ordenes_pago_importe_check,
 add constraint renacli_ordenes_pago_importe_check check(
 (estado='bonificado' and importe is not null and importe=0 and tipo='regularizacion' and orden_mp_id is null and pago_id is null and enlace is null and vendedor_mp_id is null and pagado_en is null and aplicado_en is not null and nullif(btrim(detalle),'') is not null)
 or (estado='pagado_manual' and tipo='regularizacion' and orden_mp_id is null and pago_id is null and enlace is null and vendedor_mp_id is null and pagado_en is null and nullif(btrim(detalle),'') is not null and ((importe is null and fecha_contable is null and origen_contable is null and medio_contable is null) or (importe is not null and importe>0 and fecha_contable is not null and origen_contable is not null and medio_contable is not null)))
 or (estado not in ('bonificado','pagado_manual') and importe is not null and importe>0)
 );
create sequence public.renacli_comprobante_seq;
revoke all on sequence public.renacli_comprobante_seq from public,anon,authenticated;
grant usage,select on sequence public.renacli_comprobante_seq to service_role;
create function public.renacli_emitir_comprobante()
returns trigger language plpgsql security invoker set search_path='' as $$
declare m public.matriculados%rowtype; n text; c text;
begin
 if new.comprobante_numero is not null then return new; end if;
 if not (new.estado='bonificado' or (new.estado in ('aplicado','pagado') and new.importe>0 and new.pagado_en is not null) or (new.estado='pagado_manual' and new.importe is not null and new.fecha_contable is not null)) then return new; end if;
 select * into m from public.matriculados where id=new.matriculado_id;
 if not found or m.numero_matricula is distinct from new.matricula_snapshot then return new; end if;
 c:=case when new.tipo='renovacion' then 'Renovación' when new.tipo='regularizacion' and new.acreditacion_snapshot>m.fecha_emision then 'Renovación' else 'Alta' end;
 n:=nextval('public.renacli_comprobante_seq')::text;
 new.comprobante_numero:='CP-'||to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYYY')||'-'||lpad(n,greatest(6,length(n)),'0');
 new.comprobante_emitido_en:=now();
 new.comprobante_titular:=m.apellido_nombre;
 new.comprobante_ciudad:=concat_ws(', ',nullif(btrim(m.localidad),''),nullif(btrim(m.provincia),''));
 new.comprobante_concepto:=c;
 return new;
end $$;
revoke all on function public.renacli_emitir_comprobante() from public,anon,authenticated;
create trigger renacli_emitir_comprobante before insert or update on public.renacli_ordenes_pago for each row execute function public.renacli_emitir_comprobante();
-- Los históricos sin datos quedan sin importe y no se contabilizan hasta completarlos.
