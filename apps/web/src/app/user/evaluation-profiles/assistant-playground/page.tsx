'use client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
import { ContentState } from '@/components/layout/content-state'
import { Button } from '@/components/ui/button'
import { useProfilePlayground } from '@/lib/profiles/client/use-profile-playground'
import { ProfilePlaygroundScreen } from '@/components/assistant/surfaces/profile-editor/profile-playground-screen'

export default function EvaluationProfileAssistantPlaygroundPage() {
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin'])
  const state = useProfilePlayground(!checking && authorized)
  if (checking) return <PageLoader label="Opening assistant playground" />
  if (!authorized) return null
  if (state.loading || state.error || !state.payload || !state.profileState) return <PageFrame width="wide"><PageHeader eyebrow="Assistant playground" title="Route profiles into Scout" />
    <ContentState kind={state.loading ? 'loading' : state.error ? 'unavailable' : 'empty'} title={state.error ? 'Profiles unavailable' : !state.loading ? 'No profiles available' : undefined}
      description={state.loading ? 'Loading the sandbox profile source.' : state.error || 'Create or load an evaluation profile before using this assistant playground.'}
      action={state.error ? <Button type="button" variant="outline" onClick={state.retry}>Retry profile read</Button> : undefined} />
  </PageFrame>
  return <ProfilePlaygroundScreen {...state} payload={state.payload} profileState={state.profileState} />
}
