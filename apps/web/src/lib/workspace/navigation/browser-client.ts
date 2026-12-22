import { supabase } from '@/lib/supabase'
import { createNavigationClient } from './client'

export const navigationClient = createNavigationClient(async () => {
  await supabase.auth.signOut()
})
