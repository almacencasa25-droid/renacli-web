begin;
alter table public.renacli_operadores add column modo_prueba boolean not null default false;
-- Revocar sesiones en la misma transacción al alternar el modo.
create function public.renacli_operador_cerrar_sesiones_modo() returns trigger language plpgsql set search_path='' as $$
begin
 delete from public.renacli_operador_sesiones where operador_id=new.id;
 return new;
end $$;
revoke all on function public.renacli_operador_cerrar_sesiones_modo() from public,anon,authenticated;
grant execute on function public.renacli_operador_cerrar_sesiones_modo() to service_role;
create trigger renacli_operador_modo_cambio after update of modo_prueba on public.renacli_operadores for each row when (old.modo_prueba is distinct from new.modo_prueba) execute function public.renacli_operador_cerrar_sesiones_modo();
-- Conservar las funciones y sus privilegios; agregar la comprobación en el mismo bloqueo transaccional de sesión.
do $migration$
declare sig text; src text; old_guard text; new_guard text;
begin
 foreach sig in array array['public.renacli_operador_mutacion(text,text,bigint,jsonb)','public.renacli_operador_clave_inicial(text,bigint,text)','public.renacli_operador_emitir_clave(text,bigint,text,boolean)'] loop
  src:=pg_get_functiondef(sig::regprocedure);
  if sig like '%mutacion(%' then
   old_guard:='if not found then raise exception ''Sesión inválida''; end if;';
   new_guard:='if not found then raise exception ''Sesión inválida''; end if; if u.modo_prueba is distinct from false then raise exception ''Permiso insuficiente: modo prueba''; end if;';
  else
   old_guard:='if not found or not u.permiso_alta then return ''permiso''; end if;';
   new_guard:='if not found or not u.permiso_alta or u.modo_prueba is distinct from false then return ''permiso''; end if;';
  end if;
  if position(old_guard in src)=0 then raise exception 'No coincide función %',sig; end if;
  execute replace(src,old_guard,new_guard);
 end loop;
end $migration$;
commit;
