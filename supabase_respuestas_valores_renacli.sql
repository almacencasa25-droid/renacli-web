create or replace function public.renacli_renderizar_respuesta(p_plantilla text)
returns text language plpgsql stable security invoker set search_path=public as $$
declare
 v_resultado text:=coalesce(p_plantilla,'');
 v_config record;
 v_tarifa record;
 v_valores text:='';
 v_promocion text:='Consultá con Administración el valor vigente.';
 v_precio text;
 v_final text;
 v_ampliacion text:='';
 v_aviso text:=E'\n\nEl importe definitivo será confirmado por Administración de RENACLI antes de realizar el pago.';
 v_incluye boolean:=false;
begin
 v_incluye:=v_resultado ~ '\{\{(precio_inscripcion|precio_renovacion|precio_ampliacion|aranceles|promocion_alta)\}\}';
 for v_tarifa in select codigo,importe,descuento from public.renacli_valores order by case codigo when 'alta' then 1 when 'renovacion' then 2 when 'base_inverter' then 3 when 'base_superior' then 4 else 5 end loop
  v_precio:=case when v_tarifa.importe is null then 'A confirmar por Administración' else public.renacli_formatear_variable(v_tarifa.importe::text,'moneda') end;
  v_final:=case when v_tarifa.importe is null then v_precio else public.renacli_formatear_variable(round(v_tarifa.importe*(100-v_tarifa.descuento)/100,2)::text,'moneda') end;
  v_valores:=v_valores||case when v_valores='' then '' else E'\n' end||case v_tarifa.codigo when 'alta' then 'Matriculación' when 'renovacion' then 'Renovación' when 'base_inverter' then 'Ampliación Base a Inverter' when 'base_superior' then 'Ampliación Base a Superior' else 'Ampliación Inverter a Superior' end||': '||v_final||case when v_tarifa.importe is not null and v_tarifa.descuento>0 then ' ('||trim(to_char(v_tarifa.descuento,'FM990D99'))||'% de descuento)' else '' end;
  if v_tarifa.codigo='alta' then
   v_resultado:=replace(v_resultado,'{{precio_inscripcion}}',v_final);
   v_promocion:=case when v_tarifa.importe is null then 'Consultá el importe con Administración.' when v_tarifa.descuento>0 then 'Precio habitual: '||v_precio||E'\nDescuento: '||trim(to_char(v_tarifa.descuento,'FM990D99'))||E'%\nPrecio vigente: '||v_final else 'Valor vigente de matriculación: '||v_final end;
  elsif v_tarifa.codigo='renovacion' then
   v_resultado:=replace(v_resultado,'{{precio_renovacion}}',v_final);
  else
   v_ampliacion:=v_ampliacion||case when v_ampliacion='' then '' else '; ' end||case v_tarifa.codigo when 'base_inverter' then 'Base a Inverter' when 'base_superior' then 'Base a Superior' else 'Inverter a Superior' end||': '||v_final;
  end if;
 end loop;
 v_resultado:=replace(v_resultado,'{{precio_inscripcion}}','A confirmar por Administración');
 v_resultado:=replace(v_resultado,'{{precio_renovacion}}','A confirmar por Administración');
 v_resultado:=replace(v_resultado,'{{precio_ampliacion}}',coalesce(nullif(v_ampliacion,''),'A confirmar por Administración'));
 v_resultado:=replace(v_resultado,'{{aranceles}}',coalesce(nullif(v_valores,''),'Consultá los aranceles con Administración.'));
 v_resultado:=replace(v_resultado,'{{promocion_alta}}',v_promocion);
 for v_config in select clave,valor,tipo from public.configuracion_respuestas_automaticas where activo=true and clave not in ('precio_inscripcion','precio_renovacion','precio_ampliacion','aranceles','promocion_alta') order by orden,id loop
  v_resultado:=replace(v_resultado,'{{'||v_config.clave||'}}',public.renacli_formatear_variable(v_config.valor,v_config.tipo));
 end loop;
 if v_incluye then v_resultado:=v_resultado||v_aviso; end if;
 return v_resultado;
end $$;
revoke execute on function public.renacli_renderizar_respuesta(text) from public,anon,authenticated;
grant execute on function public.renacli_renderizar_respuesta(text) to service_role;
update public.respuestas_automaticas a set respuesta_plantilla=m.texto,updated_at=now() from public.renacli_respuestas_manuales m where a.codigo='banco_'||m.codigo and m.codigo in ('aranceles','promocion');
