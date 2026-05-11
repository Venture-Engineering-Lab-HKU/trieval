import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response

  try {
    const { data, error } = await auth.supabase
      .from('judges')
      .select('judge_id, name, title, firm, expertise, personality, investment_strategy, years_in_vc, current_workload')
      .order('current_workload', { ascending: true })
      .order('judge_id', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const { data: customJudges, error: customError } = await auth.supabase
      .from('custom_judges')
      .select('custom_judge_id, name, title, firm, expertise, personality, investment_strategy, years_in_vc, is_default_pool')
      .eq('owner_user_id', auth.user.id)
      .neq('status', 'archived')
      .order('is_default_pool', { ascending: false })
      .order('updated_at', { ascending: false })

    if (customError) {
      return NextResponse.json({ error: customError.message }, { status: 500 })
    }

    return NextResponse.json({
      data: [
        ...(customJudges || []).map((judge) => ({
          reviewer_id: `custom:${judge.custom_judge_id}`,
          name: judge.name,
          title: judge.title,
          firm: judge.firm,
          expertise: judge.expertise,
          personality: judge.personality,
          investment_strategy: judge.investment_strategy,
          years_in_vc: judge.years_in_vc,
          source: 'custom',
          is_default_pool: judge.is_default_pool,
        })),
        ...(data || []).map((judge) => ({
          reviewer_id: judge.judge_id,
          name: judge.name,
          title: judge.title,
          firm: judge.firm,
          expertise: judge.expertise,
          personality: judge.personality,
          investment_strategy: judge.investment_strategy,
          years_in_vc: judge.years_in_vc,
          source: 'system',
        })),
      ],
    })
  } catch {
    return NextResponse.json({ error: 'Failed to load reviewers' }, { status: 500 })
  }
}
