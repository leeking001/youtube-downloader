import { NextResponse } from 'next/server'
import { exec } from 'child_process'
import { promisify } from 'util'

const execAsync = promisify(exec)

export async function POST(request) {
  try {
    const { url, videoId } = await request.json()

    if (!videoId) {
      return NextResponse.json(
        { error: 'Invalid video ID' },
        { status: 400 }
      )
    }

    const videoUrl = url || `https://www.youtube.com/watch?v=${videoId}`

    // Get video info using yt-dlp
    const { stdout: infoJson } = await execAsync(
      `yt-dlp --dump-json "${videoUrl}"`
    )
    const info = JSON.parse(infoJson)

    // Get available formats
    const formats = info.formats || []

    // Find highest resolution
    let maxHeight = 0
    for (const format of formats) {
      if (format.height && format.height > maxHeight) {
        maxHeight = format.height
      }
    }

    // Format duration
    const duration = info.duration
      ? `${Math.floor(info.duration / 60)}:${Math.floor(info.duration % 60).toString().padStart(2, '0')}`
      : 'Unknown'

    // Format view count
    const viewCount = info.view_count
      ? parseInt(info.view_count).toLocaleString()
      : 'Unknown'

    // Get best thumbnail
    const thumbnail = info.thumbnail || ''

    // Find available quality options
    const qualityOptions = []
    const seenHeights = new Set()

    for (const format of formats) {
      if (format.height && format.vcodec !== 'none' && !seenHeights.has(format.height)) {
        seenHeights.add(format.height)
        qualityOptions.push({
          height: format.height,
          ext: format.ext || 'mp4',
          filesize: format.filesize || format.filesize_approx || null
        })
      }
    }

    // Sort by height descending
    qualityOptions.sort((a, b) => b.height - a.height)

    return NextResponse.json({
      videoId: info.id,
      title: info.title,
      author: info.uploader || info.channel,
      thumbnail: thumbnail,
      duration: duration,
      viewCount: viewCount,
      maxQuality: maxHeight.toString(),
      qualityOptions: qualityOptions.slice(0, 5), // Top 5 qualities
    })
  } catch (error) {
    console.error('Failed to fetch video info:', error)
    return NextResponse.json(
      { error: 'Failed to fetch video info: ' + error.message },
      { status: 500 }
    )
  }
}
