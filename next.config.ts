import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // PGlite ships a WASM Postgres binary; it must not be bundled.
  serverExternalPackages: ['@electric-sql/pglite', 'drizzle-orm', 'better-auth'],
}

export default nextConfig
