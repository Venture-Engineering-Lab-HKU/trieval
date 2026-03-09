export type AppRole = 'admin' | 'evaluator' | 'entrepreneur'

export interface Profile {
  user_id: string
  role: AppRole
  full_name?: string | null
  organization?: string | null
  expertise?: string | null
  is_active?: boolean
}

export const ROLE_HOME_ROUTE: Record<AppRole, string> = {
  admin: '/admin',
  evaluator: '/evaluator',
  entrepreneur: '/entrepreneur',
}

export const PUBLIC_AUTH_ROUTES = ['/auth/login', '/auth/signup'] as const

export function isPublicAuthRoute(pathname: string): boolean {
  return PUBLIC_AUTH_ROUTES.some((route) => pathname.startsWith(route))
}
