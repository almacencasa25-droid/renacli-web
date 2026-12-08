begin;
create table public.renacli_respaldo_pruebas (
 id uuid primary key, cuenta_sub text not null, archivo_id text not null,
 bytes bigint not null check(bytes>0), sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 estado text not null check(estado='verificada'), creado_en timestamptz not null default now()
);
alter table public.renacli_respaldo_pruebas enable row level security;
revoke all on public.renacli_respaldo_pruebas from public,anon,authenticated;
grant select,insert on public.renacli_respaldo_pruebas to service_role;
commit;
