alter table public.documentos_pdf_renacli
 add column if not exists entidad_verificadora text,
 add column if not exists persona_verificadora text,
 add column if not exists verificado_en timestamptz;
-- Keep the original bytes where the unique historical path exists.
update public.documentos_pdf_renacli d set pdf_path='solicitudes/'||d.matriculado_id||'/'||d.codigo_documento||'.pdf'
where exists(select 1 from storage.objects o where o.bucket_id='credenciales-pdf' and o.name='solicitudes/'||d.matriculado_id||'/'||d.codigo_documento||'.pdf');
-- Old shared paths on inactive records may point to a different PDF.
update public.documentos_pdf_renacli set pdf_path=null where not activo and pdf_path like 'administrador/%/vigente.pdf';
drop index if exists public.documentos_pdf_un_activo_por_matriculado_idx;
create unique index if not exists documentos_pdf_un_disponible_idx on public.documentos_pdf_renacli(matriculado_id) where activo and verificado_en is null;
create or replace function public.registrar_nuevo_pdf_renacli(p_matriculado_id bigint,p_codigo_documento text,p_numero_matricula text,p_apellido_nombre text,p_estado text,p_fecha_emision date,p_fecha_vencimiento date,p_codigo_qr text,p_firma_hmac text,p_generado_en timestamptz)
returns void language plpgsql set search_path='' as $$
declare cat text;
begin
 select categoria_tecnica into cat from public.matriculados where id=p_matriculado_id for update;
 if not found then raise exception 'Matriculado no encontrado'; end if;
 update public.documentos_pdf_renacli set activo=false where matriculado_id=p_matriculado_id and activo and verificado_en is null;
 insert into public.documentos_pdf_renacli(matriculado_id,codigo_documento,numero_matricula,apellido_nombre,estado,fecha_emision,fecha_vencimiento,codigo_qr,firma_hmac,generado_en,activo,categoria_tecnica)
 values(p_matriculado_id,p_codigo_documento,p_numero_matricula,p_apellido_nombre,p_estado,p_fecha_emision,p_fecha_vencimiento,p_codigo_qr,p_firma_hmac,p_generado_en,true,cat);
end $$;
revoke execute on function public.registrar_nuevo_pdf_renacli(bigint,text,text,text,text,date,date,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.registrar_nuevo_pdf_renacli(bigint,text,text,text,text,date,date,text,text,timestamptz) to service_role;
create or replace function public.renacli_pdf_disponibilidad(p_id bigint)
returns table(codigo text,ruta text,verificado boolean) language sql stable set search_path='' as $$
 select d.codigo_documento,d.pdf_path,d.verificado_en is not null
 from public.documentos_pdf_renacli d join public.matriculados m on m.id=d.matriculado_id
 where m.id=p_id and d.activo and d.numero_matricula=m.numero_matricula
 and d.fecha_vencimiento=m.fecha_vencimiento and d.fecha_emision=coalesce(m.fecha_ultima_acreditacion,m.fecha_emision)
 and coalesce(d.categoria_tecnica,'base')=coalesce(m.categoria_tecnica,'base')
 and m.estado='vigente' and m.fecha_vencimiento >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
 and (d.pdf_path is not null or d.verificado_en is not null)
 order by (d.verificado_en is null) desc,d.generado_en desc,d.id desc limit 1
$$;
create or replace function public.renacli_registrar_pdf_automatico(p_id bigint,p_codigo text,p_matricula text,p_nombre text,p_emision date,p_vencimiento date,p_categoria text,p_qr text,p_firma text,p_generado timestamptz,p_ruta text,p_anterior text)
returns text language plpgsql set search_path='' as $$
declare m public.matriculados%rowtype; d record;
begin
 select * into m from public.matriculados where id=p_id for update;
 if not found or m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<(now() at time zone 'America/Argentina/Buenos_Aires')::date or m.numero_matricula is distinct from p_matricula or m.fecha_vencimiento is distinct from p_vencimiento or coalesce(m.fecha_ultima_acreditacion,m.fecha_emision) is distinct from p_emision or coalesce(m.categoria_tecnica,'base') is distinct from p_categoria then return 'invalido'; end if;
 select * into d from public.renacli_pdf_disponibilidad(p_id);
 if found then
  if not d.verificado then return d.codigo; end if;
  if p_anterior is distinct from d.codigo then return 'verificado'; end if;
 elsif p_anterior is not null then return 'invalido';
 end if;
 update public.documentos_pdf_renacli set activo=false where matriculado_id=p_id and activo and verificado_en is null;
 insert into public.documentos_pdf_renacli(matriculado_id,codigo_documento,numero_matricula,apellido_nombre,estado,fecha_emision,fecha_vencimiento,codigo_qr,firma_hmac,generado_en,activo,categoria_tecnica,pdf_path)
 values(p_id,p_codigo,p_matricula,p_nombre,'vigente',p_emision,p_vencimiento,p_qr,p_firma,p_generado,true,p_categoria,p_ruta);
 return p_codigo;
end $$;
create or replace function public.renacli_registrar_verificacion_pdf(p_codigo text,p_entidad text,p_persona text)
returns text language plpgsql set search_path='' as $$
declare d public.documentos_pdf_renacli%rowtype; m public.matriculados%rowtype;
begin
 if length(btrim(coalesce(p_entidad,''))) not between 3 and 150 or length(btrim(coalesce(p_persona,''))) not between 3 and 120 then return 'datos'; end if;
 select * into d from public.documentos_pdf_renacli where codigo_documento=upper(btrim(p_codigo));
 if not found then return 'invalido'; end if;
 select * into m from public.matriculados where id=d.matriculado_id for update;
 select * into d from public.documentos_pdf_renacli where codigo_documento=upper(btrim(p_codigo)) for update;
 if not found or not d.activo or m.estado is distinct from 'vigente' or m.numero_matricula is distinct from d.numero_matricula or m.fecha_vencimiento is distinct from d.fecha_vencimiento or coalesce(m.fecha_ultima_acreditacion,m.fecha_emision) is distinct from d.fecha_emision or coalesce(m.categoria_tecnica,'base') is distinct from coalesce(d.categoria_tecnica,'base') or d.fecha_vencimiento is null or d.fecha_vencimiento<(now() at time zone 'America/Argentina/Buenos_Aires')::date then return 'invalido'; end if;
 if d.verificado_en is not null then return 'registrado'; end if;
 update public.documentos_pdf_renacli set entidad_verificadora=btrim(p_entidad),persona_verificadora=btrim(p_persona),verificado_en=now() where id=d.id;
 return 'ok';
end $$;
revoke execute on function public.renacli_pdf_disponibilidad(bigint),public.renacli_registrar_pdf_automatico(bigint,text,text,text,date,date,text,text,text,timestamptz,text,text),public.renacli_registrar_verificacion_pdf(text,text,text) from public,anon,authenticated;
grant execute on function public.renacli_pdf_disponibilidad(bigint),public.renacli_registrar_pdf_automatico(bigint,text,text,text,date,date,text,text,text,timestamptz,text,text),public.renacli_registrar_verificacion_pdf(text,text,text) to service_role;
