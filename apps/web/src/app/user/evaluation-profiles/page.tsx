'use client'

import { useRequireRole } from '@/hooks/use-require-role'
import { ProfileEditorScreen } from '@/components/settings/profiles/profile-editor-screen'

export default function EvaluationProfilesPage() {
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin'])
  return <ProfileEditorScreen checking={checking} authorized={authorized} />
}
