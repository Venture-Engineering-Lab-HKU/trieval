'use client'

// The single-threaded @ffmpeg/core build used here does not require
// SharedArrayBuffer. Keeping creation routes out of cross-origin isolation also
// lets the browser render same-origin PDF previews inside their dialogs.

type ExtractionProgress = {
  phase: 'loading' | 'extracting' | 'done'
  ratio: number // 0–1
}

type ExtractionOptions = {
  onProgress?: (progress: ExtractionProgress) => void
  audioBitrate?: number // kbps, default 64
}

let ffmpegInstance: import('@ffmpeg/ffmpeg').FFmpeg | null = null

async function getFFmpeg(onProgress?: ExtractionOptions['onProgress']): Promise<import('@ffmpeg/ffmpeg').FFmpeg> {
  if (ffmpegInstance) return ffmpegInstance

  onProgress?.({ phase: 'loading', ratio: 0 })

  const { FFmpeg } = await import('@ffmpeg/ffmpeg')
  const { toBlobURL } = await import('@ffmpeg/util')

  const baseUrl = 'https://unpkg.com/@ffmpeg/core@0.12.9/dist/esm'
  const ffmpeg = new FFmpeg()

  ffmpeg.on('progress', ({ progress }) => {
    onProgress?.({ phase: 'extracting', ratio: progress })
  })

  await ffmpeg.load({
    coreURL: await toBlobURL(`${baseUrl}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${baseUrl}/ffmpeg-core.wasm`, 'application/wasm'),
  })

  ffmpegInstance = ffmpeg
  return ffmpeg
}

/**
 * Extracts the audio track from a video File in the browser using ffmpeg.wasm.
 * Returns an MP3 Blob at the specified bitrate (default 64 kbps).
 *
 * A 3-minute pitch at 64 kbps ≈ 1.4 MB — well within Whisper's 25 MB limit.
 *
 * Uses the single-threaded core so it can run without COOP/COEP headers.
 */
export async function extractAudioFromVideo(videoFile: File, opts: ExtractionOptions = {}): Promise<Blob> {
  const bitrate = opts.audioBitrate ?? 64
  const ffmpeg = await getFFmpeg(opts.onProgress)

  const { fetchFile } = await import('@ffmpeg/util')

  const inputName = 'input_video'
  const outputName = 'output_audio.mp3'

  opts.onProgress?.({ phase: 'extracting', ratio: 0 })

  await ffmpeg.writeFile(inputName, await fetchFile(videoFile))

  await ffmpeg.exec([
    '-i', inputName,
    '-vn',                     // drop video stream
    '-ar', '16000',            // 16 kHz sample rate (optimal for Whisper)
    '-ac', '1',                // mono
    '-b:a', `${bitrate}k`,
    '-f', 'mp3',
    outputName,
  ])

  const data = await ffmpeg.readFile(outputName)
  // readFile returns Uint8Array or string; copy into a plain ArrayBuffer to satisfy Blob
  const bytes = typeof data === 'string'
    ? new TextEncoder().encode(data)
    : new Uint8Array(data.buffer.slice(0) as ArrayBuffer)

  // Clean up in-memory FS
  await ffmpeg.deleteFile(inputName)
  await ffmpeg.deleteFile(outputName)

  opts.onProgress?.({ phase: 'done', ratio: 1 })

  return new Blob([bytes], { type: 'audio/mpeg' })
}

/**
 * Returns an estimate of the extracted audio file size in MB
 * based on the video duration and bitrate.
 */
export function estimateAudioSizeMb(durationSeconds: number, bitrateKbps = 64): number {
  return (bitrateKbps * durationSeconds) / (8 * 1024)
}
