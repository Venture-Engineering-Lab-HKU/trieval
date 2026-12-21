import { isPublicAuthRoute, type Profile } from '@/lib/auth'
import { NAVIGATION_CONFIG } from './config'

export type NavigationGroupId = 'work' | 'configure' | 'admin' | 'assessment' | 'research' | 'diagnostics'
export type NavigationItem = { href: string; label: string; group: NavigationGroupId; matches?: readonly string[]; lab?: true }
export type NavigationGroup = { id: NavigationGroupId; label: string; items: NavigationItem[] }
export type NavigationActor = { userId: string | null; profile: Profile | null }

// One menu for everyone (owner-approved workflow, 21 December 2026): Home,
// Teams, Submissions, Reviews, Settings. Reviews appears only once the person
// has been asked to judge. A platform admin is the same account with one extra
// group: Users, All teams, System. Templates sit under Settings.
// Lab items stay out of the menu unless NAVIGATION_CONFIG.showLabs is on.
export const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  { href: '/user', label: 'Home', group: 'work' },
  { href: '/user/teams', label: 'Teams', group: 'work' },
  { href: '/user/submissions', label: 'Submissions', group: 'work', matches: ['/user/team-submissions', '/user/new-submission', '/admin/new-submission', '/admin/upload', '/admin/upload-video'] },
  { href: '/user/reviews', label: 'Reviews', group: 'work', matches: ['/user/human-review'] },
  { href: '/user/settings', label: 'Settings', group: 'configure', matches: ['/user/evaluation-profiles'] },
  { href: '/admin/users', label: 'Users', group: 'admin' },
  { href: '/admin/teams', label: 'All teams', group: 'admin' },
  { href: '/admin/settings/evaluation', label: 'System', group: 'admin', matches: ['/admin/settings', '/admin/judges', '/admin/submissions', '/admin/decks'] },
  { href: '/admin/human-assignments', label: 'Human review', group: 'assessment', lab: true },
  { href: '/admin/comparison-groups', label: 'Review groups', group: 'assessment', lab: true },
  { href: '/admin/analytics', label: 'Analytics', group: 'assessment', lab: true },
  { href: '/admin/shortlist', label: 'Shortlist', group: 'assessment', lab: true },
  { href: '/admin/experiments', label: 'Experiments', group: 'research', lab: true },
  { href: '/admin/quality-lab/fact-judges', label: 'Quality lab', group: 'diagnostics', lab: true },
  { href: '/admin/gemini-pdf-lab', label: 'Gemini lab', group: 'diagnostics', lab: true },
]

const GROUP_LABELS: Record<NavigationGroupId, string> = {
  work: 'Work', configure: 'Configure', admin: 'Admin', assessment: 'Assessment',
  research: 'Research', diagnostics: 'Diagnostics',
}
const PERSONAL_GROUPS: NavigationGroupId[] = ['work', 'configure']
const ADMIN_GROUPS: NavigationGroupId[] = ['work', 'admin', 'assessment', 'research', 'diagnostics', 'configure']
const BOTTOM_HREFS = ['/user', '/user/teams', '/user/submissions']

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

export function navigationModel(pathname: string, actor: NavigationActor, showReviews = false, showLabs: boolean = NAVIGATION_CONFIG.showLabs) {
  const publicRoute = isPublicShellRoute(pathname)
  const knownActor = Boolean(actor.userId && actor.profile)
  const platform = isPlatformNavigationActor(actor.profile)
  // The Admin group's pages are for system admins only.
  const systemAdmin = Boolean(actor.profile && (actor.profile.role === 'super_admin' || actor.profile.roles.includes('super_admin')))
  const context = publicRoute ? 'public' : !knownActor ? 'unknown' : platform ? 'admin' : 'personal'
  const groupIds = context === 'admin' ? ADMIN_GROUPS : context === 'personal' ? PERSONAL_GROUPS : []
  const groups: NavigationGroup[] = groupIds.map(id => ({
    id,
    label: GROUP_LABELS[id],
    items: NAVIGATION_ITEMS.filter(item => item.group === id
      && (id !== 'admin' || systemAdmin)
      && (item.href !== '/user/reviews' || showReviews || atOrBelow(pathname, '/user/reviews') || atOrBelow(pathname, '/user/human-review'))
      && (!item.lab || showLabs)),
  })).filter(group => group.items.length > 0)
  const items = groups.flatMap(group => group.items)
  const activeItem = items.find(item => isNavigationItemActive(pathname, item)) || null
  const bottomItems = knownActor && !publicRoute ? BOTTOM_HREFS.map(href => items.find(item => item.href === href)!) : []
  return {
    context,
    publicRoute,
    groups,
    items,
    activeItem,
    bottomItems,
    moreActive: Boolean(activeItem && !BOTTOM_HREFS.includes(activeItem.href)),
    hasBottomNavigation: knownActor && !publicRoute && atOrBelow(pathname, '/user') && !hasContextualActions(pathname),
    creationHref: knownActor && !publicRoute ? '/user/new-submission' : null,
  }
}

export type NavigationModel = ReturnType<typeof navigationModel>
