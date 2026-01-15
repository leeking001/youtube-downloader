'use client'

import { useState, useEffect, useRef } from 'react'

// Color constants
const colors = {
  dark: {
    bg: '#1a1a1e',
    surface: '#25252a',
    surfaceHover: '#2d2d33',
    border: '#3f3f46',
    text: '#f4f4f5',
    textMuted: '#d4d4d8',
    accent: '#ff3d00',
    accentHover: '#ff5722'
  },
  light: {
    bg: '#faf9f7',
    surface: '#ffffff',
    surfaceHover: '#f5f5f4',
    border: '#e4e4e7',
    text: '#1a1a1a',
    textMuted: '#737373',
    accent: '#ff3d00',
    accentHover: '#e63900'
  }
}

// Translations
const translations = {
  en: {
    title: 'YouTube Video Downloader',
    subtitle: 'Download videos in highest quality for free',
    placeholder: 'Paste YouTube URL here...',
    download: 'Download',
    processing: 'Processing...',
    try: 'Try:',
    videoFound: 'Video Found',
    maxQuality: 'Max Quality',
    downloadNow: 'Download Video',
    downloading: 'Downloading...',
    features: {
      fast: 'Best Quality',
      quality: 'Merged Audio',
      privacy: 'Privacy First'
    },
    error: 'Error',
    footer: 'For personal use only',
    searchAnother: 'Download Another Video',
    stages: {
      preparing: 'Preparing...',
      downloading_video: 'Downloading Video',
      downloading_audio: 'Downloading Audio',
      merging: 'Merging Video & Audio',
      complete: 'Complete!'
    },
    progress: {
      downloading: 'Downloading video...',
      merging: 'Merging audio and video...',
      complete: 'Complete!',
      preparing: 'Preparing download...'
    }
  },
  zh: {
    title: 'YouTube 视频下载器',
    subtitle: '免费下载最高画质视频',
    placeholder: '在此粘贴 YouTube 链接...',
    download: '下载',
    processing: '处理中...',
    try: '试试:',
    videoFound: '找到视频',
    maxQuality: '最高画质',
    downloadNow: '下载视频',
    downloading: '下载中...',
    features: {
      fast: '最高画质',
      quality: '音视频合并',
      privacy: '隐私优先'
    },
    error: '错误',
    footer: '仅供个人使用',
    searchAnother: '下载其他视频',
    stages: {
      preparing: '准备中...',
      downloading_video: '下载视频',
      downloading_audio: '下载音频',
      merging: '合并音视频',
      complete: '完成！'
    },
    progress: {
      downloading: '正在下载视频...',
      merging: '正在合并音视频...',
      complete: '完成！',
      preparing: '准备下载...'
    }
  }
}

export default function Home() {
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [videoInfo, setVideoInfo] = useState(null)
  const [error, setError] = useState('')
  const [lang, setLang] = useState('en')
  const [theme, setTheme] = useState('dark')
  const [progress, setProgress] = useState({
    status: '',
    progress: 0,
    stage: 'preparing',
    stageProgress: { video: 0, audio: 0, merge: 0 },
    speed: '',
    eta: '',
    downloaded: '',
    total: ''
  })
  const [progressDetails, setProgressDetails] = useState([])

  const t = translations[lang]
  const c = colors[theme]
  const eventSourceRef = useRef(null)

  // Apply theme to body
  useEffect(() => {
    if (theme === 'light') {
      document.body.classList.add('light-theme')
    } else {
      document.body.classList.remove('light-theme')
    }
  }, [theme])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
      }
    }
  }, [])

  const getVideoId = (url) => {
    const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/
    const match = url.match(regex)
    return match ? match[1] : null
  }

  const fetchVideoInfo = async () => {
    const videoId = getVideoId(url)
    if (!videoId) {
      setError(lang === 'en' ? 'Please enter a valid YouTube URL' : '请输入有效的 YouTube 链接')
      return
    }

    setLoading(true)
    setError('')
    setVideoInfo(null)

    try {
      const response = await fetch('/api/video-info', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url, videoId }),
      })

      if (!response.ok) {
        throw new Error('Failed to fetch video information')
      }

      const data = await response.json()
      setVideoInfo(data)
    } catch (err) {
      setError(lang === 'en' ? 'Failed to fetch video information. Please try again.' : '获取视频信息失败，请重试。')
    } finally {
      setLoading(false)
    }
  }

  const downloadVideo = async () => {
    if (!videoInfo) return

    setDownloading(true)
    setError('')
    setProgress({
      status: 'starting',
      progress: 0,
      stage: 'preparing',
      stageProgress: { video: 0, audio: 0, merge: 0 },
      speed: '',
      eta: '',
      downloaded: '',
      total: ''
    })
    setProgressDetails([])

    const clientStartTime = Date.now()
    console.log('[Frontend] Starting download process at', new Date().toISOString())

    try {
      const fetchStartTime = Date.now()
      const response = await fetch('/api/download-with-progress', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url,
          videoId: videoInfo.videoId,
          videoTitle: videoInfo.title,
        }),
      })
      console.log('[Frontend] Fetch request initiated:', Date.now() - fetchStartTime, 'ms')

      if (!response.ok) {
        throw new Error('Download failed')
      }

      // Handle Server-Sent Events
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      let firstProgressTime = null
      let downloadStartTime = null
      let mergeStartTime = null
      let completeTime = null
      let lastProgressUpdate = Date.now()

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6))

              if (!firstProgressTime && data.progress > 0) {
                firstProgressTime = Date.now()
                console.log('[Frontend] First progress received:', firstProgressTime - clientStartTime, 'ms')
              }

              if (data.status === 'downloading' && !downloadStartTime) {
                downloadStartTime = Date.now()
                console.log('[Frontend] Download started:', downloadStartTime - clientStartTime, 'ms')
              }

              if (data.status === 'merging' && !mergeStartTime) {
                mergeStartTime = Date.now()
                console.log('[Frontend] Merge started:', mergeStartTime - clientStartTime, 'ms')
              }

              setProgress(data)

              // Add progress details periodically
              const now = Date.now()
              if (now - lastProgressUpdate > 500 || data.progress % 10 === 0) {
                const detail = {
                  time: new Date().toLocaleTimeString(),
                  progress: data.progress,
                  status: data.status,
                  speed: data.speed
                }
                setProgressDetails(prev => {
                  const newDetails = [...prev, detail].slice(-10) // Keep last 10 updates
                  return newDetails
                })
                lastProgressUpdate = now
              }

              // If complete, trigger download
              if (data.status === 'complete' && data.downloadId) {
                completeTime = Date.now()
                console.log('[Frontend] Download complete:', completeTime - clientStartTime, 'ms')
                console.log('[Frontend] Timeline breakdown:')
                console.log('  - To first progress:', firstProgressTime ? firstProgressTime - clientStartTime : 'N/A')
                console.log('  - To download start:', downloadStartTime ? downloadStartTime - clientStartTime : 'N/A')
                console.log('  - Download to merge:', mergeStartTime && downloadStartTime ? mergeStartTime - downloadStartTime : 'N/A')
                console.log('  - Merge to complete:', completeTime && mergeStartTime ? completeTime - mergeStartTime : 'N/A')

                // Trigger file download
                const fileFetchStart = Date.now()
                const downloadUrl = `/api/download-file?id=${data.downloadId}&filename=${encodeURIComponent(data.filename)}`
                const a = document.createElement('a')
                a.href = downloadUrl
                a.download = data.filename
                document.body.appendChild(a)
                a.click()
                document.body.removeChild(a)
                console.log('[Frontend] File download triggered:', Date.now() - fileFetchStart, 'ms')

                setTimeout(() => {
                  setDownloading(false)
                  setProgress({
                    status: '',
                    progress: 0,
                    stage: 'preparing',
                    stageProgress: { video: 0, audio: 0, merge: 0 },
                    speed: '',
                    eta: '',
                    downloaded: '',
                    total: ''
                  })
                  setProgressDetails([])
                }, 2000)
              }

              // Handle error
              if (data.status === 'error') {
                throw new Error(data.error || 'Download failed')
              }
            } catch (e) {
              console.error('Failed to parse progress:', e)
            }
          }
        }
      }

      setError('')
    } catch (err) {
      console.error('[Frontend] Error:', err)
      setError(lang === 'en' ? 'Download failed. Please try again.' : '下载失败，请重试。')
      setDownloading(false)
      setProgress({
        status: '',
        progress: 0,
        stage: 'preparing',
        stageProgress: { video: 0, audio: 0, merge: 0 },
        speed: '',
        eta: '',
        downloaded: '',
        total: ''
      })
      setProgressDetails([])
    }
  }

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark')
  }

  const toggleLang = () => {
    setLang(prev => prev === 'en' ? 'zh' : 'en')
  }

  const getProgressMessage = () => {
    if (progress.stage && t.stages[progress.stage]) {
      return t.stages[progress.stage]
    }
    if (progress.status === 'downloading') return t.progress.downloading
    if (progress.status === 'merging') return t.progress.merging
    if (progress.status === 'complete') return t.progress.complete
    if (progress.status === 'starting') return t.progress.preparing
    return ''
  }

  const getStageIcon = (stage) => {
    switch(stage) {
      case 'downloading_video': return '🎬'
      case 'downloading_audio': return '🎵'
      case 'merging': return '🔄'
      case 'complete': return '✅'
      default: return '⏳'
    }
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: c.bg }}>
      {/* Header */}
      <header className="flex-none border-b" style={{ borderColor: c.border }}>
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: c.accent }}>
              <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
              </svg>
            </div>
            <span className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)', color: c.text }}>{t.title}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleLang}
              className="px-4 py-2 rounded-lg text-sm font-medium transition-all hover:opacity-80"
              style={{ backgroundColor: c.surface, border: `1px solid ${c.border}`, color: c.text }}
            >
              {lang === 'en' ? '中文' : 'EN'}
            </button>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg transition-all hover:opacity-80"
              style={{ backgroundColor: c.surface, border: `1px solid ${c.border}`, color: c.text }}
            >
              {theme === 'dark' ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-auto">
        <div className="max-w-4xl mx-auto px-6 py-12">
          {!videoInfo ? (
            <>
              {/* Hero Section */}
              <div className="text-center mb-8 animate-fade-in-up stagger-1">
                <h1 className="text-4xl md:text-6xl font-bold mb-4" style={{ fontFamily: 'var(--font-display)', color: c.text }}>
                  {t.title}
                </h1>
                <p className="text-lg" style={{ color: c.textMuted }}>
                  {t.subtitle}
                </p>
              </div>

              {/* Input Section */}
              <div className="animate-fade-in-up stagger-2">
                <div className="rounded-2xl p-2 mb-6" style={{ backgroundColor: c.surface, border: `1px solid ${c.border}` }}>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      placeholder={t.placeholder}
                      className="flex-1 px-6 py-4 bg-transparent focus:outline-none"
                      style={{ color: c.text }}
                      onKeyPress={(e) => e.key === 'Enter' && fetchVideoInfo()}
                    />
                    <button
                      onClick={fetchVideoInfo}
                      disabled={loading || !url}
                      className="px-8 py-4 text-white font-semibold rounded-xl hover:opacity-90 disabled:cursor-not-allowed transition-all"
                      style={{ backgroundColor: c.accent, opacity: loading || !url ? 0.5 : 1 }}
                    >
                      {loading ? t.processing : t.download}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-sm mb-8">
                  {['https://youtu.be/', 'youtube.com/watch?v='].map((hint) => (
                    <button
                      key={hint}
                      onClick={() => !url && setUrl(hint)}
                      className="px-3 py-1.5 rounded-lg transition-all hover:opacity-80"
                      style={{ backgroundColor: c.surface, border: `1px solid ${c.border}`, color: c.textMuted }}
                    >
                      {hint}
                    </button>
                  ))}
                </div>
              </div>

              {/* Features */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-fade-in-up stagger-3">
                {[
                  { icon: '⚡', title: t.features.fast },
                  { icon: '✨', title: t.features.quality },
                  { icon: '🔒', title: t.features.privacy }
                ].map((feature, i) => (
                  <div
                    key={i}
                    className="p-6 rounded-xl transition-all hover:scale-105"
                    style={{ backgroundColor: c.surface, border: `1px solid ${c.border}` }}
                  >
                    <div className="text-3xl mb-3">{feature.icon}</div>
                    <h3 className="font-semibold" style={{ fontFamily: 'var(--font-display)', color: c.text }}>{feature.title}</h3>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="animate-fade-in-up">
              <div className="rounded-2xl overflow-hidden mb-6" style={{ backgroundColor: c.surface, border: `1px solid ${c.border}` }}>
                {/* Video Info */}
                <div className="p-6 border-b" style={{ borderColor: c.border }}>
                  <div className="flex gap-6">
                    <img
                      src={videoInfo.thumbnail}
                      alt={videoInfo.title}
                      className="w-48 h-28 object-cover rounded-xl flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold uppercase mb-2" style={{ color: c.accent }}>{t.videoFound}</p>
                      <h2 className="text-xl font-bold mb-2 truncate" style={{ fontFamily: 'var(--font-display)', color: c.text }}>
                        {videoInfo.title}
                      </h2>
                      <div className="flex items-center gap-4 text-sm" style={{ color: c.textMuted }}>
                        <span>{videoInfo.author}</span>
                        <span>•</span>
                        <span>{videoInfo.viewCount} views</span>
                        <span>•</span>
                        <span>{videoInfo.duration}</span>
                        <span>•</span>
                        <span className="font-semibold" style={{ color: c.accent }}>{videoInfo.maxQuality}p</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Progress Section */}
                <div className="p-8">
                  {!downloading ? (
                    <>
                      <div className="text-center mb-6">
                        <p className="text-sm font-semibold uppercase mb-2" style={{ color: c.textMuted }}>{t.maxQuality}</p>
                        <p className="text-5xl font-bold mb-4" style={{ fontFamily: 'var(--font-display)', color: c.text }}>
                          {videoInfo.maxQuality}p
                        </p>
                        <p className="text-sm" style={{ color: c.textMuted }}>
                          {lang === 'en' ? 'Video and audio merged' : '音视频已合并'}
                        </p>
                      </div>

                      <button
                        onClick={downloadVideo}
                        className="w-full px-8 py-5 text-white font-semibold rounded-2xl transition-all hover:scale-105"
                        style={{ backgroundColor: c.accent }}
                      >
                        <span className="flex items-center justify-center gap-3">
                          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                          {t.downloadNow}
                        </span>
                      </button>
                    </>
                  ) : (
                    /* Progress Display */
                    <div className="space-y-6">
                      {/* Progress Bar with Animation */}
                      <div className="space-y-4">
                        {/* Current Stage Indicator */}
                        <div className="flex items-center justify-center gap-2 p-3 rounded-lg" style={{ backgroundColor: c.surfaceHover }}>
                          <span className="text-2xl">{getStageIcon(progress.stage)}</span>
                          <span className="text-sm font-semibold" style={{ color: c.text }}>
                            {getProgressMessage()}
                          </span>
                        </div>

                        {/* Single Progress Bar */}
                        <div className="space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="text-xs font-semibold" style={{ color: c.textMuted }}>
                              {progress.stage === 'merging' ? t.stages.merging : t.progress.downloading}
                            </span>
                            <span className="text-xl font-bold" style={{ color: c.accent }}>
                              {progress.progress.toFixed(0)}%
                            </span>
                          </div>

                          <div className="relative h-4 rounded-full overflow-hidden" style={{ backgroundColor: c.surface }}>
                            <div
                              className="absolute left-0 top-0 h-full transition-all duration-300 ease-out"
                              style={{
                                width: `${progress.progress}%`,
                                backgroundColor: c.accent,
                                background: `linear-gradient(90deg, ${c.accent}, ${c.accentHover}, ${c.accent})`,
                                backgroundSize: '200% 100%',
                                animation: progress.progress < 100 ? 'progressShimmer 2s infinite' : 'none'
                              }}
                            />
                          </div>
                        </div>

                        {/* Enhanced Status Details */}
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div className="flex items-center gap-2 p-2 rounded-lg" style={{ backgroundColor: c.surfaceHover }}>
                            <span style={{ color: c.textMuted }}>⚡</span>
                            <span style={{ color: c.text }}>
                              {progress.speed || (lang === 'en' ? 'Calculating...' : '计算中...')}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 p-2 rounded-lg" style={{ backgroundColor: c.surfaceHover }}>
                            <span style={{ color: c.textMuted }}>⏱️</span>
                            <span style={{ color: c.text }}>
                              {progress.eta || (lang === 'en' ? 'Calculating...' : '计算中...')}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 p-2 rounded-lg" style={{ backgroundColor: c.surfaceHover }}>
                            <span style={{ color: c.textMuted }}>📊</span>
                            <span style={{ color: c.text }}>
                              {progress.downloaded && progress.total
                                ? `${progress.downloaded} / ${progress.total}`
                                : (progress.status === 'downloading'
                                  ? (lang === 'en' ? 'Downloading...' : '下载中...')
                                  : '--')
                              }
                            </span>
                          </div>
                          <div className="flex items-center gap-2 p-2 rounded-lg" style={{ backgroundColor: c.surfaceHover }}>
                            <span style={{ color: c.textMuted }}>💾</span>
                            <span style={{ color: c.text }}>{getStageIcon(progress.stage)} {getProgressMessage()}</span>
                          </div>
                        </div>
                      </div>

                      {/* Fun Animation Based on Status */}
                      <div className="flex justify-center py-4">
                        {progress.stage === 'downloading_video' && (
                          <div className="flex items-center gap-2">
                            <span className="text-4xl animate-pulse">🎬</span>
                          </div>
                        )}
                        {progress.stage === 'downloading_audio' && (
                          <div className="flex items-center gap-2">
                            <span className="text-4xl animate-pulse">🎵</span>
                          </div>
                        )}
                        {progress.stage === 'merging' && (
                          <div className="relative">
                            <div className="w-16 h-16 rounded-full border-4" style={{ borderColor: c.border }}>
                              <div
                                className="absolute top-0 left-0 w-full h-full rounded-full border-4 border-t-transparent animate-spin"
                                style={{
                                  borderColor: c.accent,
                                  borderTopColor: 'transparent'
                                }}
                              ></div>
                            </div>
                          </div>
                        )}
                        {progress.status === 'complete' && (
                          <div className="text-6xl animate-bounce">✅</div>
                        )}
                      </div>

                      {/* Completion Message */}
                      {progress.status === 'complete' && (
                        <div className="text-center py-4">
                          <p className="text-lg font-semibold" style={{ color: c.text }}>
                            {t.progress.complete}
                          </p>
                          <p className="text-sm" style={{ color: c.textMuted }}>
                            {lang === 'en' ? 'Download starting...' : '下载开始...'}
                          </p>
                        </div>
                      )}

                      {/* Helpful Tips */}
                      {progress.status === 'downloading' && progress.progress < 50 && (
                        <div className="text-center py-3 px-4 rounded-lg" style={{ backgroundColor: c.surfaceHover, border: `1px solid ${c.border}` }}>
                          <p className="text-xs" style={{ color: c.textMuted }}>
                            {lang === 'en' ? '💡 Tip: You can safely switch tabs while downloading' : '💡 提示：下载时您可以切换到其他标签页'}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* New Search Button */}
              <button
                onClick={() => {
                  setVideoInfo(null)
                  setUrl('')
                  setError('')
                  setProgress({
                    status: '',
                    progress: 0,
                    stage: 'preparing',
                    stageProgress: { video: 0, audio: 0, merge: 0 },
                    speed: '',
                    eta: '',
                    downloaded: '',
                    total: ''
                  })
                }}
                className="w-full px-6 py-3 font-semibold rounded-xl transition-all"
                style={{ backgroundColor: c.surface, border: `1px solid ${c.border}`, color: c.text }}
                disabled={downloading}
              >
                ← {t.searchAnother}
              </button>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="mb-6 p-4 rounded-xl animate-fade-in-up" style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#fca5a5' }}>
              <div className="flex items-start gap-3">
                <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <div className="flex-1">
                  <p className="font-semibold">{t.error}</p>
                  <p className="text-sm mt-1">{error}</p>
                </div>
                <button
                  onClick={() => setError('')}
                  className="flex-shrink-0 p-1 hover:bg-red-500/20 rounded-lg transition"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="flex-none border-t py-4" style={{ borderColor: c.border }}>
        <div className="max-w-7xl mx-auto px-6 text-center text-sm" style={{ color: c.textMuted }}>
          {t.footer}
        </div>
      </footer>

      <style jsx global>{`
        @keyframes progressShimmer {
          0% {
            background-position: 200% 0;
          }
          100% {
            background-position: -200% 0;
          }
        }

        @keyframes bounce {
          0%, 100% {
            transform: translateY(0);
          }
          50% {
            transform: translateY(-10px);
          }
        }

        .animate-bounce {
          animation: bounce 0.6s infinite;
        }
      `}</style>
    </div>
  )
}
