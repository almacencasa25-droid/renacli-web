-- Registro histórico confirmado por administración, sin inventar importe, fecha ni medio de pago.
alter table public.renacli_ordenes_pago
 alter column importe drop not null,
 drop constraint renacli_ordenes_pago_estado_check,
 drop constraint renacli_ordenes_pago_importe_check,
 add constraint renacli_ordenes_pago_estado_check check (estado in ('pendiente','pagado','aplicado','revision','cancelado','bonificado','pagado_manual')),
 add constraint renacli_ordenes_pago_importe_check check (
   (estado='bonificado' and importe is not null and importe=0 and tipo='regularizacion' and orden_mp_id is null and pago_id is null and enlace is null and vendedor_mp_id is null and pagado_en is null and aplicado_en is not null and nullif(btrim(detalle),'') is not null)
   or (estado='pagado_manual' and importe is null and tipo='regularizacion' and orden_mp_id is null and pago_id is null and enlace is null and vendedor_mp_id is null and pagado_en is null and nullif(btrim(detalle),'') is not null)
   or (estado not in ('bonificado','pagado_manual') and importe is not null and importe>0)
 );
