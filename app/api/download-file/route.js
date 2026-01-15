import { NextResponse } from 'next/server'
import { join } from 'path'
import { tmpdir } from 'os'
import { readFile, unlink } from 'fs/promises'
import { existsSync } from 'fs'

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const downloadId = searchParams.get('id')

  if (!downloadId) {
    return NextResponse.json(
      { error: 'Missing download ID' },
      { status: 400 }
    )
  }

  const tempDir = join(tmpdir(), 'youtube-downloader')
  const outputFile = join(tempDir, `${downloadId}.mp4`)

  try {
    // Check if file exists
    if (!existsSync(outputFile)) {
      return NextResponse.json(
        { error: 'File not found or expired' },
        { status: 404 }
      )
    }

    // Read the file
    const fileBuffer = await readFile(outputFile)

    // Get filename from query params or use default
    const filename = searchParams.get('filename') || 'video.mp4'

    // Clean up temp file after sending
    setTimeout(() => {
      unlink(outputFile).catch(() => {})
    }, 1000)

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
    return NextResponse.json(
      { error: 'Download failed: ' + error.message },
      { status: 500 }
    )
  }
}
