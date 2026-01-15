import './globals.css'
import { Orbitron } from 'next/font/google'

const orbitron = Orbitron({
  subsets: ['latin'],
  variable: '--font-orbitron',
  weight: ['400', '700', '900'],
})

export const metadata = {
  title: 'YT Collector — Premium YouTube Video Downloader',
  description: 'Download YouTube videos in extraordinary quality. A refined experience for collectors who appreciate quality. No registration, no limits.',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  )
}
