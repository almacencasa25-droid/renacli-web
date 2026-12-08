begin;
alter table public.evaluacion_configuraciones add column intentos_operador integer not null default 3 check(intentos_operador between 1 and 100);
-- Vista de trabajo: solamente aspirantes de evaluación, nunca respuestas ni claves del examen.
create function public.renacli_operador_evaluaciones(p_token text,p_dni text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u public.renacli_operadores%rowtype; res jsonb; maximos integer;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id where s.token_hash=p_token and s.vence_en>now() and a.activo;
 if not found or not u.permiso_alta or u.modo_prueba then raise exception 'Permiso insuficiente'; end if;
 if p_dni is not null and p_dni !~ '^[0-9]{7,9}$' then raise exception 'DNI inválido'; end if;
 select intentos_operador into maximos from public.evaluacion_configuraciones where tipo_evaluacion='general' and activa;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.consulta_id desc),'[]'::jsonb) into res from (
 select c.id as consulta_id,c.numero_tramite as tramite,c.dni_evaluacion as dni,c.nombre,c.email,c.telefono,
 e.id as evaluacion_id,e.codigo,e.online_habilitada as habilitada,e.aprobado,e.estado as estado_examen,e.porcentaje,
 case when e.online_habilitada or coalesce(i.usados,0)>0 or e.aprobado is not null then e.intentos_maximos else coalesce(maximos,3) end as maximos,coalesce(i.usados,0) as usados,
 (e.estado='finalizada' and e.aprobado is true) as aprobado_final,
 (select m.id from public.matriculados m where m.consulta_origen_id=c.id or (e.id is not null and m.evaluacion_ingreso_id=e.id) or regexp_replace(coalesce(m.dni,''),'[^0-9]','','g')=c.dni_evaluacion order by m.id limit 1) as matriculado_id
 from public.consultas_contacto c
 left join lateral (select * from public.evaluaciones ev where ev.consulta_id=c.id and ev.tipo_evaluacion='general' and ev.estado<>'anulada' order by ev.fecha_generacion desc,ev.id desc limit 1) e on true
 left join lateral (select count(*)::integer as usados from public.evaluacion_intentos_online where evaluacion_id=e.id) i on true
 where c.motivo='evaluacion' and c.fecha_rechazo is null and c.estado<>'archivada' and c.numero_tramite is not null and c.dni_evaluacion is not null
 and (p_dni is null or c.dni_evaluacion=p_dni)
 order by c.id desc
 ) x;
 return jsonb_build_object('registros',res,'intentos',coalesce(maximos,3));
end $$;
create function public.renacli_operador_habilitar_evaluacion(p_token text,p_consulta bigint) returns bigint
language plpgsql security definer set search_path='' as $$
declare u public.renacli_operadores%rowtype; c public.consultas_contacto%rowtype; e public.evaluaciones%rowtype; cfg public.evaluacion_configuraciones%rowtype; b record; k record; cubetas jsonb:='[]'; items jsonb; faltan integer; minima integer; maxima integer; n integer; eid bigint; cod text; idx integer; usados integer;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found or not u.permiso_alta or u.modo_prueba then raise exception 'Permiso insuficiente'; end if;
 select * into c from public.consultas_contacto where id=p_consulta for update;
 if not found or c.motivo<>'evaluacion' or c.fecha_rechazo is not null or c.estado='archivada' or coalesce(c.numero_tramite,'')='' or coalesce(c.dni_evaluacion,'') !~ '^[0-9]{7,9}$' then raise exception 'Trámite no disponible'; end if;
 if exists(select 1 from public.matriculados m where m.consulta_origen_id=c.id or regexp_replace(coalesce(m.dni,''),'[^0-9]','','g')=c.dni_evaluacion) then raise exception 'DNI existente'; end if;
 select * into cfg from public.evaluacion_configuraciones where tipo_evaluacion='general' and activa;
 if not found then raise exception 'Configuración no disponible'; end if;
 lock table public.evaluaciones in share row exclusive mode;
 select * into e from public.evaluaciones where consulta_id=c.id and tipo_evaluacion='general' and estado<>'anulada' order by fecha_generacion desc,id desc limit 1 for update;
 if found then
  if e.aprobado is true and e.estado='finalizada' then return e.id; end if;
  if e.online_habilitada then return e.id; end if;
  select count(*) into usados from public.evaluacion_intentos_online where evaluacion_id=e.id;
  if usados>0 or exists(select 1 from public.evaluacion_preguntas_intento_online where evaluacion_id=e.id) or e.estado not in ('generada','descargada') then raise exception 'Evaluación suspendida: consultar administración'; end if;
  if e.dni_acceso_online is not null and e.dni_acceso_online<>c.dni_evaluacion then raise exception 'DNI no coincide'; end if;
  eid:=e.id;
 else
  -- Reutilizar exactamente la distribución y las cuotas críticas configuradas por Administración.
  for b in select * from public.evaluacion_configuracion_categoria_dificultad where tipo_evaluacion='general' order by categoria_codigo,dificultad loop
   select greatest(0,b.cantidad_preguntas-count(*) filter(where not critica))::integer,least(b.cantidad_preguntas,count(*) filter(where critica))::integer into minima,maxima from public.evaluacion_preguntas where estado='activa' and tema=b.categoria_codigo and dificultad=b.dificultad;
   if minima>maxima then raise exception 'Banco insuficiente'; end if;
   cubetas:=cubetas||jsonb_build_array(jsonb_build_object('tema',b.categoria_codigo,'dificultad',b.dificultad,'cantidad',b.cantidad_preguntas,'criticas',minima,'max',maxima));
  end loop;
  select coalesce(sum((x->>'cantidad')::integer),0),cfg.preguntas_criticas_total-coalesce(sum((x->>'criticas')::integer),0) into n,faltan from jsonb_array_elements(cubetas) x;
  if n<>cfg.total_preguntas or faltan<0 then raise exception 'Distribución inválida'; end if;
  while faltan>0 loop
   select ord::integer-1 into idx from jsonb_array_elements(cubetas) with ordinality j(x,ord) where (x->>'criticas')::integer<(x->>'max')::integer order by random() limit 1;
   if not found then raise exception 'Banco crítico insuficiente'; end if;
   cubetas:=jsonb_set(cubetas,array[idx::text,'criticas'],to_jsonb((cubetas->idx->>'criticas')::integer+1)); faltan:=faltan-1;
  end loop;
  with seleccion as (
   select p.* from jsonb_array_elements(cubetas) x cross join lateral (
    (select q.* from public.evaluacion_preguntas q where q.estado='activa' and q.tema=x->>'tema' and q.dificultad=x->>'dificultad' and q.critica order by random() limit (x->>'criticas')::int)
    union all
    (select q.* from public.evaluacion_preguntas q where q.estado='activa' and q.tema=x->>'tema' and q.dificultad=x->>'dificultad' and not q.critica order by random() limit ((x->>'cantidad')::int-(x->>'criticas')::int))
   ) p
  ), ordenada as (select *,row_number() over(order by random()) as orden from seleccion)
  select jsonb_agg(jsonb_build_object('pregunta_id',id,'orden',orden,'enunciado_snapshot',enunciado,'opcion_a_snapshot',opcion_a,'opcion_b_snapshot',opcion_b,'opcion_c_snapshot',opcion_c,'opcion_d_snapshot',opcion_d,'respuesta_correcta_snapshot',respuesta_correcta,'tema_snapshot',tema,'dificultad_snapshot',dificultad,'critica_snapshot',critica)) into items from ordenada;
  if jsonb_array_length(coalesce(items,'[]'))<>cfg.total_preguntas then raise exception 'Banco insuficiente'; end if;
  loop cod:='RNC-EVAL-'||lpad(floor(random()*1000000)::int::text,6,'0');exit when not exists(select 1 from public.evaluaciones where codigo=cod);end loop;
  select evaluacion_id into eid from public.crear_evaluacion_completa_v2(cod,null,c.id,'general',cfg.total_preguntas,cfg.preguntas_criticas_total,items);
 end if;
 update public.evaluaciones set online_habilitada=true,dni_acceso_online=c.dni_evaluacion,intentos_maximos=cfg.intentos_operador where id=eid;
 insert into public.renacli_operador_auditoria(operador_id,accion,detalle) values(u.id,'evaluacion_habilitada',jsonb_build_object('consulta_id',c.id,'evaluacion_id',eid,'intentos',cfg.intentos_operador));
 return eid;
end $$;
revoke all on function public.renacli_operador_evaluaciones(text,text),public.renacli_operador_habilitar_evaluacion(text,bigint) from public,anon,authenticated;
grant execute on function public.renacli_operador_evaluaciones(text,text),public.renacli_operador_habilitar_evaluacion(text,bigint) to service_role;
-- El alta del operador exige un resultado aprobado y vincula consulta/evaluación en la misma transacción.
do $migration$
declare src text; a text; b text;
begin
 src:=pg_get_functiondef('public.renacli_operador_mutacion(text,text,bigint,jsonb)'::regprocedure);
 a:='v_vence:=(v_hoy+interval ''1 year'')::date;';
 b:='if exists(select 1 from public.consultas_contacto where motivo=''evaluacion'' and dni_evaluacion=v_dni and estado<>''archivada'' and fecha_rechazo is null) or coalesce(p_datos->>''evaluacion_id'','''')<>'''' then
 if coalesce(p_datos->>''evaluacion_id'','''') !~ ''^[0-9]+$'' then raise exception ''Evaluación pendiente: ingresar por Evaluaciones''; end if;
 perform 1 from public.evaluaciones ev join public.consultas_contacto co on co.id=ev.consulta_id where ev.id=(p_datos->>''evaluacion_id'')::bigint and ev.tipo_evaluacion=''general'' and ev.estado=''finalizada'' and ev.aprobado is true and co.motivo=''evaluacion'' and co.dni_evaluacion=v_dni and co.estado<>''archivada'' and co.fecha_rechazo is null and not exists(select 1 from public.evaluaciones newer where newer.consulta_id=co.id and newer.tipo_evaluacion=''general'' and newer.estado<>''anulada'' and (newer.fecha_generacion,newer.id)>(ev.fecha_generacion,ev.id)) and not exists(select 1 from public.matriculados mm where mm.consulta_origen_id=co.id or mm.evaluacion_ingreso_id=ev.id) for update of ev,co;
 if not found then raise exception ''Evaluación no aprobada o no disponible''; end if;
 end if;
 '||a;
 if position(a in src)=0 then raise exception 'No coincide alta';end if;
 src:=replace(src,a,b);
 a:='v_matricula:=public.asignar_matricula_rnc(p_id);';
 b:='if coalesce(p_datos->>''evaluacion_id'','''')<>'''' then update public.matriculados set evaluacion_ingreso_id=(p_datos->>''evaluacion_id'')::bigint,consulta_origen_id=(select consulta_id from public.evaluaciones where id=(p_datos->>''evaluacion_id'')::bigint) where id=p_id; end if; '||a;
 if position(a in src)=0 then raise exception 'No coincide numeración';end if;
 execute replace(src,a,b);
end $migration$;
commit;
