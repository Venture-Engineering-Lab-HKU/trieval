import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { parseSection, type GrowthSection } from '@/lib/workspace/submissions/growth/contracts'
import { growthAccess, growthBody, growthCommand, growthFailure, GrowthError, sectionResource } from '@/lib/workspace/submissions/growth/server'

type Context = { params: Promise<{ versionId: string; section: string }> }
function sectionName(value: string): GrowthSection {
  if (value === 'actions' || value === 'competitors' || value === 'opportunities') return value
  throw new GrowthError('Workspace section not found.', 404)
}
export async function GET(request: NextRequest, { params }: Context) {
  const { versionId, section } = await params
  const auth = await growthAccess(request, versionId)
  if ('response' in auth) return auth.response
  try {
    const name = sectionName(section)
    const { data, error } = await auth.supabase.from('submission_growth_sections').select('data,revision,updated_at').eq('deck_id', versionId).eq('section', name).maybeSingle()
    if (error) throw new GrowthError('Saved growth workspaces are unavailable. Try again or contact your workspace administrator.')
    return NextResponse.json(sectionResource(name, data), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return growthFailure(error) }
}
export async function PATCH(request: NextRequest, { params }: Context) {
  const { versionId, section } = await params
  const auth = await growthAccess(request, versionId)
  if ('response' in auth) return auth.response
  try {
    const name = sectionName(section)
    const body = z.object({ revision: z.number().int().min(0), data: z.unknown() }).strict().parse(await growthBody(request))
    const data = parseSection(name, body.data)
    const result = await growthCommand(auth.supabase, 'save_submission_growth_section', { p_deck: versionId, p_section: name, p_revision: body.revision, p_data: data })
    if (result.write_committed !== true || result.deck_id !== versionId || result.section !== name || result.revision !== body.revision + 1) throw new GrowthError('Save acknowledgement unavailable. Reload before retrying.', 503, 'unknown')
    return NextResponse.json({ ...sectionResource(name, result), write_committed: true })
  } catch (error) { return growthFailure(error) }
}
