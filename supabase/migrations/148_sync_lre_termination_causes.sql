BEGIN;

-- Tabla Nº1, Anexo Nº2: https://www.dt.gob.cl/portal/1628/articles-119843_recurso_3.pdf
-- La conversión de fichas presupone las glosas del catálogo anterior (migración 132).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.lre_causales_termino
      WHERE code = 4 AND label = 'Vencimiento del plazo convenido (art.159 N°4)') THEN
    RAISE EXCEPTION 'Catálogo de causales distinto al esperado; revisar los códigos antes de migrar';
  END IF;
END $$;

ALTER TABLE public.lre_causales_termino ADD COLUMN settlement_cause_code varchar(20)
  REFERENCES public.settlement_causes(code);
ALTER TABLE public.settlements ADD COLUMN dt_termination_cause_code smallint
  REFERENCES public.lre_causales_termino(code);
ALTER TABLE public.employees ADD COLUMN legacy_termination_cause_code smallint;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS termination_date date;
COMMENT ON COLUMN public.employees.legacy_termination_cause_code IS
  'Código histórico anterior al catálogo oficial LRE. Si termination_cause_code está vacío, revisar la causal antes de exportar.';

-- Guardar el código anterior. Migrar solo las glosas con una correspondencia inequívoca.
UPDATE public.employees
SET legacy_termination_cause_code = termination_cause_code,
    termination_cause_code = CASE termination_cause_code
      WHEN 4 THEN 6 WHEN 6 THEN 7 WHEN 8 THEN 3 WHEN 9 THEN 8
      WHEN 10 THEN 24 WHEN 11 THEN 11 WHEN 12 THEN 12 WHEN 17 THEN 18
      WHEN 21 THEN 4 WHEN 29 THEN 5
      ELSE NULL
    END
WHERE termination_cause_code IS NOT NULL;

UPDATE public.lre_causales_termino SET active = false;
INSERT INTO public.lre_causales_termino (id, code, label, article, description, active, settlement_cause_code)
SELECT (1000 + code)::smallint, code, label, article, label, true, settlement_code
FROM (VALUES
  (3, 'Mutuo acuerdo de las partes', 'Art. 159 N°1', '159_1'),
  (4, 'Renuncia del trabajador', 'Art. 159 N°2', '159_2'),
  (5, 'Muerte del trabajador', 'Art. 159 N°3', '159_3'),
  (6, 'Vencimiento del plazo convenido', 'Art. 159 N°4', '159_4'),
  (7, 'Conclusión del trabajo o servicio', 'Art. 159 N°5', '159_5'),
  (8, 'Caso fortuito o fuerza mayor', 'Art. 159 N°6', '159_6'),
  (24, 'Falta de probidad', 'Art. 160 N°1 letra a)', '160_1'),
  (25, 'Conductas de acoso sexual', 'Art. 160 N°1 letra b)', '160_1'),
  (26, 'Vías de hecho', 'Art. 160 N°1 letra c)', '160_1'),
  (27, 'Injurias', 'Art. 160 N°1 letra d)', '160_1'),
  (28, 'Conducta inmoral', 'Art. 160 N°1 letra e)', '160_1'),
  (29, 'Conductas de acoso laboral', 'Art. 160 N°1 letra f)', '160_1'),
  (11, 'Negociaciones prohibidas por escrito', 'Art. 160 N°2', '160_2'),
  (12, 'No concurrencia a las labores', 'Art. 160 N°3', '160_3'),
  (13, 'Abandono del trabajo', 'Art. 160 N°4', '160_4'),
  (14, 'Actos, omisiones o imprudencias temerarias', 'Art. 160 N°5', '160_5'),
  (15, 'Perjuicio material causado intencionalmente', 'Art. 160 N°6', '160_6'),
  (16, 'Incumplimiento grave de las obligaciones', 'Art. 160 N°7', '160_7'),
  (18, 'Necesidades de la empresa', 'Art. 161 inciso primero', '161_1'),
  (19, 'Desahucio escrito del empleador', 'Art. 161 inciso segundo', '161_2'),
  (20, 'Procedimiento concursal de liquidación', 'Art. 163 bis', '163bis')
) AS dt(code, label, article, settlement_code)
ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label, article = EXCLUDED.article,
  description = EXCLUDED.description, active = true, settlement_cause_code = EXCLUDED.settlement_cause_code;

CREATE FUNCTION public.sync_employee_dt_termination_from_settlement()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NEW.dt_termination_cause_code IS NULL THEN RETURN NEW; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.lre_causales_termino
      WHERE code = NEW.dt_termination_cause_code AND active AND settlement_cause_code = NEW.cause_code) THEN
    RAISE EXCEPTION 'La causal DT no corresponde a la causal del finiquito';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'approved' AND OLD.status IN ('draft', 'under_review') THEN
      UPDATE public.employees
      SET termination_date = NEW.termination_date,
          termination_cause_code = NEW.dt_termination_cause_code,
          status = CASE WHEN NEW.cause_code = '159_2' THEN 'renuncia' ELSE 'despido' END
      WHERE id = NEW.employee_id AND company_id = NEW.company_id
        AND hire_date <= NEW.termination_date
        AND (termination_date IS NULL OR termination_date = NEW.termination_date);
      IF NOT FOUND THEN RAISE EXCEPTION 'No se pudo sincronizar el término con la ficha del trabajador'; END IF;
    END IF;
  ELSE
    -- Guardar solo la causal al crear el borrador; no desvincular al trabajador todavía.
    UPDATE public.employees SET termination_cause_code = NEW.dt_termination_cause_code
    WHERE id = NEW.employee_id AND company_id = NEW.company_id
      AND hire_date <= NEW.termination_date
      AND (termination_date IS NULL OR termination_date = NEW.termination_date);
    IF NOT FOUND THEN RAISE EXCEPTION 'No se pudo sincronizar la causal con la ficha del trabajador'; END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_employee_dt_termination_from_settlement
AFTER INSERT OR UPDATE OF dt_termination_cause_code, cause_code, status ON public.settlements
FOR EACH ROW EXECUTE FUNCTION public.sync_employee_dt_termination_from_settlement();

COMMIT;
