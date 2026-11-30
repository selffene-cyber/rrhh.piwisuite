import { describe, expect, it } from 'vitest'
import { getLRETerminationForPeriod } from './lreCalculations'

const employee = { hire_date: '2026-08-24', contract_end_date: '2026-10-24', termination_cause_code: 6, status: 'despido' }

describe('término laboral en el LRE', () => {
  it.each([8, 9, 11])('no declara un término de octubre en el mes %i', month => {
    expect(getLRETerminationForPeriod(employee, 2026, month)).toEqual({ date: null, cause: null })
  })

  it('declara 1103 y 1104 en octubre', () => {
    expect(getLRETerminationForPeriod(employee, 2026, 10)).toEqual({ date: '2026-10-24', cause: 6 })
  })

  it('no confunde el vencimiento de un contrato activo con una desvinculación', () => {
    expect(getLRETerminationForPeriod({ ...employee, status: 'active' }, 2026, 10)).toEqual({ date: null, cause: null })
  })

  it('mantiene la validación bloqueante si hay un término efectivo sin causal', () => {
    expect(getLRETerminationForPeriod({ ...employee, termination_cause_code: null }, 2026, 10)).toEqual({ date: '2026-10-24', cause: null })
  })
})
