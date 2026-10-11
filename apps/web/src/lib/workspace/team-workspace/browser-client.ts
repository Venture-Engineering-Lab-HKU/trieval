'use client'

import { authFetch } from '@/lib/api-client'
import { createTeamWorkspaceClient } from './client'

export const teamWorkspaceClient = createTeamWorkspaceClient(authFetch)
