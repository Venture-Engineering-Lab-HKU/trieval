import { NextRequest, NextResponse } from 'next/server'
import { clientMetadata, publicOrigin } from '@/lib/workspace/submissions/intelligence/crunchbase-oauth'

/** Public OAuth client metadata; contains no credentials or user data. */
export function GET(request: NextRequest) {
  return NextResponse.json(clientMetadata(publicOrigin(request)), { headers: { 'Cache-Control': 'public, max-age=300' } })
}
