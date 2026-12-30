alter table public.renacli_laboratorio_pagos add column transferencia_real boolean not null default false;
update public.renacli_laboratorio_pagos set transferencia_real=true,importe=1,arancel=1,descuento=0,detalle='Transferencia privada real de $1; independiente de la matrícula vigente y de la contabilidad RENACLI.',actualizado_en=now()
where matricula='RNC-111111' and estado='pendiente' and referencia is null and medio is null
and exists(select 1 from public.renacli_laboratorio_matriculados where matricula='RNC-111111' and titular_matricula='RNC-447052')
and exists(select 1 from public.matriculados where id=3 and numero_matricula='RNC-447052' and estado='vigente' and (renacli_estado_pago_acceso(id)->>'pendiente')='false');
comment on column public.renacli_laboratorio_pagos.transferencia_real is 'La solicitud permite solo informar una transferencia bancaria real de importe simbólico; no es una orden ni deuda de matriculación y no entra en contabilidad.';
