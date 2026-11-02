import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'

const { AssistantMessageContent } = loadWebSource('components/assistant/assistant-message-content.tsx')
const { ScoutPanel } = loadWebSource('components/assistant/scout-panel.tsx')
const render = text => renderToStaticMarkup(React.createElement(AssistantMessageContent, { text }))

test('the reported reply renders emphasis, numbered steps and its empty-destination route link', () => {
  const html = render(`Start a new pitch evaluation by creating a submission:

1. Open **Create submission** → **/user/new-submission**.
2. Upload your pitch material (PDF, deck, video, etc.).
3. Choose an evaluation profile (or use the default) and submit.

**What you're doing:** a *submission* is the first step.
View reports under **/user/submissions** or **/user/reviews**.

**Next page:** [/user/new-submission]().`)
  assert.match(html, /<strong>Create submission<\/strong>/)
  assert.match(html, /<em>submission<\/em>/)
  assert.match(html, /<ol[^>]*>/)
  assert.equal((html.match(/<li\b/g) || []).length, 3)
  assert.equal((html.match(/href="\/user\/new-submission"/g) || []).length, 2)
  assert.match(html, /href="\/user\/submissions"/)
  assert.match(html, /href="\/user\/reviews"/)
  assert.doesNotMatch(html, /\*\*|\]\(\)|href=""/)
})

test('existing links retain their label without nested links or formatting route examples in code', () => {
  const html = render('[Start here](/user/new-submission)\n\n[/user/reviews][reviews]\n\n[reviews]: /user/reviews\n\n`/user/submissions`\n\n```text\n**literal** /user/reviews\n```')
  assert.equal((html.match(/<a\b/g) || []).length, 2)
  assert.doesNotMatch(html, /<a[^>]*>[^<]*<a\b/)
  assert.match(html, />Start here<\/a>/)
  assert.match(html, /<code[^>]*>\/user\/submissions<\/code>/)
  assert.match(html, /\*\*literal\*\* \/user\/reviews/)
})

test('lists, paragraphs and long routes retain semantic layout and wrapping', () => {
  const html = render('First paragraph.\n\n- One\n- Two\n\n[Open team](/user/teams/' + 'a'.repeat(160) + ')')
  assert.match(html, /<ul[^>]*class="list-disc/)
  assert.equal((html.match(/<li\b/g) || []).length, 2)
  assert.match(html, /break-words/)
  assert.match(html, /focus-visible:ring-2/)
})

for (const destination of ['javascript:alert%281%29', 'data:text/html,bad', '//example.com', '/\\example.com', 'https://user:password@example.com', 'file:///private/data']) {
  test('unsafe or unsupported model destinations remain readable without navigation: ' + destination, () => {
    const html = render(`[Read this](${destination})`)
    assert.match(html, /Read this/)
    assert.doesNotMatch(html, /<a\b|href=/)
  })
}

test('raw HTML and model images cannot inject markup or trigger image requests', () => {
  const html = render('<script>alert(1)</script>\n\n<img src="https://example.com/track" onerror="alert(1)">\n\n![tracking](https://example.com/track)\n\nStill readable.')
  assert.match(html, /Still readable/)
  assert.doesNotMatch(html, /<script|<img|onerror|src=|rel="preload"/)
})

test('valid external references work and unrecognized empty links remain plain text', () => {
  const html = render('[Reference](https://example.com/guide) and [unknown]()')
  assert.match(html, /href="https:\/\/example.com\/guide"/)
  assert.match(html, /rel="noopener noreferrer"/)
  assert.equal((html.match(/<a\b/g) || []).length, 1)
  assert.match(html, /unknown/)
})

test('the shared Scout panel formats assistant text while preserving literal user input', () => {
  const noop = () => {}
  const ref = { current: null }
  const html = renderToStaticMarkup(React.createElement(ScoutPanel, {
    title: 'Scout', subtitle: '', input: '', attachedFiles: [], running: false, canSend: false,
    messages: [{ id: 'user', role: 'user', content: '**literal user input**' },
      { id: 'assistant', role: 'assistant', content: '**Formatted reply**\n\n[/user/new-submission]()' }],
    inputRef: ref, fileInputRef: ref, messagesEndRef: ref, emptyState: null,
    onClose: noop, onInputChange: noop, onSubmit: noop, onAttachFiles: noop, onRemoveFile: noop,
    onReset: noop, onApprove: noop, onReject: noop, onRevise: noop,
  }))
  assert.match(html, /\*\*literal user input\*\*/)
  assert.match(html, /<strong>Formatted reply<\/strong>/)
  assert.match(html, /href="\/user\/new-submission"/)
})
