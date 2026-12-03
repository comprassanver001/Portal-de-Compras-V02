-- ═══════════════════════════════════════════════════════════════════
-- Portal de Compras V2 · AMBIENTE DE PRUEBAS · tablas 07 (Carga del día con los reportes del sistema)
-- Proyecto Supabase: «Portal de operaciones compras». Tablas NUEVAS con prefijo lab_. No modifica nada existente.
-- Se puede volver a correr sin error.
-- ═══════════════════════════════════════════════════════════════════

-- Variables de la carga (estatus que entran, sucursal de las OCs, proveedores fuera del BO, regla SIN COMPRA, exclusiones…)
create table if not exists lab_carga_config (
  id              text primary key,          -- 'cargas'
  valor           jsonb not null,
  actualizado_por text,
  actualizado_en  timestamptz not null default now()
);

-- Reportes periódicos guardados (archivo de tiempos con ABC y RP06-09): solo las columnas que usa el cálculo
create table if not exists lab_carga_archivo (
  tipo           text primary key,           -- 'tiempos' | 'rp0609'
  nombre         text,                       -- nombre del archivo que se subió
  fecha_reporte  date,
  filas          integer,
  datos          jsonb not null,
  cargado_por    text,
  cargado_en     timestamptz not null default now()
);

-- Resultado de cada día: carga nueva contra lo que guardó producción con el Excel maestro
create table if not exists lab_carga_dia (
  fecha       date primary key,
  resumen     jsonb not null,
  creado_por  text,
  creado_en   timestamptz not null default now()
);

alter table lab_carga_config  enable row level security;
alter table lab_carga_archivo enable row level security;
alter table lab_carga_dia     enable row level security;
drop policy if exists lab_carga_config_auth  on lab_carga_config;
drop policy if exists lab_carga_archivo_auth on lab_carga_archivo;
drop policy if exists lab_carga_dia_auth     on lab_carga_dia;
create policy lab_carga_config_auth  on lab_carga_config  for all to authenticated using (true) with check (true);
create policy lab_carga_archivo_auth on lab_carga_archivo for all to authenticated using (true) with check (true);
create policy lab_carga_dia_auth     on lab_carga_dia     for all to authenticated using (true) with check (true);

select (select count(*) from lab_carga_config) as config, (select count(*) from lab_carga_archivo) as archivos, (select count(*) from lab_carga_dia) as dias;
