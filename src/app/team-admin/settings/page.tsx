import { redirect } from 'next/navigation'

export default function TeamAdminSettingsRedirect() {
  redirect('/user/teams')
}
