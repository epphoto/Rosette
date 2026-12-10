// Private beta rules, both set from the environment so the beta can change without a deploy of new code.
//
// BETA_EMAILS: the invited testers, separated by commas, spaces or new lines. When it is set, only these
// addresses can sign up, sign in or keep using a session; everyone else is pointed to the waiting list.
// Removing an address locks that tester out on their next request. Unset it at launch to open sign-up.
//
// STORAGE_LIMIT_GB: the most each studio can store, counting the files it uploads (originals) and uploads still in
// progress. The playback copies and previews Rosette makes don't count. Defaults to 50; set 0 for no limit.
import { fail } from './util.ts'

const list = () => new Set((process.env.BETA_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean))

export function requireInvited(email: unknown) {
  const invited = list()
  if (invited.size && !invited.has(String(email || '').trim().toLowerCase()))
    fail(403, 'Rosette is in a private beta for invited testers. Join the waiting list at onrosette.com to hear when it opens.')
}

const GB = 1024 ** 3
export function storageLimit() {
  const raw = process.env.STORAGE_LIMIT_GB
  const gb = raw === undefined || raw.trim() === '' ? 50 : Number(raw)
  return Number.isFinite(gb) && gb > 0 ? Math.round(gb * GB) : 0
}

// Same units as the studio's own byte labels (client/ui.ts bytes()), so "50 GB" here matches "50 GB" there.
export function sizeLabel(n: number) {
  const i = Math.max(0, Math.min(4, Math.floor(Math.log(Math.max(n, 1)) / Math.log(1024))))
  return (n / 1024 ** i).toLocaleString('en-US', { maximumFractionDigits: i ? 1 : 0 }) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][i]
}
