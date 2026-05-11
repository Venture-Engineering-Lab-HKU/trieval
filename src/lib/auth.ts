export type AppRole = 'super_admin' | 'team_admin' | 'admin' | 'evaluator' | 'entrepreneur'

export interface Profile {
  user_id: string
  /** Legacy single-role field. Prefer roles/active_role for new code. */
  role: AppRole
  roles: AppRole[]
  active_role: AppRole
  full_name?: string | null
  organization?: string | null
  expertise?: string | null
  is_active?: boolean
}

export const ROLE_HOME_ROUTE: Record<AppRole, string> = {
  super_admin: '/admin/upload', // platform admin workspace starts at upload
  team_admin: '/team-admin',
  admin: '/team-admin',        // new program lead dashboard
  evaluator: '/evaluator',
  entrepreneur: '/entrepreneur',
}

/** Returns true if the role is any admin tier (super_admin or admin). */
export function isAdminTier(role: AppRole): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'team_admin'
}

export function normalizeAppRole(value: unknown): AppRole {
  if (
    value === 'super_admin' ||
    value === 'team_admin' ||
    value === 'admin' ||
    value === 'evaluator' ||
    value === 'entrepreneur'
  ) {
    return value
  }
  return 'entrepreneur'
}

export function normalizeRoles(value: unknown, fallback: unknown): AppRole[] {
  const raw = Array.isArray(value) ? [...value, fallback] : [fallback]
  const roles = raw
    .map(normalizeAppRole)
    .filter((role, index, list) => list.indexOf(role) === index)

  if (roles.includes('admin') && !roles.includes('team_admin')) {
    roles.push('team_admin')
  }

  return roles.length > 0 ? roles : ['entrepreneur']
}

export function profileHasRole(profile: Pick<Profile, 'role' | 'roles'> | null | undefined, role: AppRole): boolean {
  if (!profile) return false
  return (
    profile.role === role ||
    profile.roles.includes(role) ||
    (role === 'team_admin' && profile.roles.includes('admin')) ||
    (role === 'admin' && profile.roles.includes('team_admin'))
  )
}

export const PUBLIC_AUTH_ROUTES = ['/auth/login', '/auth/signup'] as const

export function isPublicAuthRoute(pathname: string): boolean {
  return PUBLIC_AUTH_ROUTES.some((route) => pathname.startsWith(route))
}
