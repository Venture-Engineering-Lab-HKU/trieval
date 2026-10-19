# Web styling system

This is an implementation map, not the approved visual design. The owner has
rejected the restructuring's visual changes, including the global sidebar.
Read [design.md](../../../../design.md) for the earlier design and mandatory
preservation/approval rules before using these styles as a new feature's target.
Do not implement a redesign or restoration without explicit owner approval.

The actual styling chain is:

```text
src/app/layout.tsx imports globals.css
    -> Tailwind CSS 4 + tw-animate-css, through @tailwindcss/postcss
    -> :root semantic values + @theme inline utility aliases
    -> AppShell/PageFrame/PageHeader + components/ui primitives
    -> feature views compose those owners with local layout utilities
```

`src/app/globals.css` is the web token/geometry owner. `components.json` describes
the shadcn-style generator configuration (New York, CSS variables, Lucide and
`@/` aliases); it is not a second theme. There is no Tailwind v3 config required
for the current CSS-first setup. The `packages/brand-tokens` README is a future
cross-app boundary, not the CSS imported by this app today.

## Tokens and typography

Prefer semantic utility pairs: `bg-background text-foreground`,
`bg-card text-card-foreground`, `bg-primary text-primary-foreground`,
`bg-secondary text-secondary-foreground`, `text-muted-foreground`, `border-border`,
`text-destructive`, `bg-success-surface text-success`, and
`bg-warning text-warning-foreground`. Read the existing primitive variants first.

| Shared value | Current light-theme value | Intended use |
|---|---|---|
| `--background`, `--foreground` | `#fbfcf8`, `#0e0f0c` | Page/text contrast pair |
| `--card`, `--card-foreground` | `#ffffff`, `#0e0f0c` | Panels/surfaces |
| `--primary`, `--primary-foreground` | `#9fe870`, `#163300` | Main action pair |
| `--secondary`, `--secondary-foreground` | `#e2f6d5`, `#0e0f0c` | Secondary/selected surfaces |
| `--muted-foreground`, `--ring` | `#6b6f68`, `#0e0f0c` | Supporting text/focus |
| `--radius-control`, `--radius-navigation` | `0.75rem`, `0.875rem` | Controls versus navigation selections |
| `--radius-panel`, `--radius-dialog` | `1.25rem`, `1.5rem` | Panels versus dialogs |
| `--space-section` | `1.5rem` | Shared section spacing |
| `--navigation-rail-width` | `16.25rem` | Desktop navigation geometry |
| Header/popover/modal/toast layers | 40 / 45 / 50 / 70 | Central stacking conventions |

`--font-app-sans` and `--font-app-mono` default to system font stacks. The public
landing and auth routes opt into variable Inter, declared once by the root layout through
`next/font/google`. Its `--font-app-sans` override is scoped to `.trieval-landing` and `.trieval-auth`
in the existing stylesheet; the logo, body and display text share the same face.
Inter is the `DESIGN.md` display fallback: no Wise Sans font asset is bundled.
Next self-hosts the font after fetching it at build time; a release build must
have access to the Google Fonts download. Preloading is disabled so other routes
retain their existing font stack without fetching an unused font. Body typography
is 400 weight and 1.5 line height. The root body is antialiased. Page/section heading
owners provide sizes, wrapping and hierarchy; do not add a per-page font import
or arbitrary heading scale. Existing public marketing/illustration classes have
centralized literal colours; shared table/UI primitives also retain some legacy
literals. That does not authorize new feature-local palettes.

The landing page composes the existing `Button` and `Card` primitives in one
responsive tree, with one h1 and one example report shared across viewport sizes.
The desktop split uses a solid foreground-colour backdrop and a taller opaque
report, with no background pattern or decorative cards behind it. The same
report stacks below the introduction on smaller screens. Landing illustrations
use document/layer icons, never tick/check marks. Supporting copy uses
`text-muted-foreground`, sentence case and normal weight. The displayed score and
source reference are labelled as an example, not a fetched evaluation. Auth-aware
entry links retain the existing role-home policy. No browser/device or full-build
acceptance is implied by source, static-render or layout-foundation checks.

Authentication routes reuse `AuthPageShell`, `AuthFormSurface` and `AuthInput` in
`components/layout/auth-page-shell.tsx`. The desktop introduction uses a solid
dark surface, short copy and a plain workflow row; mobile puts the form first.
The form uses the named form width, shared `Field`/`Input`/`Button` primitives,
visible labels and a shared password visibility control. Supporting copy stays
gray and sentence case; there are no feature tiles, check icons or uppercase
slogans. Invitation context remains visible above the signup form at every size.
Route controllers retain authentication, validation, invitation and redirect
behavior; the shared presentation owner makes no authentication requests.

`.dark` token definitions and a custom dark variant exist, but the root shell
does not mount a theme-switching provider. Do not describe dark mode as fully
implemented or browser-tested. A dark header tone is not a global dark-mode switch.

## One shell, one main landmark

`AppShell` owns `AuthProvider`, service-worker cleanup, navigation, toast
presentation, the skip link and the single `<main id="main-content">`. New pages
must not add another root `<main>`, duplicate navigation or re-wrap the root auth
provider. `use-navigation.ts` and `lib/workspace/navigation/model.ts` own the
actor/context policy; CSS renders it but does not grant access.

`PageFrame` owns page gutters and block padding. `PageContainer` supplies
`min-w-0`, the container-query context, centered width and named width tokens.
Use one width policy, not a new `max-w-[...]` value on every page:

| `width` prop | Maximum |
|---|---:|
| `form` | 30rem |
| `reading` | 55rem |
| `standard` | 80rem |
| `editor` | 90rem |
| `wide` | 100rem |
| `full` | No maximum |

Legacy `maxWidthClassName` aliases remain supported for existing callers. Prefer
the named `width` prop for new code. `PageHeader` owns the h1, description and
wrapping action region; `SectionHeading` owns h2/h3 sections. Existing feature
shells delegate to these foundations and may retain compatibility exports.

## Responsive geometry and interaction

Global breakpoints change gutters/header at 640px; contextual bottom navigation
is removed at 768px; the fixed desktop rail appears at 1280px. Mobile navigation
is actor/route-dependent, not universally displayed. Safe-area padding is included
in the footer height. Public routes set the app header height to zero.

Use `min-w-0`, wrapping action clusters, `break-words`, native horizontal table
scrolling and existing container queries. `--app-content-height` and
`trieval-workspace-*` classes derive workspace geometry from `100dvh`, header and
footer; do not hard-code another viewport subtraction per feature. Charts and
editor panes must not force the whole page to overflow. These are implemented
CSS rules, not a claim of browser/device acceptance.

## Controls, forms and status

| Owner | Contract |
|---|---|
| `Button` | Variants `default`, `destructive`, `outline`, `secondary`, `ghost`, `link`; sizes `default`, `sm`, `lg`, `icon`, `icon-sm`, `icon-lg`; `asChild` for links |
| `Input`, `Textarea`, `NativeSelect`, `Select` | Common control radius, border, sizing and focus/disabled states; use an associated label |
| `Field` | Render-prop supplies `id`, `aria-describedby`, `aria-invalid` and `required`; owns hint/error associations, not validation or persistence |
| `Card` family | Shared panel surface, radius and header/content/footer spacing; choose semantic heading elements rather than treating a decorative title div as h2 |
| `Badge` and feature status owners | Centralized variant styling; state text remains feature-owned and cannot rely on colour alone |
| `PageState`, `ContentState`, loading skeletons | Caller chooses the real whole-page/interior state; no failed read disguised as empty |
| `Table` family | Native table inside an overflow owner; add caption, header scopes and `scrollLabel` for a named keyboard-focusable scroll region |

All feature-authored button actions use `Button`; native file/radio/checkbox/range
controls and the UI primitive itself are intentional exceptions. A new action
does not need a new button component. Set `type="button"` for non-submit actions
inside forms, label icon-only controls, and use links for navigation. Preserve
disabled, focus, pending and error semantics when applying feature class names.

`cn()` in `lib/utils.ts` combines conditional classes with `clsx` and resolves
Tailwind conflicts with `tailwind-merge`. Reuse it; do not maintain a second
utility or inline variant registry. Feature utilities may express composition,
spacing and responsiveness; shared colours/radii/control variants belong to their
existing owners. Broad shared changes require consumer regression checks.

## Modal and drawer ownership

`ui/dialog.tsx` renders a native `<dialog>`. Mount it only while open; do not
set the native `open` attribute, which bypasses `showModal()` modality. Supply a
label or labelled-by ID, the close callback and optional description/initial focus.
`dialog-lifecycle.ts` owns show/close, balanced body-scroll cleanup and focus
restoration. `variant="drawer"` changes presentation within the same lifecycle.
`ScoutDrawer` is the assistant-specific presentation owner, not a second runtime.

Centered dialogs use the reference widths: 30rem for compact status/progress,
40rem for forms/details, and 67.5rem for viewers and comparison tables. Their
maximum height is the viewport minus 4rem, with a 1.5rem radius and internal
scrolling. Mobile navigation and Scout are the only intentional drawers.

Backdrop close is opt-in and Escape dismissal follows `dismissible`. Do not
replace this with a generic `<div role="dialog">` or manual page-wide scroll
mutation. Browser focus containment comes from native modality; offline checks
cannot certify real keyboard/focus/inert behavior. Closing an overlay does not
cancel server/provider work; controllers still invalidate obsolete responses.

## Chart styling and loading

Five chart surfaces use `ui/deferred-chart.tsx` with feature plot modules:
platform analytics, team analysis, research catalog, comparison group analytics
and comparison reviewer detail. Keep loaders at stable module scope. The optional
plot loads after client mount, reserves height and has local loading/error/retry
states. A retry creates a new lazy identity; it does not repeat a DB/AI request.

The feature's native data table and numerical projection remain independent and
available if the chunk fails. Duplicate visuals are hidden from assistive
technology; the table is the accessible data source. Use CSS token colours and
the report's compatible declared score scale; unknown/mixed provenance must not
receive a guessed average or misleading fixed axis. Loading is render-triggered,
not intersection/viewport-triggered.

## Example composition

The following shows composition only; the feature controller owns the actual
authorization, reads, draft validation, command latch and save acknowledgement.

```tsx
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
import { ContentState } from '@/components/layout/content-state'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

// Inside a feature view, with state/callbacks supplied by its controller:
return (
  <PageFrame width="standard">
    <PageHeader title="Feature name" description="Explain the task." />
    {unavailable ? (
      <ContentState kind="unavailable" title="Data unavailable"
        description="Your draft is retained."
        action={<Button type="button" variant="outline" onClick={retry}>Retry</Button>} />
    ) : (
      <form onSubmit={submit} className="space-y-6">
        <Field label="Name" required error={nameError}>
          {control => <Input {...control} value={name} onChange={event => setName(event.target.value)} />}
        </Field>
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
      </form>
    )}
  </PageFrame>
)
```

## Validation expectations

The source audit checks shared-control use, fake dialogs, feature-local hex
utility palettes, import resolution/cycles, empty folders and numbered copies.
Foundation/feature tests cover semantic rendering and lifecycle/state contracts.
Also run TypeScript, lint and root structure/whitespace checks as described in
[feature development](feature-development-contracts.md#checklist-for-the-next-feature).
Focus appearance, real responsive layout, screen-reader operation and browser
modal behavior remain separate acceptance tasks; no browser is authorized in the
current work. Do not promote static/SQL tests to visual or accessibility sign-off.
