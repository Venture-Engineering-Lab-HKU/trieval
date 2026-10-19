import Link from 'next/link'
import { LogOut, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { NavigationController } from '../use-navigation'
import { NavigationList, NavigationNotice, navigationLinkVariants } from './navigation-list'
import { accountInitials } from './navigation-icons'
import { cn } from '@/lib/utils'

export function DesktopSidebar({ controller, collapsed = false, onCollapsedChange }: {
  controller: NavigationController
  collapsed?: boolean
  onCollapsedChange?: (collapsed: boolean) => void
}) {
  const { model, userLabel, handleSignOut, signingOut, prefetchRoute } = controller
  if (!model.items.length) return null

  return (
    <aside
      aria-label="Application navigation"
      data-collapsed={collapsed}
      className={cn(
        'fixed inset-y-0 left-0 z-[var(--layer-header)] hidden min-h-0 flex-col gap-1.5 overflow-visible border-r border-foreground/10 bg-card px-4 py-5 transition-[width] duration-200 [transition-timing-function:ease] xl:flex',
        collapsed ? 'w-[var(--navigation-rail-collapsed-width)]' : 'w-[var(--navigation-rail-width)]'
      )}
    >
      <div className={cn('mb-3.5 flex h-11 items-center gap-2', collapsed ? 'justify-center' : 'justify-between pl-2')}>
        {collapsed ? null : (
          <Link href="/" prefetch={false} onMouseEnter={() => prefetchRoute('/')} onFocus={() => prefetchRoute('/')} className="text-2xl font-black leading-none tracking-[-0.01em]">TriEval</Link>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn('text-muted-foreground', collapsed && 'trieval-navigation-tip')}
          data-tooltip={collapsed ? 'Expand navigation' : undefined}
          onClick={() => onCollapsedChange?.(!collapsed)}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </Button>
      </div>

      {model.creationHref ? (
        <Button asChild size={collapsed ? 'icon' : 'default'} className={cn('mb-3.5 h-11 rounded-[var(--radius-control)] text-[0.9375rem] font-extrabold transition-transform hover:scale-[1.03] active:scale-[0.97]', collapsed ? 'mx-auto size-11 p-0' : 'w-full')}>
          <Link href={model.creationHref} aria-label={collapsed ? 'New submission' : undefined} data-tooltip={collapsed ? 'New submission' : undefined} className={collapsed ? 'trieval-navigation-tip' : undefined}>
            <Plus className="size-5" />
            {collapsed ? null : <span>New submission</span>}
          </Link>
        </Button>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col">
        <NavigationList controller={controller} collapsed={collapsed} />
        {collapsed ? null : <div className="mt-3"><NavigationNotice controller={controller} /></div>}
      </div>

      <div className="grid gap-0.5 pt-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => { void handleSignOut() }}
          disabled={signingOut}
          aria-label={collapsed ? 'Log out' : undefined}
          data-tooltip={collapsed ? 'Log out' : undefined}
          className={cn(navigationLinkVariants({ collapsed }), collapsed && 'trieval-navigation-tip')}
        >
          <LogOut aria-hidden="true" className="size-[1.125rem] shrink-0 stroke-[1.8]" />
          {collapsed ? null : <span>{signingOut ? 'Logging out…' : 'Log out'}</span>}
        </Button>
        <div className={cn('mt-2 flex min-h-13 min-w-0 items-center gap-3 border-t border-foreground/10 pt-2.5', collapsed ? 'trieval-navigation-tip justify-center' : 'px-1.5')} data-tooltip={collapsed ? userLabel : undefined}>
          <span className="inline-flex size-[2.125rem] shrink-0 items-center justify-center rounded-full bg-muted text-[0.6875rem] font-extrabold" aria-hidden="true">{accountInitials(userLabel)}</span>
          {collapsed ? null : (
            <span className="grid min-w-0 leading-tight">
              <strong className="text-[0.8125rem]">Account</strong>
              <span className="overflow-hidden text-ellipsis whitespace-nowrap text-[0.6875rem] text-muted-foreground">{userLabel}</span>
            </span>
          )}
        </div>
      </div>
    </aside>
  )
}
