import { createClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getOvertimeNotificationCounts, getOvertimeNotifications } from './overtimeNotifications'

function fixture(status: string, options: { art22?: boolean; renewed?: boolean; endDate?: string; noPact?: boolean } = {}) {
  const employee = { id: 'worker', full_name: 'Trabajador de prueba', rut: 'test', status }
  const employeeIds = new Set([employee.id])
  const regime = options.art22 ? 'excluded_art22' : 'ordinary'
  const pacts = options.noPact ? [] : [{ id: 'old-pact', employee_id: employee.id, start_date: '2026-09-01', end_date: options.endDate ?? '2026-11-20', status: options.endDate ? 'active' : 'expired', employees: employee }]
  if (options.renewed) pacts.push({ id: 'renewal', employee_id: employee.id, start_date: '2026-11-21', end_date: '2027-02-01', status: 'active', employees: employee })

  return createClient('http://supabase.test', 'test-key', {
    auth: { persistSession: false },
    global: { fetch: async input => {
      const url = new URL(String(input))
      const filters = url.searchParams
      if (url.pathname === '/rest/v1/employees') {
        const states = filters.get('status')?.slice(4, -1).split(',')
        const ids = filters.get('id')?.slice(4, -1).split(',')
        return Response.json((!states || states.includes(status)) && (!ids || ids.some(id => employeeIds.has(id))) ? [employee] : [])
      }
      if (url.pathname === '/rest/v1/contracts') {
        return Response.json(filters.has('schedule_regime') && !options.art22 ? [] : [{ employee_id: employee.id, schedule_regime: regime, employees: employee }])
      }
      if (url.pathname === '/rest/v1/overtime_pacts') {
        return Response.json(filters.has('start_date') ? pacts.filter(pact => pact.status === 'active') : pacts)
      }
      throw new Error(`Solicitud inesperada: ${url.pathname}`)
    } },
  })
}

describe('alertas de pactos de horas extras', () => {
  beforeEach(() => vi.setSystemTime(new Date('2026-11-30T15:00:00Z')))
  afterEach(() => vi.useRealTimers())

  it.each(['despido', 'renuncia', 'inactive'])('omite pactos vencidos y por vencer para estado %s', async status => {
    const expired = await getOvertimeNotifications('company', fixture(status))
    const expiring = await getOvertimeNotifications('company', fixture(status, { endDate: '2026-12-03' }))
    expect(expired).toEqual([])
    expect(expiring).toEqual([])
    expect(getOvertimeNotificationCounts(expired)).toEqual({ total: 0, critical: 0, high: 0, medium: 0 })
  })

  it.each(['active', 'licencia_medica'])('conserva el aviso de vencimiento para estado %s', async status => {
    const alerts = await getOvertimeNotifications('company', fixture(status))
    expect(alerts).toContainEqual(expect.objectContaining({ id: 'old-pact', alertType: 'expired' }))
  })

  it('conserva el aviso sin pacto para un trabajador activo elegible', async () => {
    const alerts = await getOvertimeNotifications('company', fixture('active', { noPact: true }))
    expect(alerts.map(alert => alert.alertType)).toEqual(['no_pact'])
  })

  it('mantiene la exclusión del Art. 22', async () => {
    await expect(getOvertimeNotifications('company', fixture('active', { art22: true }))).resolves.toEqual([])
  })

  it('omite el pacto vencido cuando hay una renovación vigente', async () => {
    await expect(getOvertimeNotifications('company', fixture('active', { renewed: true }))).resolves.toEqual([])
  })
})
