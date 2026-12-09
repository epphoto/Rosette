// Pre-launch switch. With WAITLIST_ONLY=1 the deployed site is only the waiting list:
// every page except the privacy notice redirects to /waitlist (keeping ?ref= and utm_ tags) and server/api.ts refuses
// everything except joining the list. Unset it at launch to open the full app.
import { NextResponse, type NextRequest } from 'next/server'

const waitlistOnly = () => process.env.WAITLIST_ONLY === '1'
// The sample studio shown on the waiting list (and its sample client pages) reads only a static snapshot, never the API.
const open = new Set(['/waitlist', '/privacy', '/demo', '/g/sample', '/g/sample-wedding', '/i/sample-form'])

export function proxy(req: NextRequest) {
  if (!waitlistOnly() || open.has(req.nextUrl.pathname)) return NextResponse.next()
  const to = req.nextUrl.clone()
  to.pathname = '/waitlist'; to.hash = ''
  return NextResponse.redirect(to, 307)
}

// Pages only: API routes are guarded in server/api.ts (a proxy would buffer upload bodies),
// and static files (anything with an extension, plus Next's own assets) pass straight through.
export const config = { matcher: ['/((?!api/|_next/|.*\\.[\\w]+$).*)'] }
