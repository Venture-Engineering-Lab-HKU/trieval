import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { createAdminResultsClient } from './client'

export const adminResultsClient = createAdminResultsClient({db: supabase, request: authFetch})
