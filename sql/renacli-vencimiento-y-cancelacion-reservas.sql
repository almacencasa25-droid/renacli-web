
create or replace function public.renacli_beneficio_vencido(p_id bigint) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.matriculados m join public.renacli_ordenes_pago o on o.matriculado_id=m.id where m.id=p_id and m.registro_provisorio and o.tipo='regularizacion' and o.concepto_snapshot='alta' and o.descuento_snapshot>0 and o.solicitud_vence_en<=now() and o.estado in ('pendiente','cancelado','revision'))
$$;
revoke all on function public.renacli_beneficio_vencido(bigint) from public,anon,authenticated;
grant execute on function public.renacli_beneficio_vencido(bigint) to service_role;

create or replace function public.renacli_politica_pago_provisorio() returns trigger language plpgsql set search_path='' as $$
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
  if new.solicitud_vence_en is null then new.solicitud_vence_en=now()+interval '72 hours'; end if;
  if public.renacli_beneficio_vencido(m.id) and coalesce(new.beneficio_snapshot,'regular')<>'especial' then
   select importe into tarifa from public.renacli_valores_vigentes where codigo='alta';
   if tarifa is null or new.importe is distinct from tarifa then raise exception 'Beneficio vencido: corresponde arancel completo'; end if;
   new.arancel_snapshot=tarifa;new.descuento_snapshot=0;new.beneficio_snapshot='regular';new.promocion_snapshot=null;
  end if;
 end if;
 return new;
end $$;
revoke all on function public.renacli_politica_pago_provisorio() from public,anon,authenticated;
create trigger renacli_politica_pago_provisorio before insert on public.renacli_ordenes_pago for each row execute function public.renacli_politica_pago_provisorio();

create or replace function public.renacli_cancelar_alta_provisoria(p_id bigint) returns boolean language plpgsql set search_path='' as $$
declare m public.matriculados%rowtype;
begin
 perform 1 from public.renacli_ordenes_pago o where o.matriculado_id=p_id order by o.id for update;
 select * into m from public.matriculados where id=p_id for update;
 if not found or not m.registro_provisorio or m.registro_confirmado_en is not null or m.numero_matricula is null then return false; end if;
 if exists(select 1 from public.renacli_ordenes_pago o where o.matriculado_id=m.id and (o.estado in ('aplicado','pagado','pagado_manual','bonificado','revision') or (o.estado='pendiente' and (o.canal_pago<>'transferencia' or o.transferencia_aviso_en is not null or o.transferencia_operacion is not null or o.pagado_en is not null or o.aplicado_en is not null or o.pago_id is not null)))) then return false; end if;
 update public.renacli_ordenes_pago set estado='cancelado',detalle='Reserva provisoria cancelada por Administración tras verificar ausencia de pago.' where matriculado_id=m.id and estado='pendiente';
 update public.historial_matriculas set estado='liberada',fecha_liberacion=now() where matriculado_id=m.id and numero_matricula=m.numero_matricula and estado='provisoria' and fecha_liberacion is null;
 if not found then raise exception 'No se encontró reserva histórica'; end if;
 update public.numeros_matricula set estado='libre',fecha_liberacion=now() where numero=m.numero_matricula and estado='reservado';
 if not found then raise exception 'No se encontró el número reservado'; end if;
 update public.credenciales_app_tecnico set habilitada=false,dispositivo_id=null,dispositivo_vinculado_at=null,updated_at=now() where matriculado_id=m.id;
 update public.renacli_mensajes_privados set activo=false where matriculado_id=m.id and matricula=m.numero_matricula and alcance='individual';
 update public.renacli_altas_seguimiento set cerrado_en=now() where matriculado_id=m.id and matricula=m.numero_matricula and cerrado_en is null;
 update public.matriculados set numero_matricula=null,estado='baja_definitiva',registro_provisorio=false,registro_cancelado_en=now() where id=m.id;
 return true;
end $$;
revoke all on function public.renacli_cancelar_alta_provisoria(bigint) from public,anon,authenticated;
grant execute on function public.renacli_cancelar_alta_provisoria(bigint) to service_role;

create or replace function public.renacli_reactivar_alta_provisoria(p_id bigint) returns text language plpgsql set search_path='' as $$
declare m public.matriculados%rowtype; dia date; vence date; numero text;
begin
 perform 1 from public.renacli_ordenes_pago o where o.matriculado_id=p_id order by o.id for update;
 select * into m from public.matriculados where id=p_id for update;
 if not found or m.registro_cancelado_en is null or m.numero_matricula is not null or m.registro_confirmado_en is not null or m.registro_provisorio or m.estado<>'baja_definitiva' then return null; end if;
 if exists(select 1 from public.renacli_ordenes_pago where matriculado_id=m.id and estado<>'cancelado') then return null; end if;
 delete from public.credenciales_app_tecnico where matriculado_id=m.id;
 dia:=(now() at time zone 'America/Argentina/Buenos_Aires')::date;vence:=(dia+interval '1 year')::date;
 update public.matriculados set estado='vigente',fecha_emision=dia,fecha_ultima_acreditacion=dia,fecha_vencimiento=vence where id=m.id;
 numero:=public.asignar_matricula_rnc(m.id);
 if numero is null then raise exception 'No se pudo reservar un número'; end if;
 insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(m.id,numero,vence)
 on conflict(matriculado_id,vencimiento) do update set matricula=excluded.matricula,creado_en=now(),mensaje_pago_enviado_en=null,bienvenida_enviada_en=null,cerrado_en=null,disponibilidad_tecnico=null,disponibilidad_registrada_en=null;
 return numero;
end $$;
revoke all on function public.renacli_reactivar_alta_provisoria(bigint) from public,anon,authenticated;
grant execute on function public.renacli_reactivar_alta_provisoria(bigint) to service_role;
