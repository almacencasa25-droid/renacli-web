begin;
create table public.renacli_operador_reservas (
 dni text primary key check(dni ~ '^[0-9]{7,9}$'),
 token_hash text not null references public.renacli_operador_sesiones(token_hash) on delete cascade,
 operador_id uuid not null references public.renacli_operadores(id) on delete cascade,
 inicio timestamptz not null default now(), vence_en timestamptz not null
);
create index renacli_operador_reservas_token on public.renacli_operador_reservas(token_hash);
alter table public.renacli_operador_reservas enable row level security;
revoke all on public.renacli_operador_reservas from public,anon,authenticated;
grant select,insert,update,delete on public.renacli_operador_reservas to service_role;
create function public.renacli_operador_reservar(p_token text,p_dni text) returns jsonb
language plpgsql set search_path='' as $$
declare u public.renacli_operadores%rowtype; svence timestamptz; r public.renacli_operador_reservas%rowtype; otro text; v_inicio timestamptz; actual timestamptz:=clock_timestamp();
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id where s.token_hash=p_token and s.vence_en>actual and a.activo for update of a,s;
 if not found or u.modo_prueba or not (u.permiso_alta or u.permiso_editar or u.permiso_acreditar or u.permiso_suspender) then return jsonb_build_object('ok',false,'error','Sesión o permiso inválido');end if;
 if p_dni is null then
  delete from public.renacli_operador_reservas where token_hash=p_token;
  return jsonb_build_object('ok',true);
 end if;
 if p_dni !~ '^[0-9]{7,9}$' then return jsonb_build_object('ok',false,'error','DNI inválido');end if;
 select vence_en into svence from public.renacli_operador_sesiones where token_hash=p_token;
 -- Una sola fila por DNI. El UPSERT serializa las solicitudes simultáneas.
 insert into public.renacli_operador_reservas as rr(dni,token_hash,operador_id,inicio,vence_en)
 values(p_dni,p_token,u.id,actual,least(actual+interval '15 minutes',svence))
 on conflict(dni) do update set token_hash=excluded.token_hash,operador_id=excluded.operador_id,
 inicio=case when rr.token_hash=excluded.token_hash and rr.vence_en>actual then rr.inicio else actual end,vence_en=excluded.vence_en
 where rr.token_hash=excluded.token_hash or rr.vence_en<=actual
 returning inicio into v_inicio;
 if not found then
  select * into r from public.renacli_operador_reservas where dni=p_dni;
  select usuario into otro from public.renacli_operadores where id=r.operador_id;
  return jsonb_build_object('ok',false,'error','Trámite en gestión','operador',coalesce(otro,'Otro operador'),'inicio',r.inicio,'vence_en',r.vence_en);
 end if;
 -- Al abrir un nuevo DNI se libera el anterior de esa sesión.
 delete from public.renacli_operador_reservas where token_hash=p_token and dni<>p_dni;
 if v_inicio=actual then insert into public.renacli_operador_auditoria(operador_id,accion,detalle) values(u.id,'reserva_inicio',jsonb_build_object('dni',p_dni));end if;
 return jsonb_build_object('ok',true,'inicio',v_inicio,'vence_en',least(actual+interval '15 minutes',svence));
end $$;
create function public.renacli_operador_exigir_reserva(p_token text,p_dni text) returns void
language plpgsql set search_path='' as $$
declare r jsonb;
begin
 if coalesce(p_dni,'') !~ '^[0-9]{7,9}$' then raise exception 'DNI inválido para reservar';end if;
 r:=public.renacli_operador_reservar(p_token,p_dni);
 if coalesce((r->>'ok')::boolean,false) is not true then raise exception 'Trámite en gestión: %',coalesce(r->>'operador',r->>'error','Otro operador');end if;
end $$;
create function public.renacli_admin_liberar_reserva(p_dni text,p_inicio timestamptz) returns boolean
language plpgsql set search_path='' as $$
declare r public.renacli_operador_reservas%rowtype;
begin
 delete from public.renacli_operador_reservas where dni=p_dni and inicio=p_inicio returning * into r;
 if not found then return false;end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,detalle) values(r.operador_id,'reserva_liberada_admin',jsonb_build_object('dni',r.dni,'actor','administracion'));
 return true;
end $$;
revoke all on function public.renacli_operador_reservar(text,text),public.renacli_operador_exigir_reserva(text,text),public.renacli_admin_liberar_reserva(text,timestamptz) from public,anon,authenticated;
grant execute on function public.renacli_operador_reservar(text,text),public.renacli_operador_exigir_reserva(text,text),public.renacli_admin_liberar_reserva(text,timestamptz) to service_role;
do $migration$
declare src text; a text; b text; sig text;
begin
 src:=pg_get_functiondef('public.renacli_operador_mutacion(text,text,bigint,jsonb)'::regprocedure);
 a:='-- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.';
 b:='perform public.renacli_operador_exigir_reserva(p_token,v_dni); '||a;
 if position(a in src)=0 then raise exception 'No coincide alta';end if;src:=replace(src,a,b);
 a:='if not found or coalesce(m.numero_matricula,'''') !~ ''^RNC-[0-9]{6}$'' then raise exception ''Matrícula inexistente''; end if;';
 b:=a||' perform public.renacli_operador_exigir_reserva(p_token,regexp_replace(coalesce(m.dni,''''),''[^0-9]'','''',''g''));';
 if position(a in src)=0 then raise exception 'No coincide matrícula';end if;src:=replace(src,a,b);
 a:='-- No tocar claves, vinculaciones ni identificadores de matrícula.';
 b:='if v_dni is distinct from regexp_replace(coalesce(m.dni,''''),''[^0-9]'','''',''g'') then perform public.renacli_operador_exigir_reserva(p_token,v_dni); end if; '||a;
 if position(a in src)=0 then raise exception 'No coincide edición';end if;src:=replace(src,a,b);
 a:='return jsonb_build_object(''ok'',true,''id'',p_id);';
 b:='if p_accion=''cierre'' or (p_accion=''disponibilidad'' and p_datos->>''disponible''=''no'') then delete from public.renacli_operador_reservas where token_hash=p_token; end if; '||a;
 if position(a in src)=0 then raise exception 'No coincide cierre';end if;execute replace(src,a,b);
 foreach sig in array array['public.renacli_operador_clave_inicial(text,bigint,text)','public.renacli_operador_emitir_clave(text,bigint,text,boolean)'] loop
  src:=pg_get_functiondef(sig::regprocedure);
  a:='if coalesce(m.foto_url,'''')='''' and exists';
  b:='perform public.renacli_operador_exigir_reserva(p_token,regexp_replace(coalesce(m.dni,''''),''[^0-9]'','''',''g'')); '||a;
  if position(a in src)=0 then raise exception 'No coincide clave';end if;execute replace(src,a,b);
 end loop;
 src:=pg_get_functiondef('public.renacli_operador_habilitar_evaluacion(text,bigint)'::regprocedure);
 a:='select * into cfg from public.evaluacion_configuraciones';
 b:='perform public.renacli_operador_exigir_reserva(p_token,c.dni_evaluacion); '||a;
 if position(a in src)=0 then raise exception 'No coincide evaluación';end if;execute replace(src,a,b);
end $migration$;
commit;
