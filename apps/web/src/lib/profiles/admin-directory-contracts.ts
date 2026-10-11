import type { AppRole } from '@/lib/auth'

export interface AdminDirectoryUser {
  user_id: string
  full_name: string | null
  email: string | null
  role: AppRole
  organization: string | null
  created_at: string
}
