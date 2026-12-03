// Applies pending files in db/migrations to the hosted Postgres database.
// Connects with MIGRATION_DATABASE_URL: the database administrator connection.
// Keep that URL out of the web and worker services; they use DATABASE_URL (frameport_app).
import { migrationFiles, migrationTable, required } from '../server/db.ts'

const { default: pg } = await import('pg')
const client = new pg.Client({ connectionString: required('MIGRATION_DATABASE_URL'), ssl: { rejectUnauthorized: true } })
await client.connect()
try {
  await client.query('CREATE SCHEMA IF NOT EXISTS frameport')
  await client.query('SET search_path TO frameport')
  await client.query(migrationTable)
  const done = new Set((await client.query('SELECT version FROM schema_migrations')).rows.map(r => r.version))
  const pending = migrationFiles().filter(m => !done.has(m.version))
  for (const m of pending) {
    await client.query('BEGIN')
    try {
      await client.query(m.sql)
      await client.query('INSERT INTO schema_migrations (version,name,applied) VALUES ($1,$2,$3)', [m.version, m.name, Date.now()])
      await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA frameport TO frameport_app')
      await client.query('REVOKE ALL ON schema_migrations FROM frameport_app')
      await client.query('COMMIT')
      console.log('Applied ' + m.name)
    } catch (e) {
      await client.query('ROLLBACK')
      throw e
    }
  }
  console.log(pending.length ? `Done: ${pending.length} migration(s) applied.` : 'Database is up to date.')
} finally {
  await client.end()
}
