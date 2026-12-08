begin;
-- RPC exclusiva del servidor: verificar sesión y permiso, sin exponer hashes ni habilitar accesos bloqueados.
create function public.renacli_operador_clave_inicial(p_token text,p_id bigint,p_clave text) returns text
language plpgsql security definer set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; t public.renacli_altas_seguimiento%rowtype; n bigint;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found or not u.permiso_alta then return 'permiso'; end if;
 if coalesce(p_clave,'') !~ '^[a-f0-9]{18}$' then return 'clave_invalida'; end if;
 select * into m from public.matriculados where id=p_id for update;
 if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' or m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<(now() at time zone 'America/Argentina/Buenos_Aires')::date then return 'no_vigente'; end if;
 if coalesce(m.foto_url,'')='' and exists(select 1 from public.renacli_operador_altas where matriculado_id=p_id) then return 'foto'; end if;
 select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
 if found and t.cerrado_en is null and (t.matricula is distinct from m.numero_matricula or t.disponibilidad_tecnico is distinct from true) then return 'disponibilidad'; end if;
 -- No reemplazar claves existentes, dispositivos ni credenciales deshabilitadas, incluso si otro operador actúa simultáneamente.
 insert into public.credenciales_app_tecnico(matriculado_id,clave_hash,habilitada)
 values(p_id,extensions.crypt(p_clave,extensions.gen_salt('bf',10)),true)
 on conflict (matriculado_id) do nothing;
 get diagnostics n=row_count;
 if n<>1 then return 'existente'; end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,detalle)
 values(u.id,'clave_inicial_vinculacion',p_id,jsonb_build_object('matricula',m.numero_matricula));
 return 'ok';
end $$;
revoke all on function public.renacli_operador_clave_inicial(text,bigint,text) from public,anon,authenticated;
grant execute on function public.renacli_operador_clave_inicial(text,bigint,text) to service_role;
commit;
