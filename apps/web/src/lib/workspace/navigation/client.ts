export function createNavigationClient(signOut: () => Promise<void>) {
  return { signOut }
}

export type NavigationClient = ReturnType<typeof createNavigationClient>
