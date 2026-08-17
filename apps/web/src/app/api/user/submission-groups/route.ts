import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'

function asTrimmedString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** Create the durable batch identity used by the web submission shelf. */
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  try {
    const body = await request.json().catch(() => ({}))
    const title = asTrimmedString(body?.title) || 'Submission batch'
    const cohortId = asTrimmedString(body?.cohort_id)
    const submissionMethod = asTrimmedString(body?.submission_method) || 'web_shelf'

    if (!['web_shelf', 'imported'].includes(submissionMethod)) {
      return NextResponse.json({ error: 'Unsupported submission method' }, { status: 400 })
    }

    const { data, error } = await auth.supabase
      .from('submission_groups')
      .insert({
        owner_user_id: auth.user.id,
        cohort_id: cohortId,
        title: title.slice(0, 200),
        submission_method: submissionMethod,
        metadata: { source: 'web_submission_shelf' },
      })
      .select('submission_group_id, title, cohort_id, submission_method, created_at')
      .single()

    if (error || !data) {
      return NextResponse.json({ error: error?.message || 'Could not create submission group' }, { status: 500 })
    }

    return NextResponse.json({ group: data }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Could not create submission group' }, { status: 500 })
  }
}
