-- Solamente las nuevas órdenes de altas provisorias reciben el nuevo plazo.
alter table public.renacli_ordenes_pago add column if not exists desvinculacion_vence_en timestamptz, add column if not exists desvinculado_impago_en timestamptz;
CREATE OR REPLACE FUNCTION public.verificar_acceso_app_tecnico(p_numero_matricula text, p_clave text)
 RETURNS TABLE(matriculado_id bigint, numero_matricula text, apellido_nombre text, habilitada boolean, acceso_valido boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
begin

  return query
  select
    m.id,
    m.numero_matricula,
    m.apellido_nombre,
    c.habilitada,
    (
      c.habilitada = true
      and c.clave_hash = crypt(trim(p_clave), c.clave_hash)
    ) as acceso_valido

  from public.matriculados m
  join public.credenciales_app_tecnico c
    on c.matriculado_id = m.id

  where upper(trim(m.numero_matricula)) =
        case when upper(trim(p_numero_matricula)) ~ '^(RNC-?)?[0-9]{6}$' then 'RNC-' || right(trim(p_numero_matricula),6) else upper(trim(p_numero_matricula)) end

  limit 1;

end;
$function$
;
CREATE OR REPLACE FUNCTION public.renacli_politica_pago_provisorio()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare m public.matriculados%rowtype; tarifa numeric;
begin
 if new.tipo<>'regularizacion' then return new; end if;
 select * into m from public.matriculados where id=new.matriculado_id for update;
 if not found then return new; end if;
 if m.registro_cancelado_en is not null and not m.registro_provisorio then raise exception 'La reserva fue cancelada'; end if;
 if not m.registro_provisorio then return new; end if;
 if m.numero_matricula is distinct from new.matricula_snapshot or m.fecha_vencimiento is distinct from new.vencimiento_snapshot or m.fecha_ultima_acreditacion is distinct from new.acreditacion_snapshot then raise exception 'La reserva de matrícula no coincide'; end if;
 if new.estado='pendiente' then
  new.concepto_snapshot='alta';
  new.solicitud_vence_en=least(coalesce(new.solicitud_vence_en, now()+interval '3 hours'),now()+interval '3 hours');
  new.desvinculacion_vence_en=new.solicitud_vence_en;
  if public.renacli_beneficio_vencido(m.id) and coalesce(new.beneficio_snapshot,'regular')<>'especial' then
   select importe into tarifa from public.renacli_valores_vigentes where codigo='alta';
   if tarifa is null or new.importe is distinct from tarifa then raise exception 'Beneficio vencido: corresponde arancel completo'; end if;
   new.arancel_snapshot=tarifa;new.descuento_snapshot=0;new.beneficio_snapshot='regular';new.promocion_snapshot=null;
  end if;
 end if;
 return new;
end $function$
;
create or replace function public.renacli_desvincular_altas_impagas()
returns integer language plpgsql set search_path='' as $$
declare o public.renacli_ordenes_pago%rowtype; m public.matriculados%rowtype; total integer:=0;
begin
 for o in select * from public.renacli_ordenes_pago
   where tipo='regularizacion' and estado='pendiente' and desvinculacion_vence_en<=now()
   and desvinculado_impago_en is null
   and transferencia_aviso_en is null and transferencia_operacion is null
   and pago_id is null and pagado_en is null and aplicado_en is null
   and coalesce(estado_proveedor,'') not in ('approved','processed','in_process','authorized','in_mediation')
   order by id for update skip locked
 loop
   select * into m from public.matriculados where id=o.matriculado_id for update;
   if not found or not m.registro_provisorio or m.registro_confirmado_en is not null
     or m.numero_matricula is distinct from o.matricula_snapshot
     or m.fecha_vencimiento is distinct from o.vencimiento_snapshot
     or m.fecha_ultima_acreditacion is distinct from o.acreditacion_snapshot then continue; end if;
   if exists(select 1 from public.renacli_ordenes_pago p where p.matriculado_id=m.id
     and p.matricula_snapshot=m.numero_matricula and p.vencimiento_snapshot=m.fecha_vencimiento
     and p.tipo='regularizacion' and
     (p.estado in ('aplicado','pagado','pagado_manual','bonificado','revision')
      or (p.estado='pendiente' and (p.transferencia_aviso_en is not null or p.transferencia_operacion is not null or p.pago_id is not null or p.pagado_en is not null or p.aplicado_en is not null
      or coalesce(p.estado_proveedor,'') in ('approved','processed','in_process','authorized','in_mediation')
      or p.desvinculacion_vence_en>now())))) then continue; end if;
   update public.credenciales_app_tecnico set habilitada=false, dispositivo_id=null, dispositivo_vinculado_at=null, updated_at=now()
   where matriculado_id=m.id and (habilitada or dispositivo_id is not null);
   if found then
     update public.renacli_ordenes_pago set desvinculado_impago_en=now() where id=o.id;
     total:=total+1;
   end if;
 end loop;
 return total;
end $$;
revoke all on function public.renacli_desvincular_altas_impagas() from public,anon,authenticated;
grant execute on function public.renacli_desvincular_altas_impagas() to service_role;
select cron.schedule('renacli-desvincular-altas-impagas','* * * * *','select public.renacli_desvincular_altas_impagas();');
update public.renacli_respuestas_manuales set texto='No abonás la matrícula por adelantado. Primero completamos los requisitos y, si corresponde, aprobás la evaluación. Una vez vinculada la credencial a tu celular, te compartimos la solicitud de pago. Para las nuevas altas provisorias, tenés un máximo de 3 horas desde la generación de la solicitud para abonar e informar el pago. Si no se registra el pago o su aviso en ese plazo, el acceso se deshabilitará y el teléfono será desvinculado. Si ya abonaste, enviá el comprobante y no vuelvas a pagar.' where codigo='cuando-pagar';
update public.respuestas_automaticas set respuesta_plantilla='Primero gestionamos tu registro y te proporcionamos los datos de vinculación. Una vez que puedas visualizar la credencial, te indicaremos cómo abonar. Para las nuevas altas provisorias, tenés un máximo de 3 horas desde la generación de la solicitud para abonar e informar el pago. Si no se registra el pago o su aviso en ese plazo, el acceso se deshabilitará y el teléfono será desvinculado. Si ya abonaste, enviá el comprobante y no vuelvas a pagar.' where codigo='banco_cuando-pagar';
update public.renacli_valores set solicitud_horas=3 where codigo='alta' and solicitud_horas=72;
