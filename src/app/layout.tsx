import type { Metadata, Viewport } from 'next'

import { brand } from '@/brand'
import { rootPaletteCss } from '@/lib/colors'

import './globals.css'

export const metadata: Metadata = {
  title: {
    default: `${brand.name} \u2014 ${brand.tagline}`,
    template: `%s \u00B7 ${brand.name}`,
  },
  description: brand.description,
  applicationName: brand.name,
  metadataBase: new URL(brand.url),
  openGraph: {
    title: `${brand.name} \u2014 ${brand.tagline}`,
    description: brand.description,
    siteName: brand.name,
    locale: 'en_NG',
    type: 'website',
  },
}

export const viewport: Viewport = {
  themeColor: brand.colors.ink,
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG">
      <head>
        {/* Platform palette from brand.ts. A school's own colours are applied
            on its shell and win by sitting closer to the elements. */}
        <style dangerouslySetInnerHTML={{ __html: rootPaletteCss() }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
