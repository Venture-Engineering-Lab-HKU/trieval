import { profileEditorTools } from '@/lib/assistant/surfaces/profile-editor/tools'
import type { SurfaceContext } from '@/lib/assistant/runtime/state'
import type { ToolRegistry } from '@/lib/assistant/tools/types'

export function registryForSurface(context: SurfaceContext): ToolRegistry {
  if (context.surface === 'profile-editor') {
    const allowed = new Set(context.allowedTools || profileEditorTools.map((tool) => tool.name))
    return new Map(
      profileEditorTools
        .filter((tool) => allowed.has(tool.name))
        .map((tool) => [tool.name, tool])
    )
  }

  return new Map()
}
