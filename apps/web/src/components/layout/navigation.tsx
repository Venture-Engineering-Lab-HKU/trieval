'use client'

import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import {
  ChartColumn, ClipboardCheck, ClipboardList, Columns3, FileSearch, FileText, FlaskConical, Home, Inbox,
  LayoutDashboard, LayoutTemplate, LogOut, Menu, Microscope, MoreHorizontal, PanelLeftClose, PanelLeftOpen,
  Plus, Scale, Settings, SlidersHorizontal, Star, UserRound, UsersRound, X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { InlineLoader } from './page-loader'
import type { NavigationController } from './use-navigation'
import type { NavigationGroup, NavigationGroupId, NavigationItem } from '@/lib/workspace/navigation/model'
import { cn } from '@/lib/utils'

const bottomIcons = { '/user': Home, '/user/submissions': FileText, '/user/reviews': ClipboardCheck }

// One icon per destination. Icons sit on the neutral sidebar ground; the
// current destination is shown by the item's fill, never by a coloured tile.
const itemIcons: Record<string, LucideIcon> = {
  '/user': LayoutDashboard,
  '/user/submissions': FileText,
  '/user/teams': UsersRound,
  '/user/reviews': ClipboardList,
  '/user/human-review': Inbox,
  '/user/evaluation-profiles': LayoutTemplate,
  '/user/settings': Settings,
  '/admin/submissions': FileText,
  '/admin/teams': UsersRound,
  '/admin/human-assignments': ClipboardList,
  '/admin/users': UserRound,
  '/admin/comparison-groups': Columns3,
  '/admin/analytics': ChartColumn,
  '/admin/shortlist': Star,
  '/admin/judges': Scale,
  '/admin/settings/evaluation': SlidersHorizontal,
  '/admin/experiments': FlaskConical,
  '/admin/quality-lab': Microscope,
  '/admin/gemini-pdf-lab': FileSearch,
}

// Setup destinations sit at the foot of the sidebar, apart from everyday work.
const FOOTER_GROUPS: NavigationGroupId[] = ['configure', 'configuration']

function NavigationGroups({ controller, mobile = false }: { controller: NavigationController; mobile?: boolean }) {
  const { model, prefetchRoute, closeMenu } = controller
  return (
    <nav aria-label={model.context === 'admin' ? 'Administration' : 'Workspace navigation'} className="space-y-6">
      {model.groups.map(group => (
        <div key={group.id}>
          <p className="mb-2 px-3 text-[0.8125rem] font-extrabold text-muted-foreground">{group.label}</p>
          <ul className="space-y-1">
            {group.items.map(item => {
              const Icon = itemIcons[item.href]
              const active = model.activeItem?.href === item.href
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    onMouseEnter={() => prefetchRoute(item.href)}
                    onFocus={() => prefetchRoute(item.href)}
                    onClick={mobile ? closeMenu : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={cn('trieval-nav-link', active && 'trieval-nav-link--active')}
                  >{Icon ? <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} /> : null}{item.label}</Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function NavigationNotice({ controller }: { controller: NavigationController }) {
  if (controller.profileError) {
    return <div role="status" className="rounded-xl border border-border p-3 text-sm text-muted-foreground">Navigation unavailable. <Button variant="link" onClick={() => { void controller.refreshProfile() }}>Retry profile</Button></div>
  }
  if (controller.capabilityUnavailable) {
    return <div role="status" className="rounded-xl border border-border p-3 text-sm text-muted-foreground">Review-request navigation could not be fully loaded. <Button variant="link" onClick={controller.retryCapabilities}>Retry</Button></div>
  }
  return null
}

function initialsFor(label: string) {
  const name = label.split('@')[0].replace(/[^a-zA-Z0-9]+/g, ' ').trim()
  const parts = name.split(' ').filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)
  return letters.toUpperCase() || '?'
}

function RailItem({ item, controller }: { item: NavigationItem; controller: NavigationController }) {
  const { model, prefetchRoute } = controller
  const Icon = itemIcons[item.href]
  const active = model.activeItem?.href === item.href
  return (
    <li>
      <Link
        href={item.href}
        prefetch={false}
        onMouseEnter={() => prefetchRoute(item.href)}
        onFocus={() => prefetchRoute(item.href)}
        aria-current={active ? 'page' : undefined}
        data-tip={item.label}
        className={cn('trieval-rail-item', active && 'trieval-rail-item--active')}
      >
        {Icon ? <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} /> : null}
        <span className="trieval-rail-label">{item.label}</span>
      </Link>
    </li>
  )
}

function RailGroup({ group, controller, showLabel }: { group: NavigationGroup; controller: NavigationController; showLabel: boolean }) {
  return (
    <div className="trieval-rail-group">
      <p className={cn('trieval-rail-group-label', !showLabel && 'sr-only')}>{group.label}</p>
      <ul className="grid gap-0.5">
        {group.items.map(item => <RailItem key={item.href} item={item} controller={controller} />)}
      </ul>
    </div>
  )
}

/**
 * Desktop sidebar (from 1280px). Folds to an icon rail; while folded every
 * icon names itself in a tooltip on hover and keyboard focus, and labels stay
 * available to assistive technology.
 */
export function NavigationRail({ controller }: { controller: NavigationController }) {
  const { model, userLabel, handleSignOut, prefetchRoute } = controller
  if (!model.items.length) return null
  const collapsed = Boolean(controller.railCollapsed)
  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar'
  const mainGroups = model.groups.filter(group => !FOOTER_GROUPS.includes(group.id))
  const footerGroups = model.groups.filter(group => FOOTER_GROUPS.includes(group.id))
  const showLabels = model.context === 'admin'
  return (
    <aside className="trieval-navigation-rail" data-collapsed={collapsed} aria-label="Application navigation">
      <div className="trieval-rail-top">
        <Link href="/" prefetch={false} onMouseEnter={() => prefetchRoute('/')} onFocus={() => prefetchRoute('/')} className="trieval-rail-wordmark">TriEval</Link>
        <Button type="button" variant="ghost" size="icon" className="trieval-rail-toggle text-muted-foreground hover:bg-(--surface-hover) hover:text-foreground"
          onClick={() => controller.setRailCollapsed?.(!collapsed)} aria-label={toggleLabel} aria-expanded={!collapsed} data-tip={toggleLabel}>
          {collapsed ? <PanelLeftOpen aria-hidden="true" className="size-5" /> : <PanelLeftClose aria-hidden="true" className="size-5" />}
        </Button>
      </div>

      {model.creationHref ? (
        <Link href={model.creationHref} prefetch={false} className="trieval-rail-create" data-tip="New submission">
          <Plus aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={2.25} />
          <span className="trieval-rail-label">New submission</span>
        </Link>
      ) : null}

      <nav aria-label={model.context === 'admin' ? 'Administration' : 'Workspace navigation'} className="trieval-rail-nav">
        {mainGroups.map(group => <RailGroup key={group.id} group={group} controller={controller} showLabel={showLabels} />)}
      </nav>

      {!collapsed ? <NavigationNotice controller={controller} /> : null}

      <div className="trieval-rail-footer">
        {footerGroups.length ? (
          <nav aria-label="Setup" className="trieval-rail-nav">
            {footerGroups.map(group => <RailGroup key={group.id} group={group} controller={controller} showLabel={false} />)}
          </nav>
        ) : null}
        <Button type="button" variant="ghost" size="icon" onClick={handleSignOut} data-tip="Log out"
          className="trieval-rail-item h-[clamp(2.25rem,5vh,2.75rem)] w-full justify-start gap-3.5 px-3 text-[0.9375rem] font-semibold hover:bg-(--surface-hover) in-data-[collapsed=true]:mx-auto in-data-[collapsed=true]:w-11 in-data-[collapsed=true]:justify-center in-data-[collapsed=true]:px-0">
          <LogOut aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} />
          <span className="trieval-rail-label">Log out</span>
        </Button>
        <div className="trieval-rail-account" data-tip={userLabel} tabIndex={collapsed ? 0 : undefined}>
          <span aria-hidden="true" className="trieval-rail-avatar">{initialsFor(userLabel)}</span>
          <span className="trieval-rail-label min-w-0 truncate text-sm font-bold" title={userLabel}>{userLabel}</span>
        </div>
      </div>
    </aside>
  )
}

export function Navigation({ controller }: { controller: NavigationController }) {
  const { model, loading, signedIn, userLabel, menuOpen, setMenuOpen, closeMenu, handleSignOut, prefetchRoute } = controller
  if (model.publicRoute) return null
  return (
    <>
      <header className="trieval-app-header">
        <div className="flex min-w-0 items-center gap-3">
          {model.items.length ? (
            <Button type="button" variant="ghost" size="icon" className="size-11 xl:hidden" onClick={() => setMenuOpen(true)} aria-label="Open navigation menu" aria-expanded={menuOpen} aria-haspopup="dialog">
              <Menu className="size-5" />
            </Button>
          ) : null}
          <Link href="/" prefetch={false} onMouseEnter={() => prefetchRoute('/')} onFocus={() => prefetchRoute('/')} className="text-2xl font-black tracking-tight">TriEval</Link>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          {loading ? <InlineLoader label="Loading account" /> : signedIn ? (
            <>
              {model.creationHref ? <Button asChild className="hidden sm:inline-flex"><Link href={model.creationHref}><Plus className="size-4" />New submission</Link></Button> : null}
              <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={handleSignOut} aria-label="Log out"><LogOut className="size-4" /><span className="hidden sm:inline">Log out</span></Button>
            </>
          ) : (
            <><Button asChild variant="outline" size="sm"><Link href="/auth/login">Sign in</Link></Button><Button asChild size="sm" className="hidden sm:inline-flex"><Link href="/auth/signup">Create account</Link></Button></>
          )}
        </div>
      </header>

      {menuOpen && model.items.length ? (
        <Dialog label="Navigation menu" variant="drawer" onClose={closeMenu} closeOnBackdrop className="trieval-navigation-drawer">
          <div className="flex items-center justify-between border-b border-border pb-4">
            <h2 className="text-xl font-black">TriEval</h2>
            <Button type="button" variant="ghost" size="icon" className="size-11" onClick={closeMenu} aria-label="Close navigation menu"><X className="size-5" /></Button>
          </div>
          {model.creationHref ? <Button asChild className="mt-6 w-full"><Link href={model.creationHref} onClick={closeMenu}><Plus className="size-4" />New submission</Link></Button> : null}
          <div className="mt-6"><NavigationGroups controller={controller} mobile /></div>
          <div className="mt-6"><NavigationNotice controller={controller} /></div>
          <div className="mt-6 border-t border-border pt-4">
            <p className="mb-3 break-words text-sm text-muted-foreground">Signed in as {userLabel}</p>
            <Button type="button" variant="outline" className="w-full" onClick={handleSignOut}><LogOut className="size-4" />Log out</Button>
          </div>
        </Dialog>
      ) : null}

      {model.hasBottomNavigation ? (
        <nav aria-label="Mobile workspace navigation" className="trieval-bottom-navigation">
          <div className="mx-auto grid min-w-0 max-w-lg grid-cols-4 gap-1">
            {model.bottomItems.map(item => <BottomLink key={item.href} item={item} active={model.activeItem?.href === item.href} />)}
            <Button variant="ghost" size="sm" type="button" onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-expanded={menuOpen} className={["inline-block h-auto min-w-0 whitespace-normal", cn('trieval-bottom-link', (menuOpen || model.moreActive) && 'trieval-bottom-link--active')].join(" ")}>
              <MoreHorizontal className="size-5" />More
            </Button>
          </div>
        </nav>
      ) : null}
    </>
  )
}

function BottomLink({ item, active }: { item: NavigationItem; active: boolean }) {
  const Icon = bottomIcons[item.href as keyof typeof bottomIcons]
  return <Link href={item.href} aria-current={active ? 'page' : undefined} className={cn('trieval-bottom-link', active && 'trieval-bottom-link--active')}><Icon className="size-5" />{item.label}</Link>
}
