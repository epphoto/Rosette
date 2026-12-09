import type { NextConfig } from 'next'
const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['pg', '@aws-sdk/client-s3', '@aws-sdk/lib-storage', '@aws-sdk/s3-request-presigner'],
  outputFileTracingIncludes: { '/*': ['./db/migrations/*.sql'] },
  async headers() {
    const base = [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
    ]
    // Everything stays out of search results except the public waiting list.
    return [
      { source: '/:path((?!waitlist$).*)', headers: [...base, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/waitlist', headers: base },
      // The sample studio is shown inside the homepage, so this site (and only this site) may frame it.
      { source: '/demo', headers: [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }, { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" }] },
    ]
  }
}
export default config
