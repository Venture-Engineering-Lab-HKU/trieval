import { after, NextRequest, NextResponse } from 'next/server'
import { prepareTemplateQuestions } from '@/lib/evaluation-agent/question-panel/template-job'
import { createServiceRoleClient, requireRole } from '@/lib/server-auth'
import { listEvaluationProfiles } from '@/lib/profiles/evaluation-profiles'
import { listUserEvaluationConfiguration } from '@/lib/profiles/user-evaluation-config'
import { assertOwnedProfileReferences, profileWriteError } from '@/lib/profiles/profile-write-preflight'
import { ManualProfileWriteError, manualProfileCommand, writeManualProfile } from '@/lib/profiles/manual-profile-write'

// Saving a template also writes its Jev questions (DeepSeek) after the reply.
export const maxDuration = 300

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin'])
  if ('response' in auth) return auth.response

  try {
    const [profiles, config] = await Promise.all([
      listEvaluationProfiles({ db: auth.supabase, ownerUserId: auth.user.id }),
      listUserEvaluationConfiguration({ db: auth.supabase, ownerUserId: auth.user.id }),
    ])

    return NextResponse.json({
      profiles,
      rubrics: config.rubrics,
      prompts: config.prompts,
      systemJudges: config.systemJudges,
      customJudges: config.customJudges,
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load profiles' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin'])
  if ('response' in auth) return auth.response

  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'Profile request must be an object' }, { status: 400 })
    if (body.action !== 'archive' && body.action !== 'delete') {
      const validationError = profileWriteError(body)
      if (validationError) return NextResponse.json({ error: validationError }, { status: 400 })
    }
    const command = manualProfileCommand(body)
    if (command.action === 'save' && !await assertOwnedProfileReferences(auth.supabase, auth.user.id, {
      profileId: command.profile_id, rubricId: command.rubric_version_id, promptId: command.prompt_version_id,
    })) return NextResponse.json({ error: 'Profile configuration not found or not owned by this account' }, { status: 404 })

    const saved = await writeManualProfile(auth.supabase, auth.user.id, command)
    const profileId = 'profile' in saved && typeof saved.profile?.profile_id === 'string' ? saved.profile.profile_id : null
    if (command.action === 'save' && profileId) {
      const ownerUserId = auth.user.id
      // Its first deck then starts with the questions ready. A failure here is
      // only logged: the job writes any missing questions itself.
      after(async () => {
        const db = createServiceRoleClient()
        if (!db) return
        try {
          await prepareTemplateQuestions({ db, ownerUserId, profileId })
        } catch (error) {
          console.warn('[templates] Could not write the template questions ahead:', error instanceof Error ? error.message : error)
        }
      })
    }
    return NextResponse.json(saved)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof ManualProfileWriteError ? error.message : 'Failed to save profile configuration' },
      { status: error instanceof ManualProfileWriteError ? error.status : 500 }
    )
  }
}
