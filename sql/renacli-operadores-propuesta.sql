-- Preparación del portal de operadores; aplicar únicamente tras validar el entorno.
begin;
create table public.renacli_operadores (
 id uuid primary key default gen_random_uuid(), usuario text not null unique check(usuario ~ '^[a-z0-9._-]{3,40}$'), nombre text not null,
 clave_hash text not null, activo boolean not null default true,
 permiso_alta boolean not null default true, permiso_editar boolean not null default true,
 permiso_acreditar boolean not null default false, permiso_suspender boolean not null default false,
 creado_en timestamptz not null default now(), intentos integer not null default 0, bloqueado_hasta timestamptz
);
create table public.renacli_operador_sesiones (
 token_hash text primary key, operador_id uuid not null references public.renacli_operadores(id) on delete cascade,
 vence_en timestamptz not null, creado_en timestamptz not null default now()
);
create index renacli_operador_sesiones_usuario on public.renacli_operador_sesiones(operador_id);
create table public.renacli_operador_auditoria (
 id bigint generated always as identity primary key, operador_id uuid not null references public.renacli_operadores(id),
 accion text not null, matriculado_id bigint, orden_id uuid, detalle jsonb not null default '{}'::jsonb,
 creado_en timestamptz not null default now()
);
create index renacli_operador_auditoria_operador on public.renacli_operador_auditoria(operador_id,creado_en desc);
create index renacli_operador_auditoria_matricula on public.renacli_operador_auditoria(matriculado_id,creado_en desc);
create table public.renacli_operador_altas (
 matriculado_id bigint primary key references public.matriculados(id) on delete cascade,
 operador_id uuid not null references public.renacli_operadores(id), creado_en timestamptz not null default now()
);
alter table public.renacli_operadores enable row level security;
alter table public.renacli_operador_sesiones enable row level security;
alter table public.renacli_operador_auditoria enable row level security;
alter table public.renacli_operador_altas enable row level security;
revoke all on public.renacli_operadores,public.renacli_operador_sesiones,public.renacli_operador_auditoria,public.renacli_operador_altas from public,anon,authenticated;
grant select,insert,update,delete on public.renacli_operadores,public.renacli_operador_sesiones,public.renacli_operador_altas to service_role;
grant select,insert on public.renacli_operador_auditoria to service_role;
grant usage,select on sequence public.renacli_operador_auditoria_id_seq to service_role;
-- Impide DNIs duplicados incluso cuando el administrador y un operador guardan simultáneamente.
create unique index renacli_matriculados_dni_normalizado_unico on public.matriculados ((regexp_replace(coalesce(dni,''),'[^0-9]','','g'))) where regexp_replace(coalesce(dni,''),'[^0-9]','','g') ~ '^[0-9]{7,8} y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if coalesce(p_datos->>'dni','') !~ '^[0-9]{7,8} or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion='foto' then
   if not u.permiso_alta or not exists(select 1 from public.renacli_operador_altas where matriculado_id=p_id) or m.estado is distinct from 'vigente' or coalesce(m.foto_url,'')<>'' then raise exception 'Fotografía no autorizada'; end if;
   if coalesce(p_datos->>'ruta','') !~ ('^'||p_id::text||'/operador-[a-f0-9-]{36}\\.(jpg|png|webp)
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   if p_accion<>'acreditar' and coalesce(m.foto_url,'')='' and exists(select 1 from public.renacli_operador_altas where matriculado_id=p_id) then raise exception 'Fotografía pendiente'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if coalesce(p_datos->>'disponible','') not in ('si','no') then raise exception 'Respuesta inválida'; end if;
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if (select count(*) from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado<>'cancelado')<>1 then raise exception 'Revisar órdenes'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when coalesce(m.foto_url,'')='' and exists(select 1 from public.renacli_operador_altas oa where oa.matriculado_id=m.id) then 'Fotografía pendiente'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
;
-- Bloqueo de intentos y creación de sesión en la misma transacción.
create function public.renacli_operador_iniciar(p_id uuid,p_hash_observado text,p_correcta boolean,p_token text) returns boolean
language plpgsql security invoker set search_path='' as $
declare u public.renacli_operadores%rowtype; n integer;
begin
 select * into u from public.renacli_operadores where id=p_id for update;
 if not found or not u.activo or u.clave_hash is distinct from p_hash_observado or (u.bloqueado_hasta is not null and u.bloqueado_hasta>now()) then return false; end if;
 if p_correcta is distinct from true then
  n:=u.intentos+1;
  update public.renacli_operadores set intentos=case when n>=5 then 0 else n end,bloqueado_hasta=case when n>=5 then now()+interval '15 minutes' else null end where id=u.id;
  return false;
 end if;
 if coalesce(p_token,'') !~ '^[a-f0-9]{64} y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 then return false; end if;
 delete from public.renacli_operador_sesiones where operador_id=u.id and vence_en<=now();
 insert into public.renacli_operador_sesiones(token_hash,operador_id,vence_en) values(p_token,u.id,now()+interval '8 hours');
 update public.renacli_operadores set intentos=0,bloqueado_hasta=null where id=u.id;
 return true;
end $;
revoke all on function public.renacli_operador_iniciar(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.renacli_operador_iniciar(uuid,text,boolean,text) to service_role;
-- Todas las mutaciones se autorizan y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 or length(btrim(coalesce(p_datos->>'telefono',''))) not between 6 and 60 or length(btrim(coalesce(p_datos->>'email',''))) not between 5 and 200 or coalesce(p_datos->>'email','') !~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+ or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
;
-- Bloqueo de intentos y creación de sesión en la misma transacción.
create function public.renacli_operador_iniciar(p_id uuid,p_hash_observado text,p_correcta boolean,p_token text) returns boolean
language plpgsql security invoker set search_path='' as $
declare u public.renacli_operadores%rowtype; n integer;
begin
 select * into u from public.renacli_operadores where id=p_id for update;
 if not found or not u.activo or u.clave_hash is distinct from p_hash_observado or (u.bloqueado_hasta is not null and u.bloqueado_hasta>now()) then return false; end if;
 if p_correcta is distinct from true then
  n:=u.intentos+1;
  update public.renacli_operadores set intentos=case when n>=5 then 0 else n end,bloqueado_hasta=case when n>=5 then now()+interval '15 minutes' else null end where id=u.id;
  return false;
 end if;
 if coalesce(p_token,'') !~ '^[a-f0-9]{64} y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 then return false; end if;
 delete from public.renacli_operador_sesiones where operador_id=u.id and vence_en<=now();
 insert into public.renacli_operador_sesiones(token_hash,operador_id,vence_en) values(p_token,u.id,now()+interval '8 hours');
 update public.renacli_operadores set intentos=0,bloqueado_hasta=null where id=u.id;
 return true;
end $;
revoke all on function public.renacli_operador_iniciar(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.renacli_operador_iniciar(uuid,text,boolean,text) to service_role;
-- Todas las mutaciones se autorizan y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 or length(btrim(coalesce(p_datos->>'domicilio',''))) not between 3 and 250 or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
;
-- Bloqueo de intentos y creación de sesión en la misma transacción.
create function public.renacli_operador_iniciar(p_id uuid,p_hash_observado text,p_correcta boolean,p_token text) returns boolean
language plpgsql security invoker set search_path='' as $
declare u public.renacli_operadores%rowtype; n integer;
begin
 select * into u from public.renacli_operadores where id=p_id for update;
 if not found or not u.activo or u.clave_hash is distinct from p_hash_observado or (u.bloqueado_hasta is not null and u.bloqueado_hasta>now()) then return false; end if;
 if p_correcta is distinct from true then
  n:=u.intentos+1;
  update public.renacli_operadores set intentos=case when n>=5 then 0 else n end,bloqueado_hasta=case when n>=5 then now()+interval '15 minutes' else null end where id=u.id;
  return false;
 end if;
 if coalesce(p_token,'') !~ '^[a-f0-9]{64} y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 then return false; end if;
 delete from public.renacli_operador_sesiones where operador_id=u.id and vence_en<=now();
 insert into public.renacli_operador_sesiones(token_hash,operador_id,vence_en) values(p_token,u.id,now()+interval '8 hours');
 update public.renacli_operadores set intentos=0,bloqueado_hasta=null where id=u.id;
 return true;
end $;
revoke all on function public.renacli_operador_iniciar(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.renacli_operador_iniciar(uuid,text,boolean,text) to service_role;
-- Todas las mutaciones se autorizan y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
) or right(coalesce(p_datos->>'url',''),length('/storage/v1/object/public/fotos-matriculados/'||(p_datos->>'ruta'))) is distinct from '/storage/v1/object/public/fotos-matriculados/'||(p_datos->>'ruta') then raise exception 'Ruta de foto inválida'; end if;
   if not exists(select 1 from storage.objects where bucket_id='fotos-matriculados' and name=p_datos->>'ruta') then raise exception 'Archivo no disponible'; end if;
   update public.matriculados set foto_url=p_datos->>'url' where id=p_id;
   v_detalle:=jsonb_build_object('archivo',p_datos->>'ruta');
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
;
-- Bloqueo de intentos y creación de sesión en la misma transacción.
create function public.renacli_operador_iniciar(p_id uuid,p_hash_observado text,p_correcta boolean,p_token text) returns boolean
language plpgsql security invoker set search_path='' as $
declare u public.renacli_operadores%rowtype; n integer;
begin
 select * into u from public.renacli_operadores where id=p_id for update;
 if not found or not u.activo or u.clave_hash is distinct from p_hash_observado or (u.bloqueado_hasta is not null and u.bloqueado_hasta>now()) then return false; end if;
 if p_correcta is distinct from true then
  n:=u.intentos+1;
  update public.renacli_operadores set intentos=case when n>=5 then 0 else n end,bloqueado_hasta=case when n>=5 then now()+interval '15 minutes' else null end where id=u.id;
  return false;
 end if;
 if coalesce(p_token,'') !~ '^[a-f0-9]{64} y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 then return false; end if;
 delete from public.renacli_operador_sesiones where operador_id=u.id and vence_en<=now();
 insert into public.renacli_operador_sesiones(token_hash,operador_id,vence_en) values(p_token,u.id,now()+interval '8 hours');
 update public.renacli_operadores set intentos=0,bloqueado_hasta=null where id=u.id;
 return true;
end $;
revoke all on function public.renacli_operador_iniciar(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.renacli_operador_iniciar(uuid,text,boolean,text) to service_role;
-- Todas las mutaciones se autorizan y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 or length(btrim(coalesce(p_datos->>'telefono',''))) not between 6 and 60 or length(btrim(coalesce(p_datos->>'email',''))) not between 5 and 200 or coalesce(p_datos->>'email','') !~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+ or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
;
-- Bloqueo de intentos y creación de sesión en la misma transacción.
create function public.renacli_operador_iniciar(p_id uuid,p_hash_observado text,p_correcta boolean,p_token text) returns boolean
language plpgsql security invoker set search_path='' as $
declare u public.renacli_operadores%rowtype; n integer;
begin
 select * into u from public.renacli_operadores where id=p_id for update;
 if not found or not u.activo or u.clave_hash is distinct from p_hash_observado or (u.bloqueado_hasta is not null and u.bloqueado_hasta>now()) then return false; end if;
 if p_correcta is distinct from true then
  n:=u.intentos+1;
  update public.renacli_operadores set intentos=case when n>=5 then 0 else n end,bloqueado_hasta=case when n>=5 then now()+interval '15 minutes' else null end where id=u.id;
  return false;
 end if;
 if coalesce(p_token,'') !~ '^[a-f0-9]{64} y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 then return false; end if;
 delete from public.renacli_operador_sesiones where operador_id=u.id and vence_en<=now();
 insert into public.renacli_operador_sesiones(token_hash,operador_id,vence_en) values(p_token,u.id,now()+interval '8 hours');
 update public.renacli_operadores set intentos=0,bloqueado_hasta=null where id=u.id;
 return true;
end $;
revoke all on function public.renacli_operador_iniciar(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.renacli_operador_iniciar(uuid,text,boolean,text) to service_role;
-- Todas las mutaciones se autorizan y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 or length(btrim(coalesce(p_datos->>'domicilio',''))) not between 3 and 250 or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
;
-- Bloqueo de intentos y creación de sesión en la misma transacción.
create function public.renacli_operador_iniciar(p_id uuid,p_hash_observado text,p_correcta boolean,p_token text) returns boolean
language plpgsql security invoker set search_path='' as $
declare u public.renacli_operadores%rowtype; n integer;
begin
 select * into u from public.renacli_operadores where id=p_id for update;
 if not found or not u.activo or u.clave_hash is distinct from p_hash_observado or (u.bloqueado_hasta is not null and u.bloqueado_hasta>now()) then return false; end if;
 if p_correcta is distinct from true then
  n:=u.intentos+1;
  update public.renacli_operadores set intentos=case when n>=5 then 0 else n end,bloqueado_hasta=case when n>=5 then now()+interval '15 minutes' else null end where id=u.id;
  return false;
 end if;
 if coalesce(p_token,'') !~ '^[a-f0-9]{64} y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
 then return false; end if;
 delete from public.renacli_operador_sesiones where operador_id=u.id and vence_en<=now();
 insert into public.renacli_operador_sesiones(token_hash,operador_id,vence_en) values(p_token,u.id,now()+interval '8 hours');
 update public.renacli_operadores set intentos=0,bloqueado_hasta=null where id=u.id;
 return true;
end $;
revoke all on function public.renacli_operador_iniciar(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.renacli_operador_iniciar(uuid,text,boolean,text) to service_role;
-- Todas las mutaciones se autorizan y auditan dentro de una transacción. No se permite borrar matrículas.
create function public.renacli_operador_mutacion(p_token text,p_accion text,p_id bigint,p_datos jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.renacli_operadores%rowtype; m public.matriculados%rowtype; o public.renacli_ordenes_pago%rowtype; t public.renacli_altas_seguimiento%rowtype;
v_dni text; v_nombre text; v_matricula text; v_res text; v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; v_vence date; v_orden uuid; v_motivo text; v_detalle jsonb:='{}'::jsonb; v_cred boolean;
begin
 select a.* into u from public.renacli_operadores a join public.renacli_operador_sesiones s on s.operador_id=a.id
 where s.token_hash=p_token and s.vence_en>now() and a.activo for update of a,s;
 if not found then raise exception 'Sesión inválida'; end if;
 if p_accion='alta' then
  if not u.permiso_alta then raise exception 'Permiso insuficiente'; end if;
  v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g'); v_nombre:=btrim(coalesce(p_datos->>'nombre',''));
  if v_dni !~ '^[0-9]{7,8}$' or length(v_nombre) not between 3 and 150 or length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120 or length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120 then raise exception 'Datos inválidos'; end if;
  -- Bloqueo transaccional para impedir altas simultáneas duplicadas, incluso con el administrador.
  lock table public.matriculados in share row exclusive mode;
  if exists(select 1 from public.matriculados where regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
  v_vence:=(v_hoy+interval '1 year')::date;
  insert into public.matriculados(apellido_nombre,dni,telefono,email,domicilio,localidad,provincia,especialidad,categoria_tecnica,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,estado)
  values(v_nombre,v_dni,left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),left(coalesce(p_datos->>'domicilio',''),250),left(btrim(p_datos->>'localidad'),120),left(btrim(p_datos->>'provincia'),120),'Climatización y refrigeración','base',v_hoy,v_hoy,v_vence,'vigente') returning id into p_id;
  v_matricula:=public.asignar_matricula_rnc(p_id);
  if v_matricula is null or v_matricula !~ '^RNC-[0-9]{6}$' then raise exception 'No se asignó matrícula'; end if;
  insert into public.renacli_altas_seguimiento(matriculado_id,matricula,vencimiento) values(p_id,v_matricula,v_vence);
  insert into public.renacli_operador_altas(matriculado_id,operador_id) values(p_id,u.id);
  v_detalle:=jsonb_build_object('matricula',v_matricula);
 else
  -- El DNI se comprueba bajo el mismo bloqueo que las altas, antes de tomar el bloqueo de fila.
  if p_accion='editar' then lock table public.matriculados in share row exclusive mode; end if;
  if p_accion='acreditar' then perform 1 from public.renacli_ordenes_pago where id=(p_datos->>'orden')::uuid and matriculado_id=p_id for update; end if;
  select * into m from public.matriculados where id=p_id for update;
  if not found or coalesce(m.numero_matricula,'') !~ '^RNC-[0-9]{6}$' then raise exception 'Matrícula inexistente'; end if;
  if p_accion='editar' then
   if not u.permiso_editar then raise exception 'Permiso insuficiente'; end if;
   v_dni:=regexp_replace(coalesce(p_datos->>'dni',''),'[^0-9]','','g');
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if v_dni !~ '^[0-9]{7,8}$' or length(v_motivo) not between 5 and 300 then raise exception 'DNI o motivo inválido'; end if;
   if exists(select 1 from public.matriculados where id<>p_id and regexp_replace(coalesce(dni,''),'[^0-9]','','g')=v_dni) then raise exception 'DNI existente'; end if;
   -- No tocar claves, vinculaciones ni identificadores de matrícula.
   if (p_datos ? 'nombre' and length(btrim(coalesce(p_datos->>'nombre',''))) not between 3 and 150) or (p_datos ? 'localidad' and length(btrim(coalesce(p_datos->>'localidad',''))) not between 2 and 120) or (p_datos ? 'provincia' and length(btrim(coalesce(p_datos->>'provincia',''))) not between 2 and 120) then raise exception 'Datos inválidos'; end if;
   update public.matriculados set dni=v_dni, apellido_nombre=case when p_datos ? 'nombre' then left(btrim(p_datos->>'nombre'),150) else apellido_nombre end,telefono=case when p_datos ? 'telefono' then left(p_datos->>'telefono',60) else telefono end,email=case when p_datos ? 'email' then left(p_datos->>'email',200) else email end,domicilio=case when p_datos ? 'domicilio' then left(p_datos->>'domicilio',250) else domicilio end,localidad=case when p_datos ? 'localidad' then left(btrim(p_datos->>'localidad'),120) else localidad end,provincia=case when p_datos ? 'provincia' then left(btrim(p_datos->>'provincia'),120) else provincia end where id=p_id;
   v_detalle:=jsonb_build_object('dni_anterior',m.dni,'dni_nuevo',v_dni,'motivo',v_motivo,'datos_anteriores',jsonb_build_object('nombre',m.apellido_nombre,'telefono',m.telefono,'email',m.email,'domicilio',m.domicilio,'localidad',m.localidad,'provincia',m.provincia),'datos_nuevos',p_datos - 'motivo');
  elsif p_accion='suspender' then
   if not u.permiso_suspender or m.estado is distinct from 'vigente' then raise exception 'Operación no autorizada'; end if;
   v_motivo:=btrim(coalesce(p_datos->>'motivo',''));
   if length(v_motivo) not between 5 and 300 then raise exception 'Motivo obligatorio'; end if;
   update public.matriculados set estado='suspendida' where id=p_id;
   v_detalle:=jsonb_build_object('estado_anterior',m.estado,'estado_nuevo','suspendida','motivo',v_motivo);
  elsif p_accion in ('disponibilidad','clave','solicitud','envio','cierre','acreditar') then
   if p_accion='acreditar' then
    if not u.permiso_acreditar then raise exception 'Permiso insuficiente'; end if;
   elsif not u.permiso_alta then raise exception 'Trámite no autorizado'; end if;
   if m.estado is distinct from 'vigente' or m.fecha_vencimiento is null or m.fecha_vencimiento<v_hoy then raise exception 'Matrícula no vigente'; end if;
   select * into t from public.renacli_altas_seguimiento where matriculado_id=p_id and vencimiento=m.fecha_vencimiento for update;
   if p_accion<>'acreditar' and (not found or t.cerrado_en is not null or t.matricula is distinct from m.numero_matricula) then raise exception 'Trámite no disponible'; end if;
   select exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id and habilitada and dispositivo_id is not null and dispositivo_vinculado_at is not null) into v_cred;
   if p_accion='disponibilidad' then
    if exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Etapa ya superada'; end if;
    update public.renacli_altas_seguimiento set disponibilidad_tecnico=(p_datos->>'disponible')='si',disponibilidad_registrada_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
   elsif p_accion='clave' then
    if t.disponibilidad_tecnico is distinct from true or exists(select 1 from public.credenciales_app_tecnico where matriculado_id=p_id) or length(coalesce(p_datos->>'clave','')) not between 8 and 128 then raise exception 'No se puede generar clave'; end if;
    perform public.guardar_clave_app_tecnico(p_id,p_datos->>'clave');
   elsif p_accion='solicitud' then
    -- La orden se crea mediante el cálculo comercial vigente del servidor; aquí se comprueban sus datos y el trámite.
    if not v_cred or exists(select 1 from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then raise exception 'Vinculación pendiente u orden existente'; end if;
    declare valor record; cfg record; descuento numeric; beneficio text; v_codigo text; total numeric; limite timestamptz; derivado boolean; begin
     v_codigo:=case when m.fecha_ultima_acreditacion>m.fecha_emision then 'renovacion' else 'alta' end;
     select * into valor from public.renacli_valores_vigentes where renacli_valores_vigentes.codigo=v_codigo;
     if not found or valor.importe is null or valor.importe<=0 then raise exception 'Tarifa no disponible'; end if;
     select * into cfg from public.renacli_transferencia_config where id=1;
     if not found then raise exception 'Cuenta no configurada'; end if;
     derivado:=coalesce(p_datos->>'enfriar','')='si';
     beneficio:=case when v_codigo='alta' and valor.descuento>0 then 'promocion' when v_codigo='alta' and derivado and valor.beneficio_enfriar>0 then 'enfriar' else 'regular' end;
     descuento:=case beneficio when 'promocion' then valor.descuento when 'enfriar' then valor.beneficio_enfriar else 0 end;
     total:=round(valor.importe*(100-descuento)/100,2);
     if total<=0 then raise exception 'Bonificación total requiere administrador'; end if;
     limite:=now()+make_interval(hours=>valor.solicitud_horas);
     if beneficio='promocion' and valor.promocion_fin is not null then limite:=least(limite,((valor.promocion_fin+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')); end if;
     if limite<=now() then raise exception 'Promoción vencida'; end if;
     insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,canal_pago,procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,transferencia_token,transferencia_alias,transferencia_titular)
     values('regularizacion',p_id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,total,'transferencia',case when derivado then 'enfriar' else null end,valor.importe,descuento,beneficio,case when beneficio='promocion' then valor.promocion_nombre else null end,v_codigo,limite,gen_random_uuid(),cfg.alias,cfg.titular) returning id into v_orden;
     v_detalle:=jsonb_build_object('importe',total);
    end;
   elsif p_accion='envio' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and canal_pago='transferencia' and estado='pendiente';
    if not found or o.transferencia_token is null or (o.solicitud_vence_en is not null and o.solicitud_vence_en<=now()) then raise exception 'Solicitud no disponible'; end if;
    update public.renacli_altas_seguimiento set mensaje_pago_enviado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento;
    v_orden:=o.id;
   elsif p_accion='acreditar' then
    if coalesce(p_datos->>'confirmar','')<>'si' then raise exception 'Confirmación bancaria obligatoria'; end if;
    v_orden:=(p_datos->>'orden')::uuid;
    select * into o from public.renacli_ordenes_pago where id=v_orden and matriculado_id=p_id;
    if not found then raise exception 'Orden no disponible'; end if;
    v_res:=public.renacli_confirmar_transferencia(v_orden,p_datos->>'operacion',(p_datos->>'importe')::numeric,(p_datos->>'fecha')::date);
    if v_res<>'confirmado' then raise exception 'Transferencia rechazada: %',v_res; end if;
    v_detalle:=jsonb_build_object('importe',o.importe,'operacion',upper(btrim(p_datos->>'operacion')),'conciliacion','pendiente de revisión administrativa');
   elsif p_accion='cierre' then
    if not v_cred then raise exception 'Vinculación pendiente'; end if;
    if not (m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null) then raise exception 'Aceptación de condiciones pendiente'; end if;
    select * into o from public.renacli_ordenes_pago where matriculado_id=p_id and vencimiento_snapshot=m.fecha_vencimiento and matricula_snapshot=m.numero_matricula and estado in ('aplicado','pagado','pagado_manual','bonificado') and comprobante_numero is not null;
    if not found then raise exception 'Pago o comprobante pendiente'; end if;
    update public.renacli_altas_seguimiento set bienvenida_enviada_en=now(),cerrado_en=now() where matriculado_id=p_id and vencimiento=m.fecha_vencimiento and cerrado_en is null;
    v_orden:=o.id;
   end if;
  else raise exception 'Acción no permitida'; end if;
 end if;
 insert into public.renacli_operador_auditoria(operador_id,accion,matriculado_id,orden_id,detalle) values(u.id,p_accion,p_id,v_orden,v_detalle);
 return jsonb_build_object('ok',true,'id',p_id);
end $$;
revoke all on function public.renacli_operador_mutacion(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.renacli_operador_mutacion(text,text,bigint,jsonb) to service_role;
-- Vista operativa: únicamente trámites de alta sin cierre, nunca totales generales.
create view public.renacli_operador_pendientes with (security_invoker=true) as
select t.matriculado_id,t.matricula,t.creado_en,m.apellido_nombre,m.estado,
 case when m.id is null or m.estado is distinct from 'vigente' or m.fecha_vencimiento is distinct from t.vencimiento or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then 'Revisar matrícula'
 when c.matriculado_id is null and t.disponibilidad_tecnico is distinct from true then case when t.disponibilidad_tecnico=false then 'En espera del técnico' else 'Consultar disponibilidad' end
 when c.matriculado_id is null then 'Generar clave'
 when c.habilitada is distinct from true then 'Revisar acceso'
 when c.dispositivo_id is null or c.dispositivo_vinculado_at is null then 'Vincular credencial'
 when coalesce(o.cantidad,0)>1 then 'Revisar órdenes'
 when o.id is null then 'Generar solicitud de pago'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and o.comprobante_numero is null then 'Comprobante pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') and not coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) then 'Aceptación de condiciones pendiente'
 when o.estado in ('pagado','pagado_manual','aplicado','bonificado') then 'Enviar bienvenida y cerrar'
 when o.estado='pendiente' and o.transferencia_aviso_en is not null then 'Verificar transferencia informada'
 when o.estado='pendiente' and t.mensaje_pago_enviado_en is null then 'Enviar solicitud de pago'
 when o.estado='pendiente' then 'Pendiente de pago'
 else 'Revisar pago' end as etapa,
 coalesce(o.estado,'sin_orden') as estado_pago, o.importe, coalesce(m.acepta_reglamento and m.acepta_privacidad and m.fecha_aceptacion_terminos is not null,false) as condiciones_aceptadas
from public.renacli_altas_seguimiento t
left join public.matriculados m on m.id=t.matriculado_id
left join public.credenciales_app_tecnico c on c.matriculado_id=t.matriculado_id
left join lateral (select p.id,p.estado,p.importe,p.comprobante_numero,p.transferencia_aviso_en,count(*) over() as cantidad from public.renacli_ordenes_pago p where p.matriculado_id=t.matriculado_id and p.vencimiento_snapshot=t.vencimiento and p.matricula_snapshot=t.matricula and p.estado<>'cancelado' order by p.creado_en desc limit 1) o on true
where t.cerrado_en is null;
revoke all on public.renacli_operador_pendientes from public,anon,authenticated;
grant select on public.renacli_operador_pendientes to service_role;
commit;
