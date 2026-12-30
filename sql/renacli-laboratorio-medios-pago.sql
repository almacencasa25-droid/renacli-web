create table public.renacli_laboratorio_matriculados (
 matricula text primary key check (matricula='RNC-111111'),
 nombre text not null,
 apellido text not null,
 dni text not null,
 email text not null,
 telefono text not null,
 domicilio text not null,
 localidad text not null,
 provincia text not null,
 especialidad text not null,
 creado_en timestamptz not null default now()
);
create table public.renacli_laboratorio_pagos (
 id uuid primary key default gen_random_uuid(),
 matricula text not null references public.renacli_laboratorio_matriculados(matricula),
 concepto text not null check (concepto in ('alta','renovacion')),
 importe numeric(12,2) not null check (importe>=0),
 arancel numeric(12,2) not null check (arancel>0),
 descuento numeric(5,2) not null check (descuento between 0 and 100),
 estado text not null default 'pendiente' check (estado in ('pendiente','informada','acreditada','cancelada')),
 medio text check (medio in ('mp_transferencia','otra_transferencia','debito','credito')),
 referencia text,
 detalle text,
 comprobante text unique,
 creado_en timestamptz not null default now(),
 informado_en timestamptz,
 acreditado_en timestamptz,
 actualizado_en timestamptz not null default now()
);
create unique index renacli_laboratorio_pago_activo_unique on public.renacli_laboratorio_pagos(matricula) where estado in ('pendiente','informada');
alter table public.renacli_laboratorio_matriculados enable row level security;
alter table public.renacli_laboratorio_pagos enable row level security;
revoke all on public.renacli_laboratorio_matriculados,public.renacli_laboratorio_pagos from public,anon,authenticated;
grant select,insert,update on public.renacli_laboratorio_matriculados,public.renacli_laboratorio_pagos to service_role;
comment on table public.renacli_laboratorio_matriculados is 'Laboratorio aislado, datos ficticios; no valida matriculas ni se integra con el registro real.';
comment on table public.renacli_laboratorio_pagos is 'Simulaciones de pagos, fuera de las ordenes de pago y contabilidad reales. No procesa dinero.';
insert into public.renacli_laboratorio_matriculados(matricula,nombre,apellido,dni,email,telefono,domicilio,localidad,provincia,especialidad)
values ('RNC-111111','Medios de pago','Pruebas','00000000','medios-de-pago@example.invalid','0000000000','Calle Demostración 000','Villa Demostración','Buenos Aires (ficticio)','Climatización y refrigeración');
insert into public.renacli_laboratorio_pagos(matricula,concepto,importe,arancel,descuento)
select 'RNC-111111','alta',round(importe*(100-descuento)/100,2),importe,descuento
from public.renacli_valores_vigentes where codigo='alta' and importe>0 and descuento between 0 and 100;