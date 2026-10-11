import { loadWebSource } from './load-web-source.mjs'
import React from 'react'

let fixtureCount = 0

// Deterministic command/state fixture, NOT React's renderer/effect scheduler.
// All effects and dependencies run in this explicit test double. Browser and
// concurrent React lifecycle behavior need separate verification.
export function hookCommandFixture(path, name, initialProps, overrides = {}, { useResource, spreadArguments = false } = {}) {
  const slots = [], pending = []
  const fixtureId = fixtureCount++
  let cursor = 0, props = initialProps
  const changed = (previous, next) => !previous || next.some((value, index) => value !== previous[index])
  const react = {
    // Keep static React APIs (e.g. forwardRef) available when a command imports
    // real controls. This still replaces the hook scheduler below, not rendering.
    ...React,
    useState(initial) {
      const index = cursor++
      if (!slots[index]) {
        const slot = { value: typeof initial === 'function' ? initial() : initial }
        slot.set = next => { slot.value = typeof next === 'function' ? next(slot.value) : next }
        slots[index] = slot
      }
      return [slots[index].value, slots[index].set]
    },
    useMemo(factory, deps) {
      const index = cursor++
      if (changed(slots[index]?.deps, deps)) slots[index] = { value: factory(), deps }
      return slots[index].value
    },
    useCallback(callback, deps) { return react.useMemo(() => callback, deps) },
    // Identity in command tests only. This does not simulate React deferral or
    // scheduling; genuine JSX/static rendering uses the real React package.
    useDeferredValue(value) { return value },
    useRef(initial) {
      const index = cursor++
      if (!slots[index]) slots[index] = { value: { current: initial } }
      return slots[index].value
    },
    // Stable instance/slot IDs for command fixtures, not React hydration IDs.
    // Static-render semantics still run with React's real useId implementation.
    useId() {
      const index = cursor++
      if (!slots[index]) slots[index] = { value: `fixture-${fixtureId}-${index}` }
      return slots[index].value
    },
    useEffect(effect, deps) {
      const index = cursor++
      if (changed(slots[index]?.deps, deps)) {
        const previous = slots[index]
        const slot = { deps }
        slots[index] = slot
        pending.push(() => { previous?.cleanup?.(); slot.cleanup = effect() })
      }
    },
  }
  // Explicit resource resolver for route-command tests, not a Suspense or
  // concurrent React simulation. Real SSR tests do not use this override.
  if (useResource) react.use = useResource
  const hook = loadWebSource(path, { ...overrides, react })[name]
  function renderCommandFixture(nextProps) {
    if (nextProps !== undefined) props = nextProps
    cursor = 0
    return spreadArguments ? hook(...props) : hook(props)
  }
  return {
    render: renderCommandFixture,
    unmount() { for (const slot of slots) slot?.cleanup?.() },
    async settle(nextProps) {
      let result = renderCommandFixture(nextProps)
      for (let attempt = 0; attempt < 15; attempt++) {
        for (const effect of pending.splice(0)) effect()
        await new Promise(resolve => setImmediate(resolve))
        result = renderCommandFixture()
        if (!pending.length) return result
      }
      throw new Error('Command fixture did not settle')
    },
  }
}
