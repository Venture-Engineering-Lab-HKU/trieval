import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { createComparisonClient } from './client'

export const comparisonClient = createComparisonClient(supabase, authFetch)
