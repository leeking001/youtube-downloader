import { NextResponse } from 'next/server'
import { exec } from 'child_process'
import { promisify } from 'util'
import { join } from 'path'
import { tmpdir } from 'os'
import { readFile, unlink, mkdir } from 'fs/promises'
import { existsSync } from 'fs'

const execAsync = promisify(exec)

export async function POST(request) {
  const downloadId = Math.random().toString(36).substring(7)
  const tempDir = join(tmpdir(), 'youtube-downloader')
  const outputFile = join(tempDir, `${downloadId}.mp4`)

  try {
    // Ensure temp directory exists
    if (!existsSync(tempDir)) {
      await mkdir(tempDir, { recursive: true })
    }

    const { url, videoId } = await request.json()

    if (!videoId) {
      return NextResponse.json(
        { error: 'Invalid video ID' },
        { status: 400 }
      )
    }

    const videoUrl = url || `https://www.youtube.com/watch?v=${videoId}`

    // Download with better compatibility settings
    // Strategy: Prioritize quality by downloading best video + audio separately, then merge
    const command = `yt-dlp -f "bestvideo[ext=mp4][height<=?1080]+bestaudio[ext=m4a]/bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best" ` +
      `--merge-output-format mp4 ` +
      `--postprocessor-args "ffmpeg:-c:v libx264 -c:a aac -movflags +faststart" ` +
      `-o "${outputFile}" "${videoUrl}"`

    await execAsync(command, {
      maxBuffer: 1024 * 1024 * 10 // 10MB buffer
    })

    // Read the merged file
    const fileBuffer = await readFile(outputFile)

    // Get video title for filename
    const { stdout: infoJson } = await execAsync(`yt-dlp --dump-json "${videoUrl}"`)
    const info = JSON.parse(infoJson)
    const filename = `${info.title}.mp4`

    // Clean up temp file
    await unlink(outputFile).catch(() => {})

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"`,
        'Content-Length': fileBuffer.length.toString(),
      },
    })
  } catch (error) {
    console.error('Download failed:', error)

    // Clean up temp file on error
    await unlink(outputFile).catch(() => {})

    return NextResponse.json(
      { error: 'Download failed: ' + error.message },
      { status: 500 }
    )
  }
}
