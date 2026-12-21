import Link from 'next/link'
import { LogOut, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { NavigationController } from '../use-navigation'
import { NavigationList, NavigationNotice } from './navigation-list'
import { cn } from '@/lib/utils'

export function DesktopSidebar({ controller, collapsed = false, onCollapsedChange }: {
  controller: NavigationController
  collapsed?: boolean
  onCollapsedChange?: (collapsed: boolean) => void
}) {
  const { model, userLabel, userName, handleSignOut, signingOut, prefetchRoute } = controller
  if (!model.items.length) return null

  return (
    <aside
      aria-label="Application navigation"
      data-collapsed={collapsed}
      className={cn(
        'fixed inset-y-0 left-0 z-[var(--layer-header)] hidden min-h-0 flex-col gap-1.5 overflow-visible border-r border-foreground/10 bg-sidebar px-4 py-5 transition-[width] duration-200 [transition-timing-function:ease] xl:flex',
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

      <div className={cn('mt-2 flex min-h-14 min-w-0 items-center gap-2 border-t border-foreground/10 pt-3', collapsed ? 'justify-center' : 'pl-2')}>
        {collapsed ? null : (
          <span className="grid min-w-0 flex-1 leading-tight">
            <strong className="truncate text-[0.8125rem] font-bold">{userName}</strong>
            <span className="truncate text-xs font-semibold text-muted-foreground">{userLabel}</span>
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => { void handleSignOut() }}
          disabled={signingOut}
          aria-label={signingOut ? 'Logging out' : 'Log out'}
          data-tooltip={collapsed ? 'Log out' : undefined}
          className={cn('size-11 shrink-0 rounded-[var(--radius-control)]', collapsed && 'trieval-navigation-tip')}
        >
          <LogOut aria-hidden="true" className="size-[1.125rem] stroke-[1.8]" />
        </Button>
      </div>
    </aside>
  )
}
