alter table public.renacli_altas_seguimiento
 add column if not exists disponibilidad_tecnico boolean,
 add column if not exists disponibilidad_registrada_en timestamptz;
comment on column public.renacli_altas_seguimiento.disponibilidad_tecnico is 'NULL: falta consultar; false: técnico no disponible; true: técnico confirmó disponibilidad. Registro administrativo por período.';
comment on column public.renacli_altas_seguimiento.disponibilidad_registrada_en is 'Fecha de la última respuesta registrada por Administración.';
