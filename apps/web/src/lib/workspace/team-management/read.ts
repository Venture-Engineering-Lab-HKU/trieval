import type { AdminTeamRow, AdminTeamMember, MembershipCandidate, MembershipRole, TeamStatusFilter } from './contracts'

function textFields(row: Record<string, unknown>, keys: string[]) {
  return keys.every(key => row[key] == null || typeof row[key] === 'string')
}

async function readRows<T>(url: string, key: string, token: string): Promise<T[]> {
  if (!token) throw new Error('No authenticated session')
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new Error('Team management read failed')
  const payload = await response.json()
  if (!Array.isArray(payload?.[key])) throw new Error('Invalid team management response')
  return payload[key]
}

export async function readTeamDirectory(status: TeamStatusFilter, token: string): Promise<AdminTeamRow[]> {
  const rows = await readRows<AdminTeamRow>(`/api/cohorts?status=${status}`, 'cohorts', token)
  if (rows.some(row => !row || typeof row.cohort_id !== 'string' || typeof row.name !== 'string' ||
    !['active', 'archived'].includes(row.status) || !textFields(row as unknown as Record<string, unknown>, ['description', 'program_type', 'admin_user_id']) ||
    (row.member_count != null && (typeof row.member_count !== 'number' || !Number.isFinite(row.member_count))) ||
    (row.admin_profile != null && (typeof row.admin_profile !== 'object' || Array.isArray(row.admin_profile) ||
      typeof row.admin_profile.user_id !== 'string' || !textFields(row.admin_profile, ['full_name'])))))
    throw new Error('Invalid team directory rows')
  return rows
}

export async function readTeamMembers(cohortId: string, token: string): Promise<AdminTeamMember[]> {
  const rows = await readRows<AdminTeamMember>(`/api/cohorts/${cohortId}/members`, 'members', token)
  if (rows.some(row => !row || typeof row.cohort_member_id !== 'string' || row.cohort_id !== cohortId || typeof row.user_id !== 'string' ||
    typeof row.role !== 'string' || !textFields(row, ['account_role']) ||
    (row.role_mismatch != null && typeof row.role_mismatch !== 'boolean') ||
    (row.profile != null && (typeof row.profile !== 'object' || Array.isArray(row.profile) ||
      !textFields(row.profile, ['full_name', 'organization', 'expertise', 'role'])))))
    throw new Error('Invalid team membership rows')
  return rows
}

export async function readMembershipCandidates(role: MembershipRole, token: string): Promise<MembershipCandidate[]> {
  const rows = await readRows<MembershipCandidate>(`/api/admin/users?role=${role}`, 'users', token)
  if (rows.some(row => !row || typeof row.user_id !== 'string' || row.role !== role ||
    !textFields(row as unknown as Record<string, unknown>, ['full_name', 'organization', 'expertise'])))
    throw new Error('Invalid membership candidate rows')
  return rows
}
