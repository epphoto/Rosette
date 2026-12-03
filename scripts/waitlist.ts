// Prints the waiting list as CSV (newest last): npm run waitlist > waitlist.csv
import { query } from '../server/db.ts'
const rows = await query('SELECT email,role,source,created FROM waitlist ORDER BY created')
const cell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s }
console.log('email,shoots,source,joined')
for (const r of rows) console.log([r.email, r.role, r.source, new Date(Number(r.created)).toISOString()].map(cell).join(','))
console.error(rows.length + ' on the waiting list')
process.exit(0)
