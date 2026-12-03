import type { NextConfig } from 'next'
const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['pg', '@aws-sdk/client-s3', '@aws-sdk/lib-storage', '@aws-sdk/s3-request-presigner'],
  outputFileTracingIncludes: { '/*': ['./db/migrations/*.sql'] },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' }
    ] }]
  }
}
export default config
