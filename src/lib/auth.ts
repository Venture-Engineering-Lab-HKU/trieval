export type AppRole = 'super_admin' | 'admin' | 'evaluator' | 'entrepreneur'

export interface Profile {
  user_id: string
  role: AppRole
  full_name?: string | null
  organization?: string | null
  expertise?: string | null
  is_active?: boolean
}

export const ROLE_HOME_ROUTE: Record<AppRole, string> = {
  super_admin: '/admin',       // existing admin pages — unchanged
  admin: '/team-admin',        // new program lead dashboard
  evaluator: '/evaluator',
  entrepreneur: '/entrepreneur',
}

/** Returns true if the role is any admin tier (super_admin or admin). */
export function isAdminTier(role: AppRole): boolean {
  return role === 'super_admin' || role === 'admin'
}

export const PUBLIC_AUTH_ROUTES = ['/auth/login', '/auth/signup'] as const

export function isPublicAuthRoute(pathname: string): boolean {
  return PUBLIC_AUTH_ROUTES.some((route) => pathname.startsWith(route))
}
