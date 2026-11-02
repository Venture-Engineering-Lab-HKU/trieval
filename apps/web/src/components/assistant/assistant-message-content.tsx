import Markdown, { defaultUrlTransform, type Components } from 'react-markdown'

const routeLabels: Record<string, string> = {
  '/user/new-submission': 'Create submission',
  '/user/submissions': 'Submissions and reports',
  '/user/reviews': 'Assigned reviews',
  '/user/teams': 'Teams',
  '/user/evaluation-profiles': 'Evaluation profiles',
  '/user/settings': 'Account settings',
}

type MarkdownNode = {
  type: string
  value?: string
  url?: string
  children?: MarkdownNode[]
}

// Work on parsed text only, leaving code, existing links and user messages intact.
function scoutRouteLinks() {
  return (tree: MarkdownNode) => {
    function visit(node: MarkdownNode) {
      if (node.type === 'linkReference') return
      if (node.type === 'link') {
        const label = node.children?.length === 1 && node.children[0].type === 'text'
          ? node.children[0].value?.trim() : undefined
        if (!node.url && label && Object.hasOwn(routeLabels, label)) {
          node.url = label
          node.children = [{ type: 'text', value: routeLabels[label] }]
        }
        return
      }
      if (!node.children) return
      node.children = node.children.flatMap(child => {
        if (child.type !== 'text' || !child.value) {
          visit(child)
          return [child]
        }
        const parts: MarkdownNode[] = []
        const pattern = /(?<![\w/])\/user\/(?:new-submission|submissions|reviews|teams|evaluation-profiles|settings)(?![\w/?#-])/g
        let end = 0
        for (const match of child.value.matchAll(pattern)) {
          const start = match.index
          if (start > end) parts.push({ type: 'text', value: child.value.slice(end, start) })
          parts.push({ type: 'link', url: match[0], children: [{ type: 'text', value: routeLabels[match[0]] }] })
          end = start + match[0].length
        }
        if (!parts.length) return [child]
        if (end < child.value.length) parts.push({ type: 'text', value: child.value.slice(end) })
        return parts
      })
    }
    visit(tree)
  }
}

function safeMessageUrl(value: string) {
  const url = defaultUrlTransform(value)
  if (!url || /[\s\\\u0000-\u001f\u007f]/.test(url)) return undefined
  if (/^\/(?:user|admin)(?:\/|\?|#|$)/.test(url)) return url
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url)
      if (!parsed.username && !parsed.password) return url
    } catch { /* An invalid destination remains plain text. */ }
  }
  return undefined
}

const components: Components = {
  p: ({ children }) => <p className="whitespace-pre-line">{children}</p>,
  a: ({ href, children }) => href
    ? <a href={href} className="rounded-sm underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" rel="noopener noreferrer">{children}</a>
    : <>{children}</>,
  ol: ({ children, start }) => <ol start={start} className="list-decimal space-y-1 pl-5">{children}</ol>,
  ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
  li: ({ children }) => <li className="pl-1">{children}</li>,
  pre: ({ children }) => <pre className="overflow-x-auto rounded-[var(--radius-control)] bg-muted p-3">{children}</pre>,
  code: ({ children }) => <code className="break-words font-mono text-[0.9em]">{children}</code>,
  h1: ({ children }) => <p className="font-bold">{children}</p>,
  h2: ({ children }) => <p className="font-bold">{children}</p>,
  h3: ({ children }) => <p className="font-bold">{children}</p>,
  h4: ({ children }) => <p className="font-bold">{children}</p>,
  h5: ({ children }) => <p className="font-bold">{children}</p>,
  h6: ({ children }) => <p className="font-bold">{children}</p>,
}

export function AssistantMessageContent({ text }: { text: string }) {
  return <div className="min-w-0 space-y-3 break-words text-sm font-semibold leading-6 text-foreground">
    <Markdown skipHtml disallowedElements={['img']} remarkPlugins={[scoutRouteLinks]} urlTransform={safeMessageUrl} components={components}>
      {text}
    </Markdown>
  </div>
}
