import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { finished } from 'node:stream/promises'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Error: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseServiceKey)

// Deck buckets are private: saved file_url values identify the object but no
// longer open. Sign a short-lived link for each workspace Storage file.
async function downloadUrl(fileUrl) {
  const match = new URL(fileUrl).pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/(pitch-decks?)\/(.+)$/)
  if (!match || new URL(fileUrl).origin !== new URL(supabaseUrl).origin) return fileUrl
  const { data, error } = await supabase.storage.from(match[1]).createSignedUrl(decodeURIComponent(match[2]), 300)
  if (error || !data?.signedUrl) throw new Error(`Could not sign ${fileUrl}: ${error?.message || 'no link'}`)
  return data.signedUrl
}

async function downloadDecks() {
  const downloadDir = path.join(process.cwd(), 'downloads', 'pitch-decks')
  
  if (!fs.existsSync(downloadDir)) {
    fs.mkdirSync(downloadDir, { recursive: true })
    console.log(`Created directory: ${downloadDir}`)
  }

  console.log('Fetching decks from database...')
  const { data: decks, error } = await supabase
    .from('decks')
    .select(`
      deck_id,
      version,
      file_url,
      teams (
        team_name
      )
    `)

  if (error) {
    console.error('Error fetching decks:', error)
    return
  }

  console.log(`Found ${decks.length} decks. Starting download...`)

  for (const deck of decks) {
    try {
      if (!deck.file_url) continue

      // Skip video URLs like YouTube
      if (deck.file_url.includes('youtube.com') || deck.file_url.includes('youtu.be') || deck.file_url.includes('vimeo.com')) {
        console.log(`Skipping video link: ${deck.file_url}`)
        continue
      }

      const team = Array.isArray(deck.teams) ? deck.teams[0] : deck.teams
      const teamName = team?.team_name || 'Unknown_Team'
      const sanitizedTeamName = teamName.replace(/[^a-z0-9]/gi, '_').toLowerCase()
      
      // Determine extension from URL or default to .pdf
      let extension = '.pdf'
      if (deck.file_url.toLowerCase().endsWith('.mp4')) extension = '.mp4'
      if (deck.file_url.toLowerCase().endsWith('.mov')) extension = '.mov'
      
      const filename = `${sanitizedTeamName}_${deck.version}_${deck.deck_id}${extension}`
      const filePath = path.join(downloadDir, filename)

      if (fs.existsSync(filePath) && fs.statSync(filePath).size > 0) {
        console.log(`Skipping (already exists): ${filename}`)
        continue
      }

      console.log(`Downloading: ${filename}...`)
      
      const response = await fetch(await downloadUrl(deck.file_url))
      
      if (!response.ok) {
        throw new Error(`Failed to fetch ${deck.file_url}: ${response.statusText}`)
      }

      const buffer = await response.arrayBuffer()
      fs.writeFileSync(filePath, Buffer.from(buffer))
      
      console.log(`Successfully downloaded: ${filename} (${buffer.byteLength} bytes)`)
    } catch (err) {
      console.error(`Failed to download deck ${deck.deck_id}:`, err.message)
    }
  }

  console.log('\nAll downloads completed!')
}

downloadDecks().catch(console.error)
