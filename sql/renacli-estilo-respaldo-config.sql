begin;
alter table public.renacli_operadores add column color_tema bigint generated always as identity;
alter table public.renacli_operadores add constraint renacli_operadores_color_tema_unique unique(color_tema);
create table public.renacli_respaldo_config (
 id smallint primary key check (id=1),
 retencion smallint not null default 3 check(retencion in (2,3,5,7)),
 horario time not null default '03:00',
 actualizado_en timestamptz not null default now()
);
insert into public.renacli_respaldo_config(id) values(1);
alter table public.renacli_respaldo_config enable row level security;
revoke all on public.renacli_respaldo_config from public,anon,authenticated;
grant select,update on public.renacli_respaldo_config to service_role;
commit;
