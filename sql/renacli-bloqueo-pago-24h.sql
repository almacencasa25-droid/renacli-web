begin;
-- El bloqueo económico es derivado, no cambia estado disciplinario, matrícula ni teléfono vinculado.
create function public.renacli_estado_pago_acceso(p_id bigint) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('pendiente',q.desde is not null,'bloqueado',coalesce(q.desde+interval '24 hours'<=now(),false),'desde',q.desde,'limite',q.desde+interval '24 hours')
 from public.matriculados m
 cross join lateral (
 select min(o.creado_en) filter(where o.estado in ('pendiente','revision')) as desde
 from public.renacli_ordenes_pago o
 where o.matriculado_id=m.id and o.matricula_snapshot=m.numero_matricula
 and o.vencimiento_snapshot=m.fecha_vencimiento and o.tipo='regularizacion'
 and not exists(select 1 from public.renacli_ordenes_pago p where p.matriculado_id=m.id and p.matricula_snapshot=m.numero_matricula and p.vencimiento_snapshot=m.fecha_vencimiento and p.tipo='regularizacion' and p.estado in ('pagado','aplicado','pagado_manual','bonificado'))
 ) q where m.id=p_id
$$;
revoke all on function public.renacli_estado_pago_acceso(bigint) from public,anon,authenticated;
grant execute on function public.renacli_estado_pago_acceso(bigint) to service_role;
do $m$
declare src text; a text;
begin
 src:=pg_get_functiondef('public.renacli_registrar_verificacion_pdf(text,text,text)'::regprocedure);
 a:='if d.verificado_en is not null then return ''registrado''; end if;';
 if position(a in src)=0 then raise exception 'No coincide verificacion';end if;
 execute replace(src,a,'if coalesce((public.renacli_estado_pago_acceso(m.id)->>''pendiente'')::boolean,true) then return ''invalido'';end if; '||a);
end $m$;
commit;
