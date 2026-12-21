type Request = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

async function readEvidence(response: Response, field: 'cohorts' | 'data') {
  if (!response.ok) return { count: 0, unavailable: true }
  try {
    const payload: unknown = await response.json()
    const rows = payload && typeof payload === 'object' ? (payload as Record<string, unknown>)[field] : undefined
    if (!Array.isArray(rows)) return { count: 0, unavailable: true }
    return { count: rows.length, unavailable: false }
  } catch {
    return { count: 0, unavailable: true }
  }
}

export function createNavigationClient(request: Request, signOut: () => Promise<void>) {
  return {
    async readReviewCapability() {
      const responses = await Promise.all([
        request('/api/user/review-assignments?limit=1'),
        request('/api/human-assignment-requests?status=pending'),
      ])
      const [assignments, requests] = await Promise.all([
        readEvidence(responses[0], 'data'),
        readEvidence(responses[1], 'data'),
      ])
      // Reviews shows once the person has been asked to judge (or has a request waiting).
      return { visible: assignments.count > 0 || requests.count > 0, unavailable: assignments.unavailable || requests.unavailable }
    },
    signOut,
  }
}

export type NavigationClient = ReturnType<typeof createNavigationClient>
