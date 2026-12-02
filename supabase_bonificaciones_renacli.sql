-- Bonificación del período ya emitido; no altera estado ni fechas de matrícula.
alter table public.renacli_ordenes_pago
 drop constraint renacli_ordenes_pago_estado_check,
 drop constraint renacli_ordenes_pago_importe_check,
 add constraint renacli_ordenes_pago_estado_check check (estado in ('pendiente','pagado','aplicado','revision','cancelado','bonificado')),
 add constraint renacli_ordenes_pago_importe_check check (
   (estado='bonificado' and importe=0 and tipo='regularizacion' and orden_mp_id is null and pago_id is null and enlace is null and vendedor_mp_id is null and pagado_en is null and aplicado_en is not null and nullif(btrim(detalle),'') is not null)
   or (estado<>'bonificado' and importe>0)
 );
create function public.renacli_bonificar_periodo(p_id bigint,p_matricula text,p_vencimiento date,p_motivo text)
returns text language plpgsql security invoker set search_path='' as $$
declare m public.matriculados%rowtype;
begin
 if p_motivo is null or length(btrim(p_motivo)) not between 3 and 500 then return 'motivo'; end if;
 select * into m from public.matriculados where id=p_id for update;
 if not found or m.numero_matricula is null or m.numero_matricula is distinct from p_matricula
 or m.fecha_vencimiento is null or m.fecha_vencimiento is distinct from p_vencimiento
 or m.fecha_vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date
 or coalesce(lower(m.estado),'') like '%baja%' or coalesce(lower(m.estado),'') like '%liber%'
 then return 'referencia'; end if;
 if exists(select 1 from public.renacli_ordenes_pago where matriculado_id=m.id and vencimiento_snapshot=m.fecha_vencimiento and estado<>'cancelado') then return 'existente'; end if;
 insert into public.renacli_ordenes_pago(tipo,matriculado_id,matricula_snapshot,vencimiento_snapshot,acreditacion_snapshot,importe,estado,detalle,aplicado_en)
 values('regularizacion',m.id,m.numero_matricula,m.fecha_vencimiento,m.fecha_ultima_acreditacion,0,'bonificado',btrim(p_motivo),now());
 return 'bonificado';
 exception when unique_violation then return 'existente';
end $$;
revoke all on function public.renacli_bonificar_periodo(bigint,text,date,text) from public,anon,authenticated;
grant execute on function public.renacli_bonificar_periodo(bigint,text,date,text) to service_role;
