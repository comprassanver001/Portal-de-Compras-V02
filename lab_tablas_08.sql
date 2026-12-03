-- ═══════════════════════════════════════════════════════════════════
-- Portal de Compras V2 · AMBIENTE DE PRUEBAS · tablas 08 (venta acumulada del mes y venta día por día)
-- Proyecto Supabase: «Portal de operaciones compras». Tablas NUEVAS con prefijo lab_. No modifica nada existente.
-- Se puede volver a correr sin error.
-- ═══════════════════════════════════════════════════════════════════

-- Acumulado del mes (del día 1 al día del corte) por empresa y clave. Se guardan los últimos cortes para sacar la diferencia.
create table if not exists lab_venta_acum (
  empresa     text not null,          -- SANVER | MAYOREO | MF
  corte       date not null,          -- último día incluido (la consulta es del día 1 a ayer)
  clave       bigint not null,
  acumulado   numeric not null,       -- SANVER y MAYOREO: VN UNI del RP02-24 · MF: unidad de venta de la tienda (como VENTAS_MF)
  cargado_en  timestamptz not null default now(),
  primary key (empresa, corte, clave)
);

-- Venta de cada día por diferencia de acumulados (dias > 1 = días juntos porque no se cargó algún día)
create table if not exists lab_venta_diaria (
  empresa     text not null,
  fecha       date not null,
  clave       bigint not null,
  venta       numeric not null,
  dias        integer not null default 1,
  cargado_en  timestamptz not null default now(),
  primary key (empresa, fecha, clave)
);

-- Último acumulado de Mas Ferre por sucursal (para la red de tiendas del laboratorio)
create table if not exists lab_venta_mf_suc (
  sucursal    text not null,
  clave       bigint not null,
  unidad      text,
  acumulado   numeric not null,
  corte       date not null,
  primary key (sucursal, clave)
);

alter table lab_venta_acum   enable row level security;
alter table lab_venta_diaria enable row level security;
alter table lab_venta_mf_suc enable row level security;
drop policy if exists lab_venta_acum_auth   on lab_venta_acum;
drop policy if exists lab_venta_diaria_auth on lab_venta_diaria;
drop policy if exists lab_venta_mf_suc_auth on lab_venta_mf_suc;
create policy lab_venta_acum_auth   on lab_venta_acum   for all to authenticated using (true) with check (true);
create policy lab_venta_diaria_auth on lab_venta_diaria for all to authenticated using (true) with check (true);
create policy lab_venta_mf_suc_auth on lab_venta_mf_suc for all to authenticated using (true) with check (true);

select (select count(*) from lab_venta_acum) as acumulados, (select count(*) from lab_venta_diaria) as dias, (select count(*) from lab_venta_mf_suc) as sucursales;
