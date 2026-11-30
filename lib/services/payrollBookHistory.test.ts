import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { closePayrollBook, generatePayrollBook } from './payrollBookGenerator'
import type { Database } from '@/types/database'

vi.mock('./indicatorsCache', () => ({ getCachedIndicators: async () => null }))
vi.mock('./previsional/payrollBookAdapter', () => ({
  getEmployerContributionsForBookEntry: async () => ({ blocked: false, employerContributions: [] }),
}))

function fixture() {
  const employee = { id: 'worker', full_name: 'Trabajador de prueba', status: 'despido', hire_date: '2026-08-24' }
  const slip = { id: 'slip', status: 'sent', employee_id: employee.id, employees: employee, payroll_items: [] }
  const book = { id: 'book', company_id: 'company', year: 2026, month: 9, status: 'draft' }
  return createClient<Database>('http://supabase.test', 'test-key', {
    auth: { persistSession: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input))
      switch (url.pathname) {
        case '/rest/v1/payroll_periods': return Response.json([{ id: 'period' }])
        case '/rest/v1/payroll_slips': {
          const filter = url.searchParams.get('status')
          return Response.json(!filter || filter === 'eq.sent' || filter === 'in.(issued,sent)' ? [slip] : [])
        }
        case '/rest/v1/payroll_books': return init?.method === 'GET'
          ? Response.json([book])
          : Response.json({ ...book, ...JSON.parse(String(init?.body)) })
        case '/rest/v1/payroll_book_entries': return init?.method === 'POST'
          ? Response.json(JSON.parse(String(init.body)))
          : new Response(null, { status: 204 })
        default: throw new Error(`Solicitud inesperada: ${url.pathname}`)
      }
    } },
  })
}

describe('Libro histórico de remuneraciones', () => {
  it('conserva la liquidación enviada de un trabajador desvinculado', async () => {
    const result = await generatePayrollBook('company', 2026, 9, 'user', fixture())
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0].employee_id).toBe('worker')
  })

  it('permite cerrar un libro cuya liquidación ya fue enviada', async () => {
    await expect(closePayrollBook('book', 'user', fixture())).resolves.toMatchObject({ status: 'closed' })
  })
})
