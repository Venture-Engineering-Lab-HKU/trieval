import Link from 'next/link'
import { LogOut, Menu, MoreHorizontal, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { InlineLoader } from '../page-loader'
import type { NavigationController } from '../use-navigation'
import type { NavigationItem } from '@/lib/workspace/navigation/model'
import { bottomNavigationIcons } from './navigation-icons'
import { NavigationList, NavigationNotice } from './navigation-list'
import { cn } from '@/lib/utils'

export function MobileNavigation({ controller }: { controller: NavigationController }) {
  const { model, loading, signedIn, signingOut, userLabel, menuOpen, setMenuOpen, closeMenu, handleSignOut, prefetchRoute } = controller
  if (model.publicRoute) return null

  return (
    <>
      <header className="trieval-app-header xl:hidden">
        <div className="flex min-w-0 items-center gap-3">
          {model.items.length ? (
            <Button type="button" variant="ghost" size="icon" className="size-11 xl:hidden" onClick={() => setMenuOpen(true)} aria-label="Open navigation menu" aria-expanded={menuOpen} aria-haspopup="dialog">
              <Menu className="size-5" />
            </Button>
          ) : null}
          <Link href="/" prefetch={false} onMouseEnter={() => prefetchRoute('/')} onFocus={() => prefetchRoute('/')} className="text-2xl font-bold tracking-tight">TriEval</Link>
          <span className="hidden break-words border-l border-border pl-3 text-sm text-muted-foreground sm:block">{model.context === 'admin' ? 'Administration' : 'Workspace'}</span>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          {loading ? <InlineLoader label="Loading account" /> : signedIn ? (
            <>
              {model.creationHref ? <Button asChild className="hidden h-11 rounded-[var(--radius-control)] font-extrabold sm:inline-flex"><Link href={model.creationHref}><Plus className="size-4" />New submission</Link></Button> : null}
              <span className="hidden max-w-60 break-words text-sm text-muted-foreground lg:block" title={userLabel}>{userLabel}</span>
              <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={handleSignOut} disabled={signingOut} aria-label="Log out"><LogOut className="size-4" /><span className="hidden sm:inline">{signingOut ? 'Logging out…' : 'Log out'}</span></Button>
            </>
          ) : (
            <><Button asChild variant="outline" size="sm"><Link href="/auth/login">Sign in</Link></Button><Button asChild size="sm" className="hidden sm:inline-flex"><Link href="/auth/signup">Create account</Link></Button></>
          )}
        </div>
      </header>

      {menuOpen && model.items.length ? (
        <Dialog label="Navigation menu" variant="drawer" onClose={closeMenu} closeOnBackdrop className="trieval-navigation-drawer">
          <div className="flex items-center justify-between border-b border-border pb-4">
            <h2 className="text-xl font-semibold">Navigation</h2>
            <Button type="button" variant="ghost" size="icon" className="size-11" onClick={closeMenu} aria-label="Close navigation menu"><X className="size-5" /></Button>
          </div>
          <div className="mt-6"><NavigationList controller={controller} mobile /></div>
          {model.creationHref ? <Button asChild className="mt-6 h-11 w-full rounded-[var(--radius-control)] font-extrabold"><Link href={model.creationHref} onClick={closeMenu}><Plus className="size-4" />New submission</Link></Button> : null}
          <div className="mt-6"><NavigationNotice controller={controller} /></div>
          <div className="mt-6 border-t border-border pt-4">
            <p className="mb-3 break-words text-sm text-muted-foreground">Signed in as {userLabel}</p>
            <Button type="button" variant="outline" className="w-full" onClick={handleSignOut} disabled={signingOut}><LogOut className="size-4" />{signingOut ? 'Logging out…' : 'Log out'}</Button>
          </div>
        </Dialog>
      ) : null}

      {model.hasBottomNavigation ? (
        <nav aria-label="Mobile workspace navigation" className="trieval-bottom-navigation">
          <div className="mx-auto grid min-w-0 max-w-lg grid-cols-4 gap-1">
            {model.bottomItems.map(item => <BottomLink key={item.href} item={item} active={model.activeItem?.href === item.href} />)}
            <Button variant="ghost" size="sm" type="button" onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-expanded={menuOpen} className={cn('trieval-bottom-link', (menuOpen || model.moreActive) && 'trieval-bottom-link--active')}>
              <MoreHorizontal className="size-5" />More
            </Button>
          </div>
        </nav>
      ) : null}
    </>
  )
}

function BottomLink({ item, active }: { item: NavigationItem; active: boolean }) {
  const Icon = bottomNavigationIcons[item.href as keyof typeof bottomNavigationIcons]
  return <Link href={item.href} aria-current={active ? 'page' : undefined} className={cn('trieval-bottom-link', active && 'trieval-bottom-link--active')}><Icon className="size-5" />{item.label}</Link>
}
