/**
 * API Route para obtener causales de término
 * GET: Lista todas las causales disponibles
 */

import { NextRequest, NextResponse } from 'next/server'
import { createServerClientForAPI } from '@/lib/supabase/server-api'
import { getSettlementCauses } from '@/lib/services/settlementService'
import { getCausalesTermino } from '@/lib/services/lre/lreCatalogService'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const supabase = createServerClientForAPI(request)
    
    // Verificar autenticación
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const rules = await getSettlementCauses(supabase)
    if (request.nextUrl.searchParams.get('catalog') !== 'dt') {
      return NextResponse.json({ causes: rules })
    }
    const catalog = await getCausalesTermino()
    const causes = catalog.flatMap(dtCause => {
      const rule = rules.find(cause => cause.code === dtCause.settlement_cause_code)
      return rule ? [{ ...rule, dt_code: dtCause.code, label: dtCause.label, article: dtCause.article }] : []
    })
    if (causes.length !== catalog.length || causes.length === 0) {
      return NextResponse.json({ error: 'El catálogo DT de finiquitos no está configurado. Verifique la migración 148.' }, { status: 503 })
    }

    return NextResponse.json({ causes })
  } catch (error: any) {
    console.error('Error al obtener causales:', error)
    return NextResponse.json(
      { error: error.message || 'Error al obtener causales' },
      { status: 500 }
    )
  }
}

