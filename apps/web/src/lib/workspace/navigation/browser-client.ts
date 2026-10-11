import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { createNavigationClient } from './client'

export const navigationClient = createNavigationClient(authFetch, async () => {
  await supabase.auth.signOut()
})
