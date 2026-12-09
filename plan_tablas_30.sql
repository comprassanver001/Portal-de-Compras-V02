-- plan_tablas_30.sql · 09-dic-2026 · ya aplicado en Supabase
-- Archivo del detalle diario: los días archivados (más de 90 días) siguen en dias_cargados con archivado=true
alter table public.dias_cargados add column if not exists archivado boolean not null default false;
-- Índice sin uso (1 consulta en toda su vida, 10 MB)
drop index if exists public.ix_detalle_comprador;
-- Mi Resumen (OCs cerradas por fecha) y OCs abiertas por clave (Seguimiento, Propuestas)
create index if not exists plan_oc_lineas_cerrada_idx on public.plan_oc_lineas (cerrada_en);
create index if not exists plan_oc_lineas_abiertas_idx on public.plan_oc_lineas (clave) where cerrada_en is null;
