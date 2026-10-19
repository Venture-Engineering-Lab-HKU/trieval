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
  const { model, userLabel, handleSignOut, prefetchRoute } = controller
  if (!model.items.length) return null

  return (
    <aside
      aria-label="Application navigation"
      data-collapsed={collapsed}
      className={cn(
        'fixed inset-y-0 left-0 z-[var(--layer-header)] hidden min-h-0 flex-col border-r border-border bg-card p-4 transition-[width] duration-200 xl:flex',
        collapsed ? 'w-[var(--navigation-rail-collapsed-width)]' : 'w-[var(--navigation-rail-width)]'
      )}
    >
      <div className={cn('flex min-h-11 items-center gap-2', collapsed ? 'justify-center' : 'justify-between px-2 pr-1')}>
        {collapsed ? null : (
          <Link href="/" prefetch={false} onMouseEnter={() => prefetchRoute('/')} onFocus={() => prefetchRoute('/')} className="text-2xl font-extrabold tracking-[-0.04em]">TriEval</Link>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          onClick={() => onCollapsedChange?.(!collapsed)}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </Button>
      </div>

      {model.creationHref ? (
        <Button asChild size={collapsed ? 'icon' : 'default'} className={cn('mt-6 min-h-11', collapsed ? 'mx-auto size-11 p-0' : 'w-full')}>
          <Link href={model.creationHref} aria-label={collapsed ? 'New submission' : undefined} title={collapsed ? 'New submission' : undefined}>
            <Plus className="size-5" />
            {collapsed ? null : <span>New submission</span>}
          </Link>
        </Button>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pt-5">
        <NavigationList controller={controller} collapsed={collapsed} />
        {collapsed ? null : <div className="mt-3"><NavigationNotice controller={controller} /></div>}
      </div>

      <div className="grid gap-3 pt-2">
        <Button
          type="button"
          variant="ghost"
          className={navigationLinkVariants({ collapsed })}
          onClick={() => { void handleSignOut() }}
          aria-label={collapsed ? 'Log out' : undefined}
          title={collapsed ? 'Log out' : undefined}
        >
          <LogOut aria-hidden="true" className="size-[1.125rem] shrink-0 stroke-[1.8]" />
          {collapsed ? null : <span>Log out</span>}
        </Button>
        <div className={cn('flex min-w-0 items-center gap-3 border-t border-border pt-3.5', collapsed ? 'justify-center' : 'px-1.5')} title={userLabel}>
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
