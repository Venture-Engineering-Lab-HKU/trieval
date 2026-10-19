import Link from 'next/link'
import { cva } from 'class-variance-authority'
import { Button } from '@/components/ui/button'
import type { NavigationController } from '../use-navigation'
import { navigationIconFor, navigationItemLabel } from './navigation-icons'
import { cn } from '@/lib/utils'

const navigationLinkVariants = cva(
  'flex h-11 w-full items-center gap-3.5 rounded-[var(--radius-navigation)] px-3 text-left text-[0.9375rem] font-semibold text-foreground transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
  {
    variants: {
      active: {
        true: 'bg-secondary font-extrabold text-primary-foreground hover:bg-secondary',
        false: 'justify-start',
      },
      collapsed: {
        true: 'justify-center gap-0 px-0',
        false: '',
      },
    },
    defaultVariants: { active: false, collapsed: false },
  }
)

export function NavigationList({ controller, mobile = false, collapsed = false }: {
  controller: NavigationController
  mobile?: boolean
  collapsed?: boolean
}) {
  const { model, prefetchRoute, closeMenu } = controller
  return (
    <nav aria-label={model.context === 'admin' ? 'Administration' : 'Workspace navigation'} className="flex min-h-0 flex-1 flex-col gap-5">
      {model.groups.map(group => (
        <div key={group.id} className={cn('min-w-0', model.context === 'personal' && group.id === 'configure' && 'mt-auto')} data-group={group.id}>
          <p className={cn('mb-2 px-3 text-[0.6875rem] font-bold uppercase tracking-[0.08em] text-muted-foreground', (model.context === 'personal' || collapsed) && 'sr-only')}>{group.label}</p>
          <ul className="grid gap-1">
            {group.items.map(item => {
              const Icon = navigationIconFor(item.href)
              const label = navigationItemLabel(item)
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
                    aria-label={collapsed ? label : undefined}
                    data-tooltip={collapsed ? label : undefined}
                    className={cn(navigationLinkVariants({ active, collapsed }), collapsed && 'trieval-navigation-tip')}
                  >
                    <Icon aria-hidden="true" className="size-5 shrink-0 stroke-[1.8]" />
                    {collapsed ? null : <span className="min-w-0 break-words">{label}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function NavigationNotice({ controller }: { controller: NavigationController }) {
  if (controller.profileError) {
    return <div role="status" className="rounded-xl border border-border p-3 text-sm text-muted-foreground">Navigation unavailable. <Button variant="link" onClick={() => { void controller.refreshProfile() }}>Retry profile</Button></div>
  }
  if (controller.capabilityUnavailable) {
    return <div role="status" className="rounded-xl border border-border p-3 text-sm text-muted-foreground">Review-request navigation could not be fully loaded. <Button variant="link" onClick={controller.retryCapabilities}>Retry</Button></div>
  }
  return null
}

export { navigationLinkVariants }
