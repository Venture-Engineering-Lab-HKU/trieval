import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'

// Offline: a database double only.
const rename = loadWebSource('lib/workspace/startups/rename-startup.ts')
const { RenameStartupDialog } = loadWebSource('components/submissions/rename-startup-dialog.tsx')
const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

function fakeDb(decks) {
  const calls = []
  const chain = (table, action, value) => ({
    eq(column, id) {
      calls.push({ table, action, value, column, id })
      return action === 'select' ? Promise.resolve({ data: decks, error: null }) : Promise.resolve({ error: null })
    },
    in(column, ids) {
      calls.push({ table, action, column, ids })
      return Promise.resolve({ error: null })
    },
  })
  return {
    calls,
    from: (table) => ({
      select: () => chain(table, 'select'),
      update: (value) => chain(table, 'update', value),
      delete: () => chain(table, 'delete'),
    }),
  }
}

test('startup names: trimmed, spaces collapsed, never empty or too long', () => {
  assert.equal(rename.cleanStartupName('  Kaa-i   Labs \n'), 'Kaa-i Labs')
  assert.equal(rename.startupNameError('Kaa-i'), null)
  assert.ok(rename.startupNameError('   '))
  assert.ok(rename.startupNameError(undefined))
  assert.ok(rename.startupNameError(42))
  assert.ok(rename.startupNameError('x'.repeat(rename.STARTUP_NAME_MAX + 1)))
})

test('renames a startup in the team and drops its name-hidden rubric text', async () => {
  const db = fakeDb([{ deck_id: 'd1', cohort_id: 'team-a' }, { deck_id: 'd2', cohort_id: 'team-a' }])
  const result = await rename.renameStartup(db, { cohortId: 'team-a', teamId: 's1', name: ' Kaa-i  Labs ', anyTeam: false })
  assert.deepEqual(result, { ok: true, teamId: 's1', name: 'Kaa-i Labs' })
  const update = db.calls.find((call) => call.action === 'update')
  assert.deepEqual([update.table, update.value, update.column, update.id], ['teams', { team_name: 'Kaa-i Labs' }, 'team_id', 's1'])
  const cache = db.calls.find((call) => call.action === 'delete')
  assert.deepEqual([cache.table, cache.ids], ['blind_rubric_decks', ['d1', 'd2']])
})

test('refuses a startup that is not in the team', async () => {
  const db = fakeDb([{ deck_id: 'd1', cohort_id: 'team-b' }])
  const result = await rename.renameStartup(db, { cohortId: 'team-a', teamId: 's1', name: 'New', anyTeam: false })
  assert.equal(result.ok, false)
  assert.equal(result.status, 404)
  assert.ok(!db.calls.some((call) => call.action === 'update'))
})

test('a startup with decks in other teams: admins only', async () => {
  const decks = [{ deck_id: 'd1', cohort_id: 'team-a' }, { deck_id: 'd2', cohort_id: 'team-b' }]
  const manager = fakeDb(decks)
  const refused = await rename.renameStartup(manager, { cohortId: 'team-a', teamId: 's1', name: 'New', anyTeam: false })
  assert.equal(refused.status, 409)
  assert.ok(!manager.calls.some((call) => call.action === 'update'))
  const admin = fakeDb(decks)
  assert.equal((await rename.renameStartup(admin, { cohortId: 'team-a', teamId: 's1', name: 'New', anyTeam: true })).ok, true)
})

test('rename dialog starts from the current name and saves only a change', () => {
  const html = renderToStaticMarkup(React.createElement(RenameStartupDialog, { currentName: 'SEED 035 kaa-i', busy: false, onSave: async () => true, onClose: () => {} }))
  assert.match(html, /Rename startup/)
  assert.match(html, /value="SEED 035 kaa-i"/)
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/)
})

test('route: managers or admins only, name checked before any write', () => {
  const route = source('app/api/cohorts/[id]/startups/[teamId]/route.ts')
  assert.match(route, /export async function PATCH/)
  assert.match(route, /canManage/)
  assert.match(route, /startupNameError\(body\.name\)[\s\S]*renameStartup\(/)
  assert.match(route, /anyTeam: superAdmin/)
})

test('managers see Rename on a submission and a team name field in Setup', () => {
  const header = source('components/submissions/team-submission-headers.tsx')
  assert.match(header, /canManageSubmission \? <Button type="button" variant="outline" onClick=\{\(\) => setShowRename\(true\)\}/)
  assert.match(header, /canManageSubmission && showRename \? <RenameStartupDialog/)
  const screen = source('components/teams/settings/team-settings-screen.tsx')
  assert.match(screen, /selectedTab === 'workflow' \? \(\s*<>\s*<TeamNameSettings/)
  const controller = source('lib/workspace/team-settings/client/use-team-settings.ts')
  assert.match(controller, /client\.saveName\(cohort\.cohort_id, name\)[\s\S]*onCohortUpdate\?\.\(\{ \.\.\.cohort, name \}\)/)
})

test('team name field saves only a real change', () => {
  const { TeamNameSettings } = loadWebSource('components/teams/settings/team-name-settings.tsx')
  const props = (patch) => ({ teamName: 'Dr. Li - SEED', setTeamName: () => {}, savingName: false, saveName: async () => {}, currentName: 'Dr. Li - SEED', ...patch })
  assert.match(renderToStaticMarkup(React.createElement(TeamNameSettings, props())), /<button[^>]*type="submit"[^>]*disabled=""/)
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(TeamNameSettings, props({ teamName: 'HKU SEED Cohort 2' }))), /<button[^>]*type="submit"[^>]*disabled=""/)
  assert.match(renderToStaticMarkup(React.createElement(TeamNameSettings, props({ teamName: '  ' }))), /<button[^>]*type="submit"[^>]*disabled=""/)
})
