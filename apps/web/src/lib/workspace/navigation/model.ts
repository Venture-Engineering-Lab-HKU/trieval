import { isPublicAuthRoute, type Profile } from '@/lib/auth'

export type NavigationGroupId = 'work' | 'configure' | 'operations' | 'assessment' | 'configuration' | 'research' | 'diagnostics'
export type NavigationItem = { href: string; label: string; group: NavigationGroupId; matches?: readonly string[] }
export type NavigationGroup = { id: NavigationGroupId; label: string; items: NavigationItem[] }
export type NavigationActor = { userId: string | null; profile: Profile | null }

export const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  { href: '/user', label: 'Workspace', group: 'work' },
  { href: '/user/submissions', label: 'Submissions', group: 'work', matches: ['/user/team-submissions', '/user/new-submission'] },
  { href: '/user/reviews', label: 'My reviews', group: 'work' },
  { href: '/user/human-review', label: 'Review requests', group: 'work' },
  { href: '/user/teams', label: 'Teams', group: 'work' },
  { href: '/user/evaluation-profiles', label: 'Templates', group: 'configure' },
  { href: '/user/settings', label: 'Settings', group: 'configure' },
  { href: '/admin/submissions', label: 'Submissions', group: 'operations', matches: ['/admin/decks', '/admin/new-submission', '/admin/upload', '/admin/upload-video'] },
  { href: '/admin/teams', label: 'Teams', group: 'operations' },
  { href: '/admin/human-assignments', label: 'Human review', group: 'operations' },
  { href: '/admin/users', label: 'Users', group: 'operations' },
  { href: '/admin/comparison-groups', label: 'Review groups', group: 'assessment' },
  { href: '/admin/analytics', label: 'Analytics', group: 'assessment' },
  { href: '/admin/shortlist', label: 'Shortlist', group: 'assessment' },
  { href: '/admin/judges', label: 'Judges', group: 'configuration' },
  { href: '/admin/settings/evaluation', label: 'Evaluation settings', group: 'configuration' },
  { href: '/admin/experiments', label: 'Experiments', group: 'research' },
  { href: '/admin/quality-lab', label: 'Quality lab', group: 'diagnostics' },
  { href: '/admin/gemini-pdf-lab', label: 'Gemini lab', group: 'diagnostics' },
]

const GROUP_LABELS: Record<NavigationGroupId, string> = {
  work: 'Work', configure: 'Configure', operations: 'Operations', assessment: 'Assessment',
  configuration: 'Configuration', research: 'Research', diagnostics: 'Diagnostics',
}
const PERSONAL_GROUPS: NavigationGroupId[] = ['work', 'configure']
const ADMIN_GROUPS: NavigationGroupId[] = ['operations', 'assessment', 'configuration', 'research', 'diagnostics']
const BOTTOM_HREFS = ['/user', '/user/submissions', '/user/reviews']

// Navigation visibility deliberately preserves the old platform-admin check.
// isAdminTier includes team_admin and would widen this UI boundary.
export function isPlatformNavigationActor(profile: Profile | null): boolean {
  return Boolean(profile && (profile.role === 'super_admin' || profile.role === 'admin' || profile.roles.includes('super_admin')))
}

function atOrBelow(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function isNavigationItemActive(pathname: string, item: NavigationItem): boolean {
  if (item.href === '/user') return pathname === item.href
  return [item.href, ...(item.matches || [])].some(href => atOrBelow(pathname, href))
}

export function isPublicShellRoute(pathname: string) {
  // /submit/<token> is the founders' public submit page (no account).
  return pathname === '/' || isPublicAuthRoute(pathname) || pathname.startsWith('/submit/')
}

// These contexts have their own editing/review actions. The global drawer and
// account controls remain reachable, but a second fixed footer is not rendered.
export function hasContextualActions(pathname: string) {
  return pathname === '/user/new-submission'
    || atOrBelow(pathname, '/user/evaluation-profiles')
    || pathname.startsWith('/user/reviews/')
}

export function navigationModel(pathname: string, actor: NavigationActor, showReviewRequests = false) {
  const publicRoute = isPublicShellRoute(pathname)
  const knownActor = Boolean(actor.userId && actor.profile)
  const platform = isPlatformNavigationActor(actor.profile)
  const context = publicRoute ? 'public' : !knownActor ? 'unknown' : platform ? 'admin' : 'personal'
  const groupIds = context === 'admin' ? ADMIN_GROUPS : context === 'personal' ? PERSONAL_GROUPS : []
  const groups: NavigationGroup[] = groupIds.map(id => ({
    id,
    label: GROUP_LABELS[id],
    items: NAVIGATION_ITEMS.filter(item => item.group === id && (item.href !== '/user/human-review' || showReviewRequests)),
  }))
  const items = groups.flatMap(group => group.items)
  const activeItem = items.find(item => isNavigationItemActive(pathname, item)) || null
  const bottomItems = context === 'personal' ? BOTTOM_HREFS.map(href => items.find(item => item.href === href)!) : []
  return {
    context,
    publicRoute,
    groups,
    items,
    activeItem,
    bottomItems,
    moreActive: Boolean(activeItem && !BOTTOM_HREFS.includes(activeItem.href)),
    hasBottomNavigation: context === 'personal' && atOrBelow(pathname, '/user') && !hasContextualActions(pathname),
    creationHref: context === 'admin' ? '/admin/new-submission' : context === 'personal' ? '/user/new-submission' : null,
  }
}

export type NavigationModel = ReturnType<typeof navigationModel>
