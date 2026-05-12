import { redirect } from 'next/navigation'

export default async function TeamAdminAnalyticsRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort_id?: string }>
}) {
  const { cohort_id: cohortId } = await searchParams
  redirect(cohortId ? `/team-admin/teams/${cohortId}` : '/team-admin')
}
