-- ═══════════════════════════════════════════════════════════════════
-- Portal de Compras V2 · LABORATORIO · tablas 09 (ABC asignada por periodo en los escenarios por grupo de claves)
-- Proyecto Supabase: «Portal de operaciones compras». Solo cambia la tabla del laboratorio lab_reglas_escenario
-- (creada con lab_tablas_06.sql). No toca ninguna tabla de producción. Se puede volver a correr sin error.
-- ═══════════════════════════════════════════════════════════════════
-- abc: clasificación que toman las claves de la regla durante su vigencia (AAA, A, B, C, X); null = la de cada clave
alter table lab_reglas_escenario add column if not exists abc text;
-- una regla puede asignar solo la ABC (con las variables generales), sin escenario
alter table lab_reglas_escenario alter column escenario_id drop not null;

select count(*) as reglas, count(abc) as con_abc from lab_reglas_escenario;
