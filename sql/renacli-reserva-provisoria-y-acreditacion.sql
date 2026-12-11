
alter table public.matriculados add column if not exists registro_provisorio boolean not null default false, add column if not exists registro_reservado_en timestamptz, add column if not exists registro_vista_en timestamptz, add column if not exists registro_confirmado_en timestamptz, add column if not exists registro_cancelado_en timestamptz;
alter table public.numeros_matricula drop constraint numeros_matricula_estado_check, add constraint numeros_matricula_estado_check check (estado in ('libre','asignado','reservado'));
alter table public.historial_matriculas drop constraint historial_matriculas_estado_check, add constraint historial_matriculas_estado_check check (estado in ('asignada','liberada','provisoria'));
create unique index if not exists renacli_historial_numero_reserva_activa on public.historial_matriculas(numero_matricula) where estado in ('asignada','provisoria');
create unique index if not exists renacli_historial_titular_reserva_activa on public.historial_matriculas(matriculado_id) where estado in ('asignada','provisoria');
create or replace function public.renacli_reservar_alta_historial() returns trigger language plpgsql set search_path='' as $$
declare m public.matriculados%rowtype;
begin
 if new.estado<>'asignada' then return new; end if;
 select * into m from public.matriculados where id=new.matriculado_id for update;
 if not found or m.registro_confirmado_en is not null or (m.numero_matricula is not null and m.numero_matricula<>new.numero_matricula) then return new; end if;
 if exists(select 1 from public.historial_matriculas h where h.matriculado_id=m.id) and m.registro_cancelado_en is null then return new; end if;
 if exists(select 1 from public.renacli_ordenes_pago o where o.matriculado_id=m.id and o.estado in ('aplicado','pagado','pagado_manual','bonificado')) then return new; end if;
 update public.matriculados set registro_provisorio=true,registro_reservado_en=now(),registro_vista_en=null,registro_cancelado_en=null where id=m.id;
 update public.numeros_matricula set estado='reservado' where numero=new.numero_matricula and estado='asignado';
 if not found then raise exception 'No se pudo reservar el número'; end if;
 new.estado='provisoria';
 return new;
end $$;
revoke all on function public.renacli_reservar_alta_historial() from public,anon,authenticated;
create trigger renacli_reservar_alta_historial before insert on public.historial_matriculas for each row execute function public.renacli_reservar_alta_historial();

create or replace function public.contar_rnc_disponibles() returns bigint language sql security definer set search_path='public' as $$
 select 900000-count(*) filter(where estado in ('asignado','reservado')) from public.numeros_matricula
$$;

create or replace function public.obtener_codigo_qr_actual(p_matriculado_id bigint)
returns table(matriculado_id bigint,numero_matricula text,codigo_verificacion uuid)
language sql stable security definer set search_path='public' as $$
 select h.matriculado_id,h.numero_matricula,h.codigo_verificacion from public.historial_matriculas h join public.matriculados m on m.id=h.matriculado_id and m.numero_matricula=h.numero_matricula where h.matriculado_id=p_matriculado_id and h.estado in ('asignada','provisoria') and h.fecha_liberacion is null order by h.fecha_asignacion desc limit 1
$$;

create or replace function public.renacli_estado_pago_acceso(p_id bigint) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object(
 'pendiente',m.registro_provisorio or q.desde is not null,
 'bloqueado',m.registro_provisorio or coalesce(q.desde+interval '24 hours'<=now(),false),
 'desde',q.desde,
 'limite',case when m.registro_provisorio then m.registro_vista_en else q.desde+interval '24 hours' end,
 'provisorio',m.registro_provisorio,
 'vista_disponible',m.registro_provisorio and m.registro_vista_en is null and m.estado='vigente',
 'vence_beneficio',q.vence_beneficio)
 from public.matriculados m cross join lateral (
 select min(o.creado_en) filter(where o.estado in ('pendiente','revision')) as desde,
 min(o.solicitud_vence_en) filter(where o.estado in ('pendiente','revision') and o.descuento_snapshot>0) as vence_beneficio
 from public.renacli_ordenes_pago o
 where o.matriculado_id=m.id and o.matricula_snapshot=m.numero_matricula and o.vencimiento_snapshot=m.fecha_vencimiento and o.tipo='regularizacion'
 and not exists(select 1 from public.renacli_ordenes_pago p where p.matriculado_id=m.id and p.matricula_snapshot=m.numero_matricula and p.vencimiento_snapshot=m.fecha_vencimiento and p.tipo='regularizacion' and p.estado in ('pagado','aplicado','pagado_manual','bonificado'))
 ) q where m.id=p_id
$$;

create or replace function public.renacli_consumir_vista_provisoria(p_id bigint,p_device text) returns boolean language plpgsql set search_path='' as $$
begin
 update public.matriculados m set registro_vista_en=now() where m.id=p_id and m.registro_provisorio and m.registro_vista_en is null and m.estado='vigente' and m.acepta_reglamento is true and m.acepta_privacidad is true and exists(select 1 from public.credenciales_app_tecnico c where c.matriculado_id=m.id and c.habilitada and c.dispositivo_id=p_device);
 return found;
end $$;
revoke all on function public.renacli_consumir_vista_provisoria(bigint,text) from public,anon,authenticated;
grant execute on function public.renacli_consumir_vista_provisoria(bigint,text) to service_role;

create or replace function public.renacli_finalizar_alta_provisoria() returns trigger language plpgsql set search_path='' as $$
declare m public.matriculados%rowtype; dia date; vence date;
begin
 if new.tipo<>'regularizacion' or new.estado not in ('aplicado','pagado_manual','bonificado') then return new; end if;
 if TG_OP='UPDATE' then if old.estado in ('aplicado','pagado_manual','bonificado') then return new; end if; end if;
 if not (new.estado='bonificado' and new.aplicado_en is not null or new.estado='aplicado' and new.pagado_en is not null and new.aplicado_en is not null and new.importe>0 or new.estado='pagado_manual' and new.importe>0 and new.fecha_contable is not null) then return new; end if;
 select * into m from public.matriculados where id=new.matriculado_id for update;
 if not found or not m.registro_provisorio then return new; end if;
 if m.estado<>'vigente' or m.numero_matricula is distinct from new.matricula_snapshot or m.fecha_vencimiento is distinct from new.vencimiento_snapshot or m.fecha_ultima_acreditacion is distinct from new.acreditacion_snapshot then raise exception 'Reserva modificada: revisar el pago'; end if;
 dia:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; vence:=(dia+interval '1 year')::date;
 update public.historial_matriculas set estado='asignada',fecha_asignacion=now() where matriculado_id=m.id and numero_matricula=m.numero_matricula and estado='provisoria' and fecha_liberacion is null;
 if not found then raise exception 'Reserva histórica no encontrada'; end if;
 update public.numeros_matricula set estado='asignado',fecha_ultima_asignacion=now(),fecha_liberacion=null where numero=m.numero_matricula and estado='reservado';
 if not found then raise exception 'Número reservado no encontrado'; end if;
 update public.matriculados set registro_provisorio=false,registro_confirmado_en=now(),fecha_emision=dia,fecha_ultima_acreditacion=dia,fecha_vencimiento=vence where id=m.id;
 update public.renacli_altas_seguimiento set vencimiento=vence where matriculado_id=m.id and matricula=m.numero_matricula and vencimiento=m.fecha_vencimiento and cerrado_en is null;
 new.vencimiento_snapshot=vence; new.acreditacion_snapshot=dia; new.aplicado_en=coalesce(new.aplicado_en,now());
 update public.renacli_mensajes_privados set activo=false where matriculado_id=m.id and matricula=m.numero_matricula and alcance='individual' and titulo='Aviso de vencimiento de beneficio';
 return new;
end $$;
revoke all on function public.renacli_finalizar_alta_provisoria() from public,anon,authenticated;
create trigger renacli_activar_alta_provisoria before insert or update on public.renacli_ordenes_pago for each row execute function public.renacli_finalizar_alta_provisoria();

create or replace function public.verificar_credencial_qr(p_codigo uuid)
returns table(numero_matricula text,apellido_nombre text,localidad text,provincia text,especialidad text,telefono text,foto_url text,fecha_emision date,fecha_vencimiento date,estado_matriculado text,estado_historial text,fecha_liberacion timestamptz,acreditacion_actual boolean,autoriza_publicacion boolean)
language sql stable security definer set search_path='public' as $$
 select h.numero_matricula,
 case when m.autoriza_publicacion and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula then m.apellido_nombre end,
 case when m.autoriza_publicacion and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula then m.localidad end,
 case when m.autoriza_publicacion and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula then m.provincia end,
 case when m.autoriza_publicacion and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula then m.especialidad end,
 case when m.autoriza_publicacion and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula then m.telefono end,
 case when m.autoriza_publicacion and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula then m.foto_url end,
 case when not m.registro_provisorio and not coalesce((p.pago->>'pendiente')::boolean,false) and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula then coalesce(m.fecha_ultima_acreditacion,m.fecha_emision) end,
 case when not m.registro_provisorio and not coalesce((p.pago->>'pendiente')::boolean,false) and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula then m.fecha_vencimiento end,
 case when h.fecha_liberacion is not null or m.numero_matricula is distinct from h.numero_matricula then 'baja' when m.estado='vigente' and coalesce((p.pago->>'pendiente')::boolean,false) then 'provisoria' else m.estado end,
 h.estado,h.fecha_liberacion,(h.estado in ('asignada','provisoria') and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula),
 coalesce(m.autoriza_publicacion and h.fecha_liberacion is null and m.numero_matricula=h.numero_matricula,false)
 from public.historial_matriculas h join public.matriculados m on m.id=h.matriculado_id cross join lateral (select public.renacli_estado_pago_acceso(m.id) as pago) p where h.codigo_verificacion=p_codigo limit 1
$$;

create or replace view public.matriculados_publicos as
 select m.numero_matricula,
 case when m.autoriza_publicacion then m.apellido_nombre end as apellido_nombre,
 case when m.autoriza_publicacion then m.telefono end as telefono,
 case when m.autoriza_publicacion then m.localidad end as localidad,
 case when m.autoriza_publicacion then m.provincia end as provincia,
 case when not coalesce((p.pago->>'pendiente')::boolean,false) then coalesce(m.fecha_ultima_acreditacion,m.fecha_emision) end as fecha_emision,
 case when not coalesce((p.pago->>'pendiente')::boolean,false) then m.fecha_vencimiento end as fecha_vencimiento,
 case when m.estado='vigente' and coalesce((p.pago->>'pendiente')::boolean,false) then 'provisoria' else m.estado end as estado,
 case when m.autoriza_publicacion then m.especialidad end as especialidad,
 case when m.autoriza_publicacion then m.foto_url end as foto_url,
 m.autoriza_publicacion from public.matriculados m cross join lateral (select public.renacli_estado_pago_acceso(m.id) as pago) p where m.numero_matricula is not null;

-- Existing explicitly identified first registration: keep the communicated number and deadline.
do $$
declare m public.matriculados%rowtype;
begin
 select * into m from public.matriculados where numero_matricula='RNC-403276' and estado='vigente' and fecha_emision=fecha_ultima_acreditacion for update;
 if found and not m.registro_provisorio and (select count(*) from public.historial_matriculas h where h.matriculado_id=m.id)=1 and exists(select 1 from public.renacli_ordenes_pago o where o.matriculado_id=m.id and o.matricula_snapshot=m.numero_matricula and o.tipo='regularizacion' and o.concepto_snapshot='alta' and o.estado='pendiente' and o.pagado_en is null and o.aplicado_en is null) and not exists(select 1 from public.renacli_ordenes_pago o where o.matriculado_id=m.id and o.estado in ('aplicado','pagado','pagado_manual','bonificado')) then
 update public.matriculados set registro_provisorio=true,registro_reservado_en=m.created_at,registro_vista_en=case when exists(select 1 from public.credenciales_app_tecnico c where c.matriculado_id=m.id and c.dispositivo_id is not null) then now() end where id=m.id;
 update public.historial_matriculas set estado='provisoria' where matriculado_id=m.id and numero_matricula=m.numero_matricula and estado='asignada' and fecha_liberacion is null;
 if not found then raise exception 'No se encontró historial de reserva anterior'; end if;
 update public.numeros_matricula set estado='reservado' where numero=m.numero_matricula and estado='asignado';
 if not found then raise exception 'No se encontró número de reserva anterior'; end if;
 end if;
end $$;
