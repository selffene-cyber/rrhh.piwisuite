import { NextRequest } from 'next/server'
import { describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/lre/export-lre/route'

vi.mock('@supabase/supabase-js', async importOriginal => {
  const { createClient } = await importOriginal<typeof import('@supabase/supabase-js')>()
  return { createClient: () => createClient('http://supabase.test', 'test-key', {
    auth: { persistSession: false },
    global: { fetch: async input => {
      const path = new URL(String(input)).pathname.replace('/rest/v1/', '')
      const employee = {
        id: 'employee', rut: '12345678-5', full_name: 'Trabajador de prueba', status: 'despido',
        hire_date: '2026-08-24', contract_end_date: '2026-10-24', termination_date: '2026-10-24',
        termination_cause_code: 6, region_id: 'region', commune_id: 'commune', dt_tipo_jornada_code: 101,
        dt_discapacidad: 0, dt_pensionado_vejez: 0, dt_afp_code: 1, dt_ips_code: 0,
        dt_isapre_fonasa_code: 1, dt_tipo_impuesto_renta: 1, dt_tecnico_extranjero: 0, dt_afc_code: 1,
        dt_ccaf_code: 0,
      }
      switch (path) {
        case 'payroll_books': return Response.json({ id: 'book' })
        case 'payroll_book_entries': return Response.json([{ employee_id: employee.id, payroll_slip_id: 'slip', employee_hire_date: employee.hire_date }])
        case 'employees': return Response.json([employee])
        case 'companies': return Response.json({ sat_accident_rate: 0.9, mutual_ley16744_code: 1 })
        case 'geo_regions': return Response.json([{ id: 'region', dt_code: 13 }])
        case 'geo_communes': return Response.json([{ id: 'commune', dt_code: 13101 }])
        case 'lre_export_logs': return new Response(null, { status: 201 })
        case 'payroll_items': case 'lre_field_mapping': case 'employee_sindicatos': return Response.json([])
        default:
          if (path.startsWith('lre_')) return Response.json([0, 1, 6, 101].map(code => ({ code })))
          throw new Error(`Solicitud inesperada: ${path}`)
      }
    } },
  }) }
})

describe('CSV LRE-DT de un trabajador desvinculado en octubre', () => {
  it.each([[8, '', ''], [9, '', ''], [10, '24/10/2026', '6']])(
    'conserva al trabajador en el mes %i y solo declara el término en octubre',
    async (month, date, cause) => {
      const response = await POST(new NextRequest('http://localhost/api/lre/export-lre', {
        method: 'POST', body: JSON.stringify({ companyId: 'company', bookId: 'book', year: 2026, month }),
      }))
      const data = await response.json()
      expect(response.status, JSON.stringify(data.errors ?? data)).toBe(200)
      expect(data.total_employees).toBe(1)
      const row = data.file_content.split('\n')[1].split(';')
      expect(row.slice(0, 4)).toEqual(['12345678-5', '24/08/2026', date, cause])
    }
  )
})
