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
  const tempFile = join(tempDir, `${downloadId}.mp4`)

  try {
    // Ensure temp directory exists
    if (!existsSync(tempDir)) {
      await mkdir(tempDir, { recursive: true })
    }

    const { url, videoId, quality, itag } = await request.json()

    if (!videoId) {
      return NextResponse.json(
        { error: 'Invalid video ID' },
        { status: 400 }
      )
    }

    const videoUrl = url || `https://www.youtube.com/watch?v=${videoId}`

    let ytDlpCommand = `yt-dlp -f "${itag || 'best'}" -o "${tempFile}" "${videoUrl}"`

    // Download using yt-dlp
    await execAsync(ytDlpCommand, {
      maxBuffer: 1024 * 1024 * 10 // 10MB buffer
    })

    // Read the downloaded file
    const fileBuffer = await readFile(tempFile)

    // Get filename from yt-dlp
    const { stdout: infoJson } = await execAsync(`yt-dlp --dump-json "${videoUrl}"`)
    const info = JSON.parse(infoJson)
    const filename = `${info.title}.${itag === 'audio' ? 'm4a' : 'mp4'}`

    // Clean up temp file
    await unlink(tempFile).catch(() => {})

    // Determine content type
    const contentType = itag === 'audio' ? 'audio/mp4' : 'video/mp4'

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"`,
        'Content-Length': fileBuffer.length.toString(),
      },
    })
  } catch (error) {
    console.error('Proxy download failed:', error)

    // Clean up temp file on error
    await unlink(tempFile).catch(() => {})

    return NextResponse.json(
      { error: 'Download failed: ' + error.message },
      { status: 500 }
    )
  }
}
