-- ═══════════════════════════════════════════════════════════════════
-- Portal de Compras V2 · Venta real (dic-2026): resumen de tiendas por clave
-- Proyecto Supabase: «Portal de operaciones compras». Solo crea una VISTA nueva (no cambia ninguna tabla).
-- Se puede volver a correr sin error.
--
-- Por clave: número base total de las tiendas con base (las «B»/«BX» bloqueadas no cuentan), cuántas tiendas,
-- y lo que les falta para llegar a su base sumando tienda por tienda (existencia + por llegar), en la unidad de la
-- existencia de Mas Ferre (u = unidad básica de venta; el portal lo pasa a unidad mínima con el RP03-08).
-- Lee lab_red (venta y número base por tienda, de la plantilla de ventas) y lab_red_inv (existencias por tienda).
-- ═══════════════════════════════════════════════════════════════════
create or replace view lab_red_resumen as
with b as (
  select r.clave,
         upper(trim(regexp_replace(k, '^(CD\.|CIUDAD)\s*', '', 'i'))) as tienda,
         (x->>1)::numeric as base
  from lab_red r
  cross join lateral jsonb_each(r.datos->'t') as e(k, x)
  where jsonb_typeof(x->1) = 'number' and (x->>1)::numeric > 0
),
i as (
  select v.clave,
         upper(trim(regexp_replace(k, '^(CD\.|CIUDAD)\s*', '', 'i'))) as tienda,
         coalesce((x->>0)::numeric, 0) + coalesce((x->>1)::numeric, 0) as inv,
         v.datos->>'u' as u
  from lab_red_inv v
  cross join lateral jsonb_each(v.datos->'t') as e(k, x)
)
select b.clave,
       sum(b.base) as base,
       count(*) as tiendas,
       sum(greatest(0, b.base - coalesce(i.inv, 0))) as falta,
       max(i.u) as u
from b
left join i on i.clave = b.clave and i.tienda = b.tienda
group by b.clave;

grant select on lab_red_resumen to anon, authenticated;

-- Revisión: claves con número base y cuánto les falta (en unidad de venta)
select count(*) as claves_con_base, sum(case when falta > 0 then 1 else 0 end) as con_faltante from lab_red_resumen;
