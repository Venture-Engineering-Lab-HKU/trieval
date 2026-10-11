export type WorkspaceInviteRole = 'entrepreneur' | 'evaluator' | 'team_admin'

/** Migration 39 uses one account persona; functions within a team are separate
 * memberships. Retain compatibility with pre-migration account personas. */
export function profileCanJoinWorkspaceAs(profile: { role: unknown; roles?: unknown; is_active?: unknown }, role: WorkspaceInviteRole) {
  if (profile.is_active === false) return false
  if (profile.role === 'user') return true
  const roles = Array.isArray(profile.roles) ? profile.roles : []
  return profile.role === role || roles.includes(role) || (role === 'team_admin' && (profile.role === 'admin' || roles.includes('admin')))
}

type DirectoryPage = { data: { users: Array<{ id: string; email?: string | null }> } | null; error: unknown }
/** Supabase Auth is paginated independently of database row limits. A failed or
 * excessive directory is unavailable, not evidence that an email is new. */
export async function readWorkspaceEmailDirectory(list: (page: number, perPage: number) => Promise<DirectoryPage>) {
  const emails = new Map<string, string>(), ids = new Set<string>()
  for (let page = 1; page <= 100; page++) {
    const result = await list(page, 100)
    const users = result.data?.users
    if (result.error || !Array.isArray(users) || users.length > 100) throw new Error('Account directory unavailable')
    for (const user of users) {
      if (!user || typeof user.id !== 'string' || ids.has(user.id)) throw new Error('Account directory changed; retry')
      ids.add(user.id)
      if (typeof user.email === 'string' && user.email.trim()) emails.set(user.email.trim().toLowerCase(), user.id)
    }
    if (users.length < 100) return emails
  }
  throw new Error('Account directory exceeds the supported range')
}
