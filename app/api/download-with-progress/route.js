import { NextResponse } from 'next/server'
import { exec } from 'child_process'
import { promisify } from 'util'
import { join } from 'path'
import { tmpdir } from 'os'
import { readFile, unlink, mkdir, stat } from 'fs/promises'
import { existsSync } from 'fs'

const execAsync = promisify(exec)

export async function POST(request) {
  const { url, videoId, videoTitle } = await request.json()

  if (!videoId) {
    return NextResponse.json(
      { error: 'Invalid video ID' },
      { status: 400 }
    )
  }

  // Create a readable stream for Server-Sent Events
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const { spawn } = await import('child_process')

      const startTime = Date.now()
      console.log(`[${new Date().toISOString()}] Starting download process for videoId: ${videoId}`)

      const videoUrl = url || `https://www.youtube.com/watch?v=${videoId}`
      const downloadId = Math.random().toString(36).substring(7)
      const tempDir = join(tmpdir(), 'youtube-downloader')
      const outputFile = join(tempDir, `${downloadId}.mp4`)

      // Use provided filename or fetch it
      let filename = 'video.mp4'
      if (videoTitle) {
        filename = `${videoTitle}.mp4`
        console.log(`[${new Date().toISOString()}] Using provided filename: ${filename}`)
      }

      // Ensure temp directory exists
      const dirStartTime = Date.now()
      if (!existsSync(tempDir)) {
        await mkdir(tempDir, { recursive: true })
      }
      console.log(`[${new Date().toISOString()}] Directory setup: ${Date.now() - dirStartTime}ms`)

      // Download command with progress hooks
      // Strategy: Prioritize quality by downloading best video + audio separately, then merge
      const spawnStartTime = Date.now()
      const ytDlp = spawn('yt-dlp', [
        '-f', 'bestvideo[ext=mp4][height<=?1080]+bestaudio[ext=m4a]/bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best',
        '--merge-output-format', 'mp4',
        '--postprocessor-args', 'ffmpeg:-c:v libx264 -c:a aac -movflags +faststart',
        '--newline',
        '--progress',
        '-o', outputFile,
        videoUrl
      ])
      console.log(`[${new Date().toISOString()}] Spawned yt-dlp: ${Date.now() - spawnStartTime}ms`)

      let progressData = {
        status: 'starting',
        stage: 'preparing', // preparing, downloading_video, downloading_audio, merging
        progress: 0,
        stageProgress: {
          video: 0,
          audio: 0,
          merge: 0
        },
        speed: '',
        eta: '',
        size: '',
        downloaded: '',
        total: ''
      }

      let downloadStartTime = null
      let mergeStartTime = null
      let currentStage = 'preparing'

      ytDlp.stdout.on('data', (data) => {
        const output = data.toString()

        // Parse yt-dlp progress output with detailed stages
        const downloadMatch = output.match(/\[download\]\s+(\d+\.?\d*)%/)
        const mergeMatch = output.match(/\[merge\]\s+(\d+\.?\d*)%/)
        const ffmpegMatch = output.match(/\[ffmpeg\]\s+(.*?)(\d+\.?\d*)%/)
        const sizeMatch = output.match(/(\d+\.?\d*[KMG]iB)\s+at\s+(\d+\.?\d*[KMG]iB\/s)/)
        const etaMatch = output.match(/ETA\s+(\d+:\d+)/)
        const downloadedMatch = output.match(/(\d+\.?\d*[KMG]iB)\s+of\s+(\d+\.?\d*[KMG]iB)/)

        // Check for ffmpeg/merge operations first
        if (output.includes('[ffmpeg]') || output.includes('Merging') || output.includes('concat')) {
          currentStage = 'merging'
          progressData.stage = 'merging'
          if (!mergeStartTime) {
            mergeStartTime = Date.now()
            console.log(`[${new Date().toISOString()}] Stage: Merging video and audio`)
          }
        }

        if (downloadMatch) {
          if (!downloadStartTime) {
            downloadStartTime = Date.now()
            console.log(`[${new Date().toISOString()}] Download started: ${Date.now() - startTime}ms from start`)
          }

          const progressValue = parseFloat(downloadMatch[1])

          // If still in preparing stage, set to downloading_video
          if (currentStage === 'preparing') {
            currentStage = 'downloading'
            progressData.stage = 'downloading_video'
            console.log(`[${new Date().toISOString()}] Stage: Downloading`)
          }

          // Simple progress tracking
          progressData.progress = progressValue
          progressData.status = 'downloading'

          // Update stage progress
          if (progressData.stage === 'downloading_video') {
            progressData.stageProgress.video = progressValue
          }
        }

        if (mergeMatch) {
          if (!mergeStartTime) {
            mergeStartTime = Date.now()
            const downloadDuration = mergeStartTime - downloadStartTime
            console.log(`[${new Date().toISOString()}] Download completed, starting merge: ${downloadDuration}ms`)
          }
          progressData.status = 'merging'
          progressData.stage = 'merging'
          const progressValue = parseFloat(mergeMatch[1])
          progressData.stageProgress.merge = progressValue
          progressData.progress = progressValue
        }

        if (ffmpegMatch) {
          progressData.status = 'merging'
          progressData.stage = 'merging'
          const progressValue = parseFloat(ffmpegMatch[2])
          progressData.stageProgress.merge = progressValue
          progressData.progress = progressValue
        }

        if (sizeMatch) {
          progressData.speed = sizeMatch[2]
        }

        if (etaMatch) {
          progressData.eta = etaMatch[1]
        }

        if (downloadedMatch) {
          progressData.downloaded = downloadedMatch[1]
          progressData.total = downloadedMatch[2]
        }

        // Send progress update
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(progressData)}\n\n`)
        )
      })

      ytDlp.stderr.on('data', (data) => {
        // Parse progress from stderr too (yt-dlp sometimes outputs there)
        const output = data.toString()
        if (!output.includes('WARNING') && !output.includes('ETA')) {
          console.log('yt-dlp stderr:', output)
        }
      })

      ytDlp.on('close', async (code) => {
        const processEndTime = Date.now()
        console.log(`[${new Date().toISOString()}] yt-dlp process closed with code ${code}, total: ${processEndTime - startTime}ms`)

        try {
          if (code === 0) {
            progressData.status = 'complete'
            progressData.progress = 100
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(progressData)}\n\n`)
            )

            // Get filename if not provided
            if (!videoTitle) {
              const infoStartTime = Date.now()
              console.log(`[${new Date().toISOString()}] Fetching video info for filename...`)
              const infoBuffer = await execAsync(`yt-dlp --dump-json "${videoUrl}"`)
              const info = JSON.parse(infoBuffer.stdout)
              filename = `${info.title}.mp4`
              console.log(`[${new Date().toISOString()}] Video info fetched: ${Date.now() - infoStartTime}ms`)
            }

            // Send download URL instead of file data
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({
                ...progressData,
                downloadId: downloadId,
                filename: filename,
                mimeType: 'video/mp4'
              })}\n\n`)
            )

            console.log(`[${new Date().toISOString()}] Total download process: ${Date.now() - startTime}ms`)
            console.log(`[${new Date().toISOString()}] Breakdown - Setup: ${spawnStartTime - startTime}ms, Download: ${downloadStartTime ? (mergeStartTime || processEndTime) - downloadStartTime : 0}ms, Merge: ${mergeStartTime ? processEndTime - mergeStartTime : 0}ms`)
          } else {
            progressData.status = 'error'
            progressData.error = `Download failed with code ${code}`
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(progressData)}\n\n`)
            )
          }
        } catch (error) {
          console.error('Error processing download:', error)
          progressData.status = 'error'
          progressData.error = error.message
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(progressData)}\n\n`)
          )
        } finally {
          controller.close()
        }
      })

      ytDlp.on('error', (error) => {
        console.error('yt-dlp error:', error)
        progressData.status = 'error'
        progressData.error = error.message
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(progressData)}\n\n`)
        )
        controller.close()
      })
    },
  })

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  })
}
