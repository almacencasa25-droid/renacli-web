
-- Cierre de trámites de evaluación 24 horas después de su creación.
-- No elimina registros, respuestas, intentos, documentos ni matrículas.
create schema if not exists renacli_interno;
revoke all on schema renacli_interno from public, anon, authenticated;

create or replace function renacli_interno.cerrar_evaluaciones_vencidas()
returns integer language plpgsql security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  c record;
  emitida boolean;
  estado_destino text;
  aviso text;
  total integer := 0;
begin
  for c in
    select id, estado
    from public.consultas_contacto
    where motivo = 'evaluacion'
      and cerrado_en is null
      and estado in ('pendiente','en_seguimiento','respondida')
      and created_at <= now() - interval '24 hours'
    order by id for update skip locked
  loop
    -- Serializar con intentos y altas que utilicen la evaluación.
    perform 1 from public.evaluaciones
      where consulta_id=c.id order by id for update;
    select exists (
      select 1 from public.matriculados m
      where m.consulta_origen_id=c.id or exists (
        select 1 from public.evaluaciones e
        where e.consulta_id=c.id
          and (e.id=m.evaluacion_ingreso_id or e.matriculado_id=m.id)
      )
    ) into emitida;
    if emitida then
      estado_destino := 'respondida';
      aviso := 'RENACLI cerró automáticamente este trámite de evaluación al cumplirse 24 horas. La matrícula ya emitida no se modifica.';
    else
      estado_destino := 'archivada';
      aviso := 'RENACLI anuló automáticamente este trámite de evaluación por no haberse cerrado dentro de las 24 horas desde su inicio. Para continuar, deberás iniciar un nuevo trámite.';
      update public.evaluaciones
        set estado='anulada', online_habilitada=false
        where consulta_id=c.id
          and (estado <> 'anulada' or online_habilitada is distinct from false);
    end if;
    update public.consultas_contacto set
      estado=estado_destino, cerrado_en=now(),
      esperando_documentacion=false, requiere_documentacion=false,
      ultimo_mensaje_en=now(), ultimo_mensaje_origen='sistema', updated_at=now()
      where id=c.id;
    insert into public.mensajes_tramites
      (consulta_id, autor, mensaje, visible_solicitante, es_mensaje_sistema)
      values (c.id,'sistema',aviso,true,true);
    insert into public.historial_tramites
      (consulta_id,tipo_evento,estado_anterior,estado_nuevo,descripcion,origen)
      values (c.id,'cambio_estado',c.estado,estado_destino,aviso,'sistema');
    total := total+1;
  end loop;
  return total;
end;
$$;
revoke all on function renacli_interno.cerrar_evaluaciones_vencidas() from public, anon, authenticated;

-- Impide generar o reactivar un examen de un trámite archivado o ya vencido.
create or replace function renacli_interno.impedir_reactivar_evaluacion_vencida()
returns trigger language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp
as $$
begin
  if (new.estado <> 'anulada' or new.online_habilitada is true)
     and exists (
       select 1 from public.consultas_contacto c
       where c.id=new.consulta_id and c.motivo='evaluacion'
         and (c.estado='archivada' or
           (c.cerrado_en is null and c.created_at<=now()-interval '24 hours'))
     ) then
    raise exception 'Trámite de evaluación vencido o archivado. Inicie un nuevo trámite.';
  end if;
  return new;
end;
$$;
revoke all on function renacli_interno.impedir_reactivar_evaluacion_vencida() from public, anon, authenticated;
drop trigger if exists renacli_impedir_reactivar_evaluacion_vencida on public.evaluaciones;
create trigger renacli_impedir_reactivar_evaluacion_vencida
before insert or update of estado, online_habilitada, consulta_id on public.evaluaciones
for each row execute function renacli_interno.impedir_reactivar_evaluacion_vencida();

-- Revisar cada minuto, con selección por vencimiento e idempotencia por cerrado_en.
select cron.schedule('renacli-cerrar-evaluaciones-24h','* * * * *',
  'select renacli_interno.cerrar_evaluaciones_vencidas();');
