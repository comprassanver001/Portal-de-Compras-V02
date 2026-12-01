-- plan_tablas_29.sql · 01-dic-2026 · plan_ventas acepta la empresa MAYOREO (hoja VENTAS_MAYOREO de la plantilla de ventas; se usa para detectar el llenado de tiendas)
alter table public.plan_ventas drop constraint if exists plan_ventas_empresa_check;
alter table public.plan_ventas add constraint plan_ventas_empresa_check check (empresa = any (array['SANVER'::text,'MF'::text,'MAYOREO'::text]));
