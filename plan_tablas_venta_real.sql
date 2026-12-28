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
-- v2 (28-dic-2026): más rápida (la primera tardaba ~12 s por bloque y el portal no alcanzaba a leerla).
-- La existencia de cada tienda se busca directo por nombre (VALLES = CD. VALLES).
create or replace view lab_red_resumen as
select r.clave,
       sum((e.x->>1)::numeric) as base,
       count(*) as tiendas,
       sum(greatest(0, (e.x->>1)::numeric - (coalesce((z.y->>0)::numeric, 0) + coalesce((z.y->>1)::numeric, 0)))) as falta,
       max(v.datos->>'u') as u
from lab_red r
cross join lateral jsonb_each(r.datos->'t') as e(k, x)
left join lab_red_inv v on v.clave = r.clave
cross join lateral (select coalesce(v.datos->'t'->e.k, v.datos->'t'->('CD. ' || e.k)) as y) z
where jsonb_typeof(e.x->1) = 'number' and (e.x->>1)::numeric > 0
group by r.clave;

grant select on lab_red_resumen to anon, authenticated;

-- Revisión: claves con número base y cuánto les falta (en unidad de venta)
select count(*) as claves_con_base, sum(case when falta > 0 then 1 else 0 end) as con_faltante from lab_red_resumen;
