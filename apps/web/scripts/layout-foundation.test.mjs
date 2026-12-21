import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Offline DOM/source, CSS compilation and deterministic lifecycle contracts.
// No browser scheduling, focus/inert behavior, RLS or live services are claimed.
const webRoot = fileURLToPath(new URL('../', import.meta.url))
const sourceRoot = path.join(webRoot, 'src')
const source = file => readFileSync(path.join(sourceRoot, file), 'utf8')
const model = loadWebSource('lib/workspace/navigation/model.ts')
const { createNavigationClient } = loadWebSource('lib/workspace/navigation/client.ts')
const { mountDialog } = loadWebSource('components/ui/dialog-lifecycle.ts')
const noop = () => {}
const forbidden = () => { throw new Error('Unexpected I/O') }
const profile = (role = 'user', roles = [role]) => ({ user_id: 'user-1', role, roles, active_role: role })
const actor = (role = 'user', roles) => ({ userId: 'user-1', profile: profile(role, roles) })
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props))
const files = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(path.join(directory, entry.name)) : [path.join(directory, entry.name)])
const pages = files(path.join(sourceRoot, 'app')).filter(file => file.endsWith('/page.tsx'))
const LAB_ROUTES = ['/admin/human-assignments', '/admin/comparison-groups', '/admin/analytics', '/admin/shortlist', '/admin/experiments', '/admin/quality-lab/fact-judges', '/admin/gemini-pdf-lab']
const routePath = file => '/' + path.relative(path.join(sourceRoot, 'app'), path.dirname(file)).replaceAll(path.sep, '/').replace(/^\.$/, '')

for (const role of ['super_admin', 'admin', 'team_admin', 'user', 'evaluator', 'entrepreneur']) {
  test(`one menu for everyone; a system admin gets the Admin group as well: ${role}`, () => {
    const value = model.navigationModel('/user', actor(role))
    assert.equal(value.context, ['super_admin', 'admin'].includes(role) ? 'admin' : 'personal')
    assert.deepEqual(value.items.map(item => item.label), role === 'super_admin' ? ['Home', 'Teams', 'Submissions', 'Users', 'All teams', 'System', 'Settings'] : ['Home', 'Teams', 'Submissions', 'Settings'])
    assert.deepEqual(value.groups.map(group => group.label), role === 'super_admin' ? ['Work', 'Admin', 'Configure'] : ['Work', 'Configure'])
    assert.equal(value.creationHref, '/user/new-submission')
    assert.ok(!value.items.some(item => item.href === '/user/reviews'))
  })
}

test('multi-role visibility retains the old roles-super-admin check, not isAdminTier or active-role expansion', () => {
  assert.equal(model.navigationModel('/user', actor('user', ['user', 'super_admin'])).context, 'admin')
  assert.equal(model.navigationModel('/user', actor('user', ['user', 'admin'])).context, 'personal')
  assert.equal(model.navigationModel('/user', actor('team_admin')).context, 'personal')
})

test('public, anonymous and missing-profile states never acquire a rail or protected destinations', () => {
  for (const pathname of ['/', '/auth/login', '/auth/signup', '/auth/login/return', '/submit/token']) {
    const value = model.navigationModel(pathname, actor('super_admin'))
    assert.equal(value.context, 'public')
    assert.deepEqual(value.items, [])
    assert.equal(value.hasBottomNavigation, false)
  }
  for (const missing of [{ userId: null, profile: profile() }, { userId: 'user-1', profile: null }]) {
    assert.equal(model.navigationModel('/user', missing).context, 'unknown')
    assert.deepEqual(model.navigationModel('/user', missing).items, [])
  }
})

test('Reviews shows only once the person has been asked to judge, and never grants an admin destination', () => {
  const personal = model.navigationModel('/user', actor('team_admin'), true)
  assert.deepEqual(personal.items.map(item => item.label), ['Home', 'Teams', 'Submissions', 'Reviews', 'Settings'])
  assert.ok(!personal.items.some(item => item.href.startsWith('/admin/')))
  // A reviews page that is open keeps its menu item, so the page is never orphaned.
  for (const pathname of ['/user/reviews', '/user/reviews/assignment', '/user/human-review']) assert.equal(model.navigationModel(pathname, actor('user')).activeItem.href, '/user/reviews', pathname)
  assert.ok(model.navigationModel('/user', actor('super_admin'), true).items.some(item => item.href === '/user/reviews'))
  assert.ok(!model.NAVIGATION_ITEMS.some(item => item.href.endsWith('assistant-playground')))
})

test('every existing page has an explicit shell context and contextual active destination, except the admin redirect', () => {
  assert.equal(pages.length, 48)
  for (const file of pages) {
    const pathname = routePath(file)
    const value = model.navigationModel(pathname, actor(pathname.startsWith('/admin') ? 'super_admin' : 'user'), true)
    if (pathname === '/' || pathname.startsWith('/auth/') || pathname.startsWith('/submit/')) assert.equal(value.context, 'public', pathname)
    else {
      assert.equal(value.context, pathname.startsWith('/admin') ? 'admin' : 'personal', pathname)
      if (pathname !== '/admin' && !LAB_ROUTES.some(lab => pathname.startsWith(lab))) assert.ok(value.activeItem, `Missing route mapping: ${pathname}`)
      if (LAB_ROUTES.some(lab => pathname.startsWith(lab))) assert.ok(model.navigationModel(pathname, actor('super_admin'), true, true).activeItem, `Missing lab mapping: ${pathname}`)
    }
  }
})

test('the durable coverage matrix accounts for every page and matches actor/contextual navigation policy', () => {
  const document = readFileSync(path.join(webRoot, 'docs/architecture/layout-route-coverage.md'), 'utf8')
  const rows = document.split('\n').filter(line => /^\| `\/[^`]*` \|/.test(line)).map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))
  const documentedRoutes = rows.map(row => row[0].slice(1, -1))
  assert.equal(new Set(documentedRoutes).size, pages.length)
  assert.deepEqual(documentedRoutes.toSorted(), pages.map(routePath).toSorted())
  for (const [routeCell, context, active, footer, pattern] of rows) {
    const pathname = routeCell.slice(1, -1)
    const value = model.navigationModel(pathname, actor(pathname.startsWith('/admin') ? 'super_admin' : 'user'), true)
    assert.equal(context, value.context, pathname)
    assert.equal(active, value.activeItem?.label || '—', pathname)
    assert.equal(footer, value.hasBottomNavigation ? 'Yes' : 'No', pathname)
    assert.ok(pattern, `Missing interior migration status: ${pathname}`)
  }
})

test('every destination stays reachable with labs on; creation is a contextual action', () => {
  const admin = model.navigationModel('/admin/users', actor('super_admin'), false, true)
  assert.deepEqual(new Set([...admin.items.map(item => item.href), admin.creationHref]), new Set(['/user/new-submission', '/user', '/user/teams', '/user/submissions', '/user/settings', '/admin/users', '/admin/teams', '/admin/settings/evaluation', '/admin/comparison-groups', '/admin/human-assignments', '/admin/analytics', '/admin/experiments', '/admin/quality-lab/fact-judges', '/admin/gemini-pdf-lab', '/admin/shortlist']))
  assert.deepEqual(admin.groups.map(group => group.label), ['Work', 'Admin', 'Assessment', 'Research', 'Diagnostics', 'Configure'])
  assert.ok(!admin.items.some(item => item.href === admin.creationHref))
  // All submissions and Judges are linked from System and keep it lit.
  for (const pathname of ['/admin/submissions', '/admin/judges', '/admin/decks/deck/results', '/admin/settings/evaluation']) assert.equal(model.navigationModel(pathname, actor('super_admin')).activeItem.href, '/admin/settings/evaluation', pathname)
})

test('the menu is short; labs stay behind the repo config flag', () => {
  const { NAVIGATION_CONFIG } = loadWebSource('lib/workspace/navigation/config.ts')
  assert.equal(NAVIGATION_CONFIG.showLabs, false)
  const admin = model.navigationModel('/user', actor('super_admin'))
  assert.deepEqual(admin.items.map(item => item.label), ['Home', 'Teams', 'Submissions', 'Users', 'All teams', 'System', 'Settings'])
  assert.ok(!admin.items.some(item => item.lab))
  // The Admin group's pages need a system admin; a program lead keeps the plain menu.
  assert.deepEqual(model.navigationModel('/user', actor('admin')).items.map(item => item.label), ['Home', 'Teams', 'Submissions', 'Settings'])
  for (const pathname of ['/user/teams', '/user/teams/cohort/leaderboard', '/user/teams/new']) assert.equal(model.navigationModel(pathname, actor('super_admin')).activeItem.href, '/user/teams', pathname)
  for (const pathname of ['/admin/teams', '/admin/teams/cohort', '/admin/teams/new']) assert.equal(model.navigationModel(pathname, actor('super_admin')).activeItem.href, '/admin/teams', pathname)
  assert.equal(model.navigationModel('/user/evaluation-profiles', actor()).activeItem.href, '/user/settings')
  assert.equal(model.navigationModel('/admin/experiments', actor('super_admin')).activeItem, null)
  assert.equal(model.navigationModel('/admin/experiments', actor('super_admin'), false, true).activeItem.href, '/admin/experiments')
})

test('active mapping uses path boundaries and keeps collaboration-team context separate from submission context', () => {
  for (const [pathname, href] of [['/user/team-submissions/deck', '/user/submissions'], ['/user/teams/cohort/submissions/deck', '/user/teams'], ['/user/reviews/assignment', '/user/reviews'], ['/user/evaluation-profiles/assistant-playground', '/user/settings'], ['/admin/decks/deck/results', '/admin/settings/evaluation'], ['/admin/teams/new', '/admin/teams'], ['/admin/new-submission', '/user/submissions']]) {
    assert.equal(model.navigationModel(pathname, actor(pathname.startsWith('/admin') ? 'super_admin' : 'user')).activeItem.href, href)
  }
  assert.equal(model.navigationModel('/user/submissions-other', actor()).activeItem, null)
})

for (const pathname of ['/user/new-submission', '/user/reviews/assignment', '/user/evaluation-profiles', '/user/evaluation-profiles/assistant-playground']) {
  test(`contextual actions suppress a second footer at ${pathname}`, () => {
    const value = model.navigationModel(pathname, actor())
    assert.equal(value.hasBottomNavigation, false)
    assert.equal(value.items.length, pathname.startsWith('/user/reviews') ? 5 : 4)
  })
}

test('the footer uses the same destinations and active policy as the rail/drawer; admin pages have no footer', () => {
  const value = model.navigationModel('/user/team-submissions/deck', actor())
  assert.equal(value.hasBottomNavigation, true)
  assert.deepEqual(value.bottomItems.map(item => item.href), ['/user', '/user/teams', '/user/submissions'])
  assert.equal(value.activeItem.href, '/user/submissions')
  assert.equal(value.moreActive, false)
  assert.equal(model.navigationModel('/user/teams', actor()).moreActive, false)
  assert.equal(model.navigationModel('/user/settings', actor()).moreActive, true)
  assert.equal(model.navigationModel('/user', actor('super_admin')).hasBottomNavigation, true)
  assert.equal(model.navigationModel('/admin/users', actor('super_admin')).hasBottomNavigation, false)
})

for (const [assignments, requests, visible] of [[[], [], false], [[{}], [], true], [[], [{}], true]]) {
  test(`capability evidence: asked to judge, or a request waiting (${assignments.length}/${requests.length})`, async () => {
    const calls = []
    const client = createNavigationClient(async url => { calls.push(url); return new Response(JSON.stringify({ data: url.startsWith('/api/user/review-assignments') ? assignments : requests })) }, forbidden)
    assert.deepEqual(await client.readReviewCapability(), { visible, unavailable: false })
    assert.deepEqual(calls, ['/api/user/review-assignments?limit=1', '/api/human-assignment-requests?status=pending'])
  })
}

test('partial capability failure retains positive evidence but records unavailability; invalid JSON/schema is not an access denial', async () => {
  const client = createNavigationClient(async url => url.startsWith('/api/user/review-assignments') ? new Response('{"data":[{}]}') : new Response('Denied', { status: 403 }), forbidden)
  assert.deepEqual(await client.readReviewCapability(), { visible: true, unavailable: true })
  assert.deepEqual(await createNavigationClient(async () => new Response('Invalid JSON'), forbidden).readReviewCapability(), { visible: false, unavailable: true })
  for (const malformed of [null, {}, [], { cohorts: [{}], data: {} }, { error: 'Unexpected successful envelope' }]) {
    assert.deepEqual(await createNavigationClient(async () => new Response(JSON.stringify(malformed)), forbidden).readReviewCapability(), { visible: false, unavailable: true })
  }
  const partial = createNavigationClient(async url => new Response(JSON.stringify(url.startsWith('/api/user/review-assignments') ? { data: [{}] } : {})), forbidden)
  assert.deepEqual(await partial.readReviewCapability(), { visible: true, unavailable: true })
})

test('rejected capability requests remain rejected rather than successful empty responses', async () => {
  await assert.rejects(createNavigationClient(async () => { throw new Error('Offline') }, forbidden).readReviewCapability(), /Offline/)
})

function controllerFixture({ pathname = '/user', role = 'user', loading = false, signedIn = true, profilePresent = true, read = async () => ({ visible: false, unavailable: false }) } = {}) {
  const calls = [], replacements = [], prefetched = []
  const auth = { loading, user: signedIn ? { id: 'user-1', email: 'person@fixture.invalid' } : null, profile: profilePresent ? profile(role) : null, profileError: null, refreshProfile: noop }
  let route = pathname
  const client = { readReviewCapability: async () => { calls.push('capabilities'); return read() }, signOut: async () => { calls.push('signOut') } }
  const fixture = hookCommandFixture('components/layout/use-navigation.ts', 'useNavigation', client, {
    './auth-provider': { useAuth: () => auth },
    '@/lib/workspace/navigation/browser-client': { navigationClient: client },
    'next/navigation': { usePathname: () => route, useRouter: () => ({ replace: url => replacements.push(url), prefetch: url => prefetched.push(url) }) },
  })
  return { ...fixture, calls, replacements, prefetched, auth, route: value => { route = value } }
}

for (const options of [{ signedIn: false }, { loading: true }, { profilePresent: false }, { pathname: '/auth/login' }]) {
  test(`controller performs no capability I/O for ${JSON.stringify(options)}`, async () => {
    const fixture = controllerFixture(options)
    await fixture.settle()
    assert.deepEqual(fixture.calls, [])
    fixture.unmount()
  })
}

for (const role of ['super_admin', 'admin']) test(`an admin is a normal account: the controller reads the same capability for ${role}`, async () => {
  const fixture = controllerFixture({ role, read: async () => ({ visible: true, unavailable: false }) })
  const value = await fixture.settle()
  assert.deepEqual(fixture.calls, ['capabilities'])
  assert.ok(value.model.items.some(item => item.href === '/user/reviews'))
  fixture.unmount()
})

test('controller records capability failure with retry, and preserves SDK sign-out before home replacement', async () => {
  let fail = true
  const fixture = controllerFixture({ read: async () => { if (fail) throw new Error('Offline'); return { visible: true, unavailable: false } } })
  let value = await fixture.settle()
  assert.equal(value.capabilityUnavailable, true)
  assert.ok(!value.model.items.some(item => item.href === '/user/reviews'))
  fail = false
  value.retryCapabilities()
  value = await fixture.settle()
  assert.equal(value.capabilityUnavailable, false)
  assert.ok(value.model.items.some(item => item.href === '/user/reviews'))
  await value.handleSignOut()
  assert.deepEqual(fixture.calls, ['capabilities', 'capabilities', 'signOut'])
  assert.deepEqual(fixture.replacements, ['/'])
  value.prefetchRoute('/user/teams')
  assert.deepEqual(fixture.prefetched, ['/user/teams'])
  fixture.unmount()
})

test('a stale capability response from the previous actor cannot expose review-request navigation', async () => {
  let resolve
  const fixture = controllerFixture({ read: () => new Promise(done => { resolve = done }) })
  await fixture.settle()
  fixture.auth.user = null
  fixture.auth.profile = null
  await fixture.settle()
  resolve({ visible: true, unavailable: false })
  const value = await fixture.settle()
  assert.equal(value.model.context, 'unknown')
  assert.deepEqual(value.model.items, [])
  fixture.unmount()
})

test('changing actors immediately invalidates prior capability evidence, even before the next effect runs', async () => {
  const fixture = controllerFixture({ read: async () => ({ visible: true, unavailable: false }) })
  assert.ok((await fixture.settle()).model.items.some(item => item.href === '/user/reviews'))
  fixture.auth.user = { id: 'user-2' }
  fixture.auth.profile = { ...profile(), user_id: 'user-2' }
  assert.ok(!fixture.render().model.items.some(item => item.href === '/user/reviews'))
  fixture.unmount()
})

test('route transitions and desktop media changes close the drawer and remove the media listener', async (t) => {
  let listener, removed = 0
  const media = { matches: false, addEventListener(name, callback) { assert.equal(name, 'change'); listener = callback }, removeEventListener() { removed++ } }
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia: query => { assert.equal(query, '(min-width: 1280px)'); return media } } })
  t.after(() => { if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow); else delete globalThis.window })
  const fixture = controllerFixture()
  let value = await fixture.settle()
  value.setMenuOpen(true)
  value = await fixture.settle()
  assert.equal(value.menuOpen, true)
  media.matches = true
  listener()
  value = await fixture.settle()
  assert.equal(value.menuOpen, false)
  assert.equal(removed, 1)
  media.matches = false
  value.setMenuOpen(true)
  await fixture.settle()
  fixture.route('/user/teams')
  value = await fixture.settle()
  assert.equal(value.menuOpen, false)
  fixture.unmount()
  assert.equal(removed, 2)
})

function navigationVm(pathname = '/user', role = 'user', patch = {}) {
  return { model: model.navigationModel(pathname, actor(role), true), loading: false, signedIn: true, userLabel: 'person@fixture.invalid', userName: 'Fixture Person', profileError: null, capabilityUnavailable: false, refreshProfile: noop, retryCapabilities: noop, menuOpen: false, setMenuOpen: noop, closeMenu: noop, handleSignOut: noop, prefetchRoute: noop, ...patch }
}
const navigation = loadWebSource('components/layout/navigation.tsx')

test('admin header exposes a small-screen menu and log out; grouped rail has one current contextual destination', () => {
  const value = navigationVm('/admin/decks/deck/results', 'super_admin')
  const html = render(navigation.Navigation, { controller: value })
  assert.match(html, /aria-label="Open navigation menu"/)
  assert.match(html, /class="[^"]*size-11 xl:hidden"/)
  assert.match(html, /aria-label="Log out"/)
  assert.doesNotMatch(html, /Mobile workspace navigation/)
  const rail = render(navigation.NavigationRail, { controller: value })
  assert.equal((rail.match(/aria-current="page"/g) || []).length, 1)
  assert.ok(rail.includes('>Admin<')); assert.ok(rail.includes('Fixture Person')); assert.match(rail, /aria-label="Log out"/)
  for (const label of ['Assessment', 'Research', 'Diagnostics']) assert.ok(!rail.includes(label))
})

test('drawer uses a named native dialog, full navigation and account controls; bottom bar has four semantic destinations', () => {
  const value = navigationVm('/user/teams', 'user', { menuOpen: true })
  const html = render(navigation.Navigation, { controller: value })
  assert.match(html, /<dialog[^>]*aria-label="Navigation menu"/)
  assert.match(html, /Signed in as person@fixture.invalid/)
  assert.match(html, /href="\/user\/new-submission"/)
  assert.match(html, /href="\/user\/teams"/)
  const footer = html.slice(html.indexOf('<nav aria-label="Mobile workspace navigation"'))
  assert.equal((footer.match(/<a /g) || []).length, 3)
  assert.equal((footer.match(/<button /g) || []).length, 1)
  assert.doesNotMatch(footer, /href="\/user\/new-submission"/)
})

test('public navigation stays absent; unknown profile has log out without protected destinations; failed capability is explicitly unavailable', () => {
  assert.equal(render(navigation.Navigation, { controller: navigationVm('/') }), '')
  const unknown = navigationVm('/user', 'user', { model: model.navigationModel('/user', { userId: 'user-1', profile: null }) })
  const html = render(navigation.Navigation, { controller: unknown })
  assert.ok(html.includes('Log out'))
  assert.ok(!html.includes('href="/admin/'))
  const guest = render(navigation.Navigation, { controller: navigationVm('/user', 'user', { signedIn: false, model: model.navigationModel('/user', { userId: null, profile: null }) }) })
  const signupLink = guest.match(/<a[^>]*href="\/auth\/signup"[^>]*>/)?.[0]
  assert.ok(signupLink)
  assert.match(signupLink, /class="[^"]*hidden sm:inline-flex/)
  const rail = render(navigation.NavigationRail, { controller: navigationVm('/user', 'user', { capabilityUnavailable: true }) })
  assert.match(rail, /could not be fully loaded/)
  assert.match(rail, /Retry/)
})

test('root composition has exactly one focusable main and a skip-link target in every route context', () => {
  for (const pathname of ['/', '/auth/login', '/user', '/user/evaluation-profiles', '/admin/submissions']) {
    const controller = navigationVm(pathname, pathname.startsWith('/admin') ? 'super_admin' : 'user')
    const { AppShell } = loadWebSource('components/layout/app-shell.tsx', {
      '@/components/layout/auth-provider': { AuthProvider: ({ children }) => children },
      '@/components/layout/use-navigation': { useNavigation: () => controller },
      '@/components/layout/service-worker-cleanup': { ServiceWorkerCleanup: () => null },
      '@/components/ui/sonner': { Toaster: () => null },
    })
    const html = render(AppShell, { children: React.createElement('section', {}, 'Page') })
    assert.equal((html.match(/<main /g) || []).length, 1)
    assert.match(html, /href="#main-content"/)
    assert.match(html, /<main id="main-content" tabindex="-1"/)
    assert.ok(html.includes(`data-bottom-nav="${controller.model.hasBottomNavigation}"`))
  }
})

test('AST scan permits main only in the root shell, including newly added/untracked TSX files', () => {
  const owners = []
  for (const file of files(sourceRoot).filter(file => file.endsWith('.tsx'))) {
    const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    function visit(node) {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(ast) === 'main') owners.push(path.relative(sourceRoot, file))
      ts.forEachChild(node, visit)
    }
    visit(ast)
  }
  assert.deepEqual(owners, ['components/layout/app-shell.tsx'])
})

test('existing five feature shells delegate to the common frame with compatible named width adapters', () => {
  for (const [file, name] of [['settings/settings-shell', 'SettingsPageShell'], ['analytics/analytics-shell', 'AnalyticsPageShell'], ['admin/admin-operations', 'AdminOperationsShell'], ['teams/team-management', 'TeamManagementShell'], ['submissions/submissions-overview', 'SubmissionsPageShell']]) {
    const component = loadWebSource(`components/${file}.tsx`)[name]
    const html = render(component, { maxWidthClassName: 'max-w-[1440px]', children: 'Content' })
    assert.match(html, /trieval-page-frame/)
    assert.match(html, /trieval-width-editor/)
    assert.doesNotMatch(html, /<main/)
    assert.match(html, /Content/)
  }
  const { PageContainer } = loadWebSource('components/layout/page-frame.tsx')
  assert.match(render(PageContainer, { maxWidthClassName: 'max-w-none', children: 'Editor' }), /max-w-none/)
  assert.match(render(PageContainer, { maxWidthClassName: 'max-w-[960px]', children: 'Legacy' }), /max-w-\[960px\]/)
})

test('shared header adapters retain title, description, actions and children with one page heading', () => {
  for (const [file, name] of [['layout/user-page-header', 'UserPageHeader'], ['settings/settings-shell', 'SettingsHero'], ['analytics/analytics-shell', 'AnalyticsHero'], ['admin/admin-operations', 'AdminOperationsHero'], ['teams/team-management', 'TeamManagementHero'], ['submissions/submissions-overview', 'SubmissionsHero']]) {
    const component = loadWebSource(`components/${file}.tsx`)[name]
    const html = render(component, { eyebrow: 'Scope', title: 'Page title', description: 'Purpose', actions: React.createElement('a', { href: '/user' }, 'Action'), children: 'Statistics' })
    assert.equal((html.match(/<h1 /g) || []).length, 1)
    for (const text of ['Scope', 'Page title', 'Purpose', 'Action', 'Statistics']) assert.ok(html.includes(text))
    assert.match(html, /trieval-page-header/)
    assert.match(html, /max-w-full[^"<>]*lg:max-w-\[50%\]/)
  }
})

test('auth form owns the single visible page heading and loader announces its real label once', () => {
  const { AuthPageShell, AuthFormSurface } = loadWebSource('components/layout/auth-page-shell.tsx')
  const html = render(AuthPageShell, { title: 'Marketing', description: 'Context', children: React.createElement(AuthFormSurface, { title: 'Sign in', description: 'Instructions', footer: 'Footer' }, 'Form') })
  assert.equal((html.match(/<h1 /g) || []).length, 1)
  assert.match(html, /<h1[^>]*>Sign in<\/h1>/)
  const { PageLoader } = loadWebSource('components/layout/page-loader.tsx')
  const loading = render(PageLoader, { label: 'Loading submissions' })
  assert.equal((loading.match(/role="status"/g) || []).length, 1)
  assert.match(loading, /aria-live="polite"/)
  assert.match(loading, /Loading submissions/)
})

test('page states distinguish error, empty, no-matches, unavailable and forbidden without inventing fallback content', () => {
  const { PageState } = loadWebSource('components/layout/page-state.tsx')
  for (const kind of ['error', 'empty', 'no-matches', 'unavailable', 'forbidden']) {
    const html = render(PageState, { kind, title: kind, description: 'Actual state', action: React.createElement('a', { href: '/user' }, 'Recovery') })
    assert.match(html, new RegExp(`data-state="${kind}"`))
    assert.equal(html.includes('role="alert"'), kind === 'error')
    assert.ok(html.includes('Actual state'))
    assert.ok(html.includes('Recovery'))
  }
})

function dialogFixture(document) {
  const events = []
  const trigger = { isConnected: true, focus() { events.push('restore') } }
  document ||= { body: { style: { overflow: 'auto' } }, activeElement: trigger }
  const dialog = { ownerDocument: document, open: false, showModal() { events.push('showModal'); this.open = true }, close() { events.push('close'); this.open = false } }
  return { dialog, document, events, trigger }
}

test('native dialog lifecycle balances showModal, scroll lock, optional initial focus, close and restoration', () => {
  const fixture = dialogFixture()
  const cleanup = mountDialog(fixture.dialog, { focus: () => fixture.events.push('initial') })
  assert.equal(fixture.document.body.style.overflow, 'hidden')
  assert.deepEqual(fixture.events, ['showModal', 'initial'])
  cleanup()
  cleanup()
  assert.equal(fixture.document.body.style.overflow, 'auto')
  assert.deepEqual(fixture.events, ['showModal', 'initial', 'close', 'restore'])
})

test('nested dialogs retain scroll lock until the last owner releases, regardless of cleanup order', () => {
  for (const reverse of [false, true]) {
    const first = dialogFixture(), second = dialogFixture(first.document)
    const cleanups = [mountDialog(first.dialog), mountDialog(second.dialog)]
    if (reverse) cleanups.reverse()
    cleanups[0]()
    assert.equal(first.document.body.style.overflow, 'hidden')
    cleanups[1]()
    assert.equal(first.document.body.style.overflow, 'auto')
  }
})

test('showModal failure releases the acquired lock; disconnected triggers are not focused', () => {
  const fixture = dialogFixture()
  fixture.dialog.showModal = () => { throw new Error('Unsupported dialog') }
  assert.throws(() => mountDialog(fixture.dialog), /Unsupported dialog/)
  assert.equal(fixture.document.body.style.overflow, 'auto')
  const next = dialogFixture()
  const cleanup = mountDialog(next.dialog)
  next.trigger.isConnected = false
  cleanup()
  assert.deepEqual(next.events, ['showModal', 'close'])
})

test('dialog cancellation requests close only when dismissible; backdrop clicks cannot close on interior padding', async () => {
  let closed = 0, prevented = 0
  const fixture = hookCommandFixture('components/ui/dialog.tsx', 'Dialog', { label: 'Task', onClose: () => closed++, closeOnBackdrop: true })
  let element = fixture.render()
  const dom = dialogFixture()
  element.props.ref.current = dom.dialog
  element = await fixture.settle()
  element.props.onCancel({ preventDefault() { prevented++ } })
  const target = { getBoundingClientRect: () => ({ left: 10, right: 90, top: 10, bottom: 90 }) }
  element.props.onClick({ currentTarget: target, target, clientX: 50, clientY: 50 })
  assert.equal(closed, 1)
  element.props.onClick({ currentTarget: target, target, clientX: 0, clientY: 0 })
  assert.equal(closed, 2)
  element = fixture.render({ label: 'Task', onClose: () => closed++, closeOnBackdrop: true, dismissible: false })
  element.props.onCancel({ preventDefault() { prevented++ } })
  element.props.onClick({ currentTarget: target, target, clientX: 0, clientY: 0 })
  assert.equal(closed, 2)
  assert.equal(prevented, 2)
  fixture.unmount()
  assert.equal(dom.document.body.style.overflow, 'auto')
})

test('dialog SSR retains naming/description without a misleading non-modal open attribute', () => {
  const { Dialog } = loadWebSource('components/ui/dialog.tsx')
  const html = render(Dialog, { label: 'Task', onClose: noop, children: 'Content' })
  assert.match(html, /<dialog[^>]*aria-modal="true"[^>]*aria-label="Task"/)
  assert.doesNotMatch(html, /\bopen=/)
  const { ProfileModal } = loadWebSource('components/settings/profiles/profile-editor-parts.tsx')
  const pair = render(React.Fragment, { children: ['First', 'Second'].map(title => React.createElement(ProfileModal, { key: title, eyebrow: 'Context', title, description: 'Help', onClose: noop }, 'Content')) })
  const ids = [...pair.matchAll(/<h2 id="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, 2)
  for (const id of ids) assert.ok(pair.includes(`aria-labelledby="${id}"`))
})

test('existing shared modal adapters adopt centered native modality and preserve explicit progress-dismissal guards', () => {
  const { SubmissionDetailModal, SubmissionDetailDrawer } = loadWebSource('components/submissions/submission-detail.tsx')
  assert.match(render(SubmissionDetailModal, { title: 'Setup', onClose: noop, children: 'Form' }), /<dialog[^>]*aria-label="Setup"/)
  assert.doesNotMatch(render(SubmissionDetailModal, { title: 'Progress', dismissible: false, onClose: noop, children: 'Busy' }), /aria-label="Close"/)
  assert.match(render(SubmissionDetailDrawer, { title: 'Versions', onClose: noop, children: 'History' }), /data-variant="modal"[^>]*data-size="large"/)
  const { ModalShell } = loadWebSource('components/admin/comparison/workspace-ui.tsx')
  assert.match(render(ModalShell, { title: 'Group setup', onClose: noop, children: 'Form' }), /<dialog[^>]*aria-label="Group setup"/)
  assert.match(source('components/submissions/team-submission-panels.tsx'), /title="Evaluation progress" dismissible=\{canClose\}/)
  const personal = source('app/user/submissions/[id]/page.tsx')
  assert.match(personal, /import \{ EvaluationSetupPanel, EvaluationProgressPanel \} from '@\/components\/submissions\/team-submission-panels'/)
  assert.match(personal, /<EvaluationProgressPanel/)
  assert.doesNotMatch(personal, /function EvaluationProgressPanel/)
})

test('editing heights and review footer use shell tokens; wizard pane minimums cannot overflow the new desktop rail', () => {
  const editor = source('components/settings/profiles/profile-editor-screen.tsx')
  assert.match(editor, /<PageFrame width="standard"/)
  assert.match(editor, /<ScoutDrawer label="Profile assistant"/)
  assert.doesNotMatch(editor, /trieval-workspace-bleed|grid-cols-\[minmax\(0,1fr\)_(?:460|520)px\]/)
  assert.doesNotMatch(source('components/settings/profiles/profile-editor-screen.tsx'), /100dvh-9\.5rem|100dvh-72px/)
  assert.doesNotMatch(source('app/user/reviews/[id]/page.tsx'), /bottom-\[calc\(4\.75rem/)
  const wizard = source('components/submissions/submission-wizard.tsx')
  assert.match(wizard, /grid-cols-3/)
  assert.doesNotMatch(wizard, /minmax\(680px/)
})

test('reviewer assignment and comparison column breakpoints account for desktop rail width', () => {
  assert.match(source('app/admin/decks/[id]/assign/page.tsx'), /<AssignmentScreen/)
  const assignment = source('components/admin/assignment/assignment-screen.tsx')
  assert.match(assignment, /<AdminOperationsShell>/)
  assert.doesNotMatch(assignment, /minmax\(420px| min-h-\[680px\]|sticky/)
  assert.doesNotMatch(assignment, /min-w-\[280px\]/)
  assert.match(assignment, /className="@container min-w-0/)
  assert.match(assignment, /@3xl:grid-cols-2/)
  assert.match(assignment, /@6xl:grid-cols-3/)
  assert.doesNotMatch(assignment, /md:grid-cols-2/)
  const comparison = source('components/admin/comparison/comparison-groups-screen.tsx')
  assert.doesNotMatch(comparison, /(?<!2)xl:(grid|hidden)/)
  assert.equal((comparison.match(/2xl:grid-cols-\[minmax\(0,1fr\)_140px_220px_80px_80px_110px_120px\]/g) || []).length, 2)
  assert.equal((comparison.match(/2xl:hidden/g) || []).length, 5)
  // Declared grid budget, not a claim about browser/intrinsic text measurement.
  const columnsAndGaps = 140 + 220 + 80 + 80 + 110 + 120 + 6 * 16
  const insets = 2 * 32 + 2 * 24 + 2 * 20
  assert.ok(1536 - 260 - insets - columnsAndGaps >= 200)
  assert.ok(1280 - 260 - insets - columnsAndGaps < 100)
})

const css = source('app/globals.css')
test('stylesheet compiles with the installed Tailwind/animation CSS and generates semantic token utilities', async () => {
  const compiler = await compile(css, {
    base: path.join(sourceRoot, 'app'),
    loadStylesheet: async (id, base) => {
      let file
      if (id.startsWith('.')) file = path.resolve(base, id)
      else if (id === 'tailwindcss') file = path.join(webRoot, 'node_modules/tailwindcss/index.css')
      else if (id === 'tw-animate-css') {
        const directory = path.join(webRoot, 'node_modules/tw-animate-css')
        const metadata = JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8'))
        file = path.resolve(directory, metadata.exports['.'].style)
      } else throw new Error(`Unexpected stylesheet dependency: ${id}`)
      return { path: file, base: path.dirname(file), content: readFileSync(file, 'utf8') }
    },
  })
  const built = compiler.build(['bg-success', 'bg-success-surface', 'bg-warning', 'bg-danger-surface', 'font-sans', 'font-mono', 'rounded-[var(--radius-panel)]', 'rounded-[var(--radius-control)]', 'focus-visible:ring-ring', 'focus-visible:outline-ring', 'aria-invalid:border-destructive', 'text-muted-foreground', '@container', '@3xl:grid-cols-2', '@xl:flex-row'])
  assert.doesNotMatch(built, /@apply\b|@import\b/)
  for (const utility of ['.bg-success', '.bg-warning', '.bg-danger-surface', '.font-sans', '.font-mono']) assert.ok(built.includes(utility), utility)
  assert.ok(built.includes('var(--font-app-sans)'))
  assert.ok(built.includes('var(--radius-panel)'))
  assert.ok(built.includes('var(--radius-control)'))
  assert.ok(built.includes('outline-color: var(--ring)'))
  assert.ok(built.includes('border-color: var(--destructive)'))
  assert.ok(built.includes('container-type: inline-size'))
  assert.ok(built.includes('@container (width >= 48rem)'))
})

test('single CSS authority defines actual fonts, widths, semantic statuses, focus and reduced-motion rules', () => {
  assert.doesNotMatch(css, /font-geist|Wise Sans/)
  for (const [name, value] of [['width-form', '30rem'], ['width-reading', '55rem'], ['width-standard', '80rem'], ['width-editor', '90rem'], ['width-wide', '100rem'], ['navigation-rail-width', '16.25rem'], ['navigation-rail-collapsed-width', '4.8125rem']]) assert.ok(css.includes(`--${name}: ${value};`))
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /:focus-visible/)
  assert.match(css, /\.trieval-dialog::backdrop/)
  assert.match(css, /@media \(min-width: 768px\)[\s\S]*--app-bottom-nav-height: 0px/)
  assert.match(css, /@media \(min-width: 1280px\)/)
  assert.match(css, /\.trieval-skip-link:focus/)
  for (const control of ['button', 'input']) {
    const implementation = source(`components/ui/${control}.tsx`)
    assert.match(implementation, /focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-offset-2/)
    assert.doesNotMatch(implementation, /focus-visible:ring-destructive\/20|aria-invalid:ring-destructive\/20/)
  }
})

function contrast(a, b) {
  const luminance = hex => {
    const channels = [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
  }
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (values[0] + 0.05) / (values[1] + 0.05)
}
test('declared flat text/status token pairs meet AA text contrast without claiming rendered overlays or charts', () => {
  const token = name => css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))[1]
  for (const [foreground, background] of [['foreground', 'background'], ['muted-foreground', 'background'], ['primary-foreground', 'primary'], ['warning-foreground', 'warning']]) assert.ok(contrast(token(foreground), token(background)) >= 4.5, foreground)
  for (const background of ['success', 'destructive']) assert.ok(contrast('#ffffff', token(background)) >= 4.5, background)
})

test('migrated navigation data/client and shared layout primitives introduce no provider, server-auth or business database access', () => {
  for (const file of ['lib/workspace/navigation/model.ts', 'lib/workspace/navigation/client.ts', 'components/layout/page-frame.tsx', 'components/layout/page-header.tsx', 'components/layout/page-state.tsx', 'components/layout/navigation.tsx', 'components/layout/navigation/desktop-sidebar.tsx', 'components/layout/navigation/mobile-navigation.tsx', 'components/layout/navigation/navigation-list.tsx', 'components/layout/navigation/navigation-icons.ts', 'components/ui/dialog.tsx', 'components/ui/dialog-lifecycle.ts']) {
    assert.doesNotMatch(source(file), /from ['"](?:@\/lib\/supabase|@\/lib\/server-auth|@\/lib\/llm)|\.from\(/)
  }
})

test('new desktop navigation uses Tailwind/CVA composition without parallel global component CSS', () => {
  assert.doesNotMatch(css, /\.trieval-(?:desktop-sidebar|navigation-brand|navigation-account|navigation-group)/)
  const list = source('components/layout/navigation/navigation-list.tsx')
  assert.match(list, /\bcva\(/)
  for (const file of ['components/layout/navigation/desktop-sidebar.tsx', 'components/layout/navigation/mobile-navigation.tsx', 'components/layout/navigation/navigation-list.tsx']) {
    const implementation = source(file)
    assert.doesNotMatch(implementation, /\.module\.css|styled-components|style=\{\{/)
  }
})
