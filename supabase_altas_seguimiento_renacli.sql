create table if not exists public.renacli_altas_seguimiento(
 matriculado_id bigint not null references public.matriculados(id) on delete cascade,
 matricula text not null,
 vencimiento date not null,
 creado_en timestamptz not null default now(),
 mensaje_pago_enviado_en timestamptz,
 bienvenida_enviada_en timestamptz,
 cerrado_en timestamptz,
 primary key(matriculado_id,vencimiento)
);
alter table public.renacli_altas_seguimiento enable row level security;
revoke all on public.renacli_altas_seguimiento from public,anon,authenticated;
grant select,insert,update on public.renacli_altas_seguimiento to service_role;
create index if not exists renacli_altas_pendientes_idx on public.renacli_altas_seguimiento(creado_en) where cerrado_en is null;
