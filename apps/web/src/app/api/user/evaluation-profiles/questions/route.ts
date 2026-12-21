import { NextRequest, NextResponse } from 'next/server'
import { DEFAULT_QUESTION_BANK } from '@/lib/evaluation-agent/question-panel/bank'
import { questionBankForSpec, templatePurpose, templateSpecFor } from '@/lib/evaluation-agent/question-panel/template-job'
import { loadTemplateJudges } from '@/lib/evaluation-agent/judge-selection'
import { SYSTEM_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import { readTemplateForQuestions } from '@/lib/profiles/evaluation-profiles'
import { templateQuestionsFromBank, type TemplateQuestionsRead } from '@/lib/profiles/template-questions'
import { createServiceRoleClient, requireRole } from '@/lib/server-auth'

// GET ?profile_id=: the questions a saved template scores with, for its owner
// to read. Nothing is written here: a template whose questions are not in the
// cache yet answers "not-written" (saving the template writes them).
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin'])
  if ('response' in auth) return auth.response

  const profileId = new URL(request.url).searchParams.get('profile_id')?.trim()
  if (!profileId) return NextResponse.json({ error: 'profile_id is required' }, { status: 400 })

  try {
    if (profileId === SYSTEM_PROFILE_ID) {
      return NextResponse.json({ state: 'ready', questions: templateQuestionsFromBank(DEFAULT_QUESTION_BANK) } satisfies TemplateQuestionsRead)
    }
    const db = createServiceRoleClient()
    if (!db) return NextResponse.json({ error: 'Template questions are not available on this server' }, { status: 503 })
    const template = await readTemplateForQuestions({ db, ownerUserId: auth.user.id, profileId })
    if (!template) return NextResponse.json({ error: 'Template not found' }, { status: 404 })
    if (!template.judgeIds.length) return NextResponse.json({ state: 'not-written' } satisfies TemplateQuestionsRead)
    const judges = await loadTemplateJudges(db, auth.user.id, template.judgeIds)
    if (!judges.length) return NextResponse.json({ state: 'not-written' } satisfies TemplateQuestionsRead)
    const spec = templateSpecFor({ metrics: template.metrics, judges, purpose: templatePurpose(template.profile, template.rubricDescription) })
    let askedToWrite = false
    try {
      const bank = await questionBankForSpec({ db, spec, writer: async () => { askedToWrite = true; throw new Error('Questions are read only here') } })
      return NextResponse.json({ state: 'ready', questions: templateQuestionsFromBank(bank) } satisfies TemplateQuestionsRead)
    } catch (error) {
      if (askedToWrite) return NextResponse.json({ state: 'not-written' } satisfies TemplateQuestionsRead)
      throw error
    }
  } catch (error) {
    console.error('[templates] questions read failed', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Could not load the template questions' }, { status: 500 })
  }
}
