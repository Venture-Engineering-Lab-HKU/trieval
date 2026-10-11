'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import { createProfileEditorClient } from './editor-client'
import { SYSTEM_PROFILE_ID, type ProfilesPayload } from '../editor-contracts'
import { applyApprovedScoutPatch, profileToPlaygroundState } from '../editor-scout'
import type { ProfileEditorState } from '@/lib/assistant/surfaces/profile-editor/state'
import type { ProfilePatch, ToolName } from '@/lib/assistant/runtime/state'

export function useProfilePlayground(enabled: boolean) {
  const { user, loading: authLoading } = useAuth()
  const key = user?.id && enabled && !authLoading ? user.id : null
  const scope = useRef({ key })
  if (scope.current.key !== key) scope.current = { key }
  const activation = scope.current
  const live = useRef(false), generation = useRef(0)
  const [loadedScope, setLoadedScope] = useState<typeof activation | null>(null)
  const [payload, setPayload] = useState<ProfilesPayload | null>(null)
  const [selectedProfileId, setSelectedProfileId] = useState(SYSTEM_PROFILE_ID)
  const selectedId = useRef(selectedProfileId); selectedId.current = selectedProfileId
  const [profileState, setProfileState] = useState<ProfileEditorState | null>(null)
  const [loading, setLoading] = useState(true), [error, setError] = useState('')
  const [panelOpen, setPanelOpen] = useState(true), [panelKey, setPanelKey] = useState(0)
  const sandboxScope = useRef({ panelKey })
  if (sandboxScope.current.panelKey !== panelKey) sandboxScope.current = { panelKey }
  const sandboxActivation = sandboxScope.current
  const [appliedTools, setAppliedTools] = useState<ToolName[]>([])
  const selectedProfile = useMemo(() => payload?.profiles.find(profile => profile.profile_id === selectedProfileId) || null, [payload, selectedProfileId])
  const current = () => key && live.current && scope.current === activation
  const load = useCallback(async (retry = false) => {
    if (!key || !live.current || scope.current !== activation) return
    const id = ++generation.current
    const active = () => live.current && scope.current === activation && generation.current === id
    // Invalidate callbacks from the currently displayed sandbox immediately,
    // including same-profile retries before their replacement read settles.
    sandboxScope.current = { panelKey: sandboxScope.current.panelKey }
    setLoading(true); setError(''); setLoadedScope(null)
    try {
      const client = createProfileEditorClient((url, init) => authFetch(url, retry ? { ...init, cache: 'no-store' } : init))
      const nextPayload = await client.loadProfiles()
      if (!['profiles', 'rubrics', 'prompts', 'systemJudges', 'customJudges'].every(field => Array.isArray(nextPayload?.[field as keyof ProfilesPayload]))) throw new Error('Invalid profile source')
      const preferredProfile = nextPayload.profiles.find(profile => profile.profile_id === selectedId.current) || nextPayload.profiles.find(profile => profile.profile_id === SYSTEM_PROFILE_ID) || nextPayload.profiles[0]
      const nextState = preferredProfile ? profileToPlaygroundState(preferredProfile, nextPayload) : null
      if (!active()) return
      setPayload(nextPayload); setProfileState(nextState)
      if (preferredProfile) setSelectedProfileId(preferredProfile.profile_id)
      setAppliedTools([]); setPanelKey(value => value + 1); setLoadedScope(activation); setLoading(false)
    } catch {
      if (active()) { setError('Could not load profiles. Retry the read; sandbox changes are never saved.'); setLoading(false); setLoadedScope(activation); setPayload(null); setProfileState(null) }
    }
  }, [activation, key])
  useEffect(() => {
    const mounted = live, requests = generation
    if (!key) return
    mounted.current = true; void load()
    return () => { mounted.current = false; requests.current++ }
  }, [key, load])
  const routeSelectedProfile = (profileId: string) => {
    if (!current() || !payload) return
    const profile = payload.profiles.find(item => item.profile_id === profileId)
    if (!profile) return
    setSelectedProfileId(profile.profile_id); setProfileState(profileToPlaygroundState(profile, payload)); setAppliedTools([]); setPanelOpen(true); setPanelKey(value => value + 1)
  }
  const resetSandbox = () => {
    if (!current() || !selectedProfile || !payload) return
    setProfileState(profileToPlaygroundState(selectedProfile, payload)); setAppliedTools([]); setPanelOpen(true); setPanelKey(value => value + 1)
  }
  const applyAssistantPatch = (patch: ProfilePatch, sourceTool?: ToolName | null) => {
    if (!current() || loading || loadedScope !== activation || selectedId.current !== selectedProfileId || sandboxScope.current !== sandboxActivation) return
    setProfileState(value => value ? applyApprovedScoutPatch(value, patch) : value)
    if (sourceTool) setAppliedTools(value => [...value, sourceTool])
  }
  const visible = key && loadedScope === activation
  return { payload: visible ? payload : null, profileState: visible ? profileState : null, loading: !visible || loading, error: visible ? error : '',
    selectedProfileId, selectedProfile: visible ? selectedProfile : null, panelOpen, setPanelOpen, panelKey, appliedTools, routeSelectedProfile, resetSandbox, applyAssistantPatch, retry: () => void load(true) }
}
