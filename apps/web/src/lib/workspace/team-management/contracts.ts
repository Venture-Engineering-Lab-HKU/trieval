import type { Cohort, CohortMember } from '@/lib/types'

export interface AdminTeamRow extends Omit<Cohort, 'admin_profile' | 'program_type'> {
  admin_profile?: { full_name: string | null; user_id: string } | null
  program_type?: string | null
  member_count?: number
}

export interface MembershipCandidate {
  user_id: string
  full_name: string | null
  organization?: string | null
  expertise?: string | null
  role: string
}

// The API can retain legacy membership roles and a missing joined profile.
// Only the two original add/manage categories are exposed by this controller.
export type AdminTeamMember = Omit<CohortMember, 'profile' | 'role' | 'account_role'> & {
  role: string
  account_role?: string | null
  profile?: {
    full_name?: string | null
    organization?: string | null
    expertise?: string | null
    role?: string | null
  } | null
}

export type MembershipRole = 'entrepreneur' | 'evaluator'
export type TeamStatusFilter = 'active' | 'archived' | 'all'
export type TeamReadState = 'loading' | 'ready' | 'unavailable'
export type TeamDirectoryStats = { total: number; active: number; totalMembers: number; types: number }
