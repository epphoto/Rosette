import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { Pool, PoolClient } from 'pg'

export const cloud = process.env.APP_MODE === 'cloud' || (!process.env.APP_MODE && process.env.NODE_ENV === 'production')
export const dataDir = resolve(process.env.DATA_DIR || '.frameport')
if (process.env.APP_MODE && !['local','cloud'].includes(process.env.APP_MODE)) throw Error('Unknown APP_MODE')
export function required(key: string): string {
  const value = process.env[key]
  if (!value) throw Error('Missing environment variable ' + key)
  return value
}
// Schema changes live in db/migrations as numbered files (0001_initial.sql, 0002_….sql).
// Each file runs once, in order, and is recorded in schema_migrations.
export interface Migration { version: string; name: string; sql: string }
export function migrationFiles(): Migration[] {
  const dir = resolve('db/migrations')
  return readdirSync(dir).filter(f => /^\d{4}_[\w-]+\.sql$/.test(f)).sort()
    .map(f => ({ version: f.slice(0, 4), name: f, sql: readFileSync(resolve(dir, f), 'utf8') }))
}
export const migrationTable = 'CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, name TEXT NOT NULL, applied BIGINT NOT NULL)'
type Bind = string | number | null
export type Row = Record<string, any>
type Query = <T extends Row = Row>(sql: string, args?: Bind[]) => Promise<T[]>
let sqlite: DatabaseSync | undefined
let pgPool: Promise<Pool> | undefined
async function pool() {
  // Verified TLS: the usual public roots plus Supabase's own CA (see supabase-ca.ts).
  pgPool ??= Promise.all([import('pg'), import('node:tls'), import('./supabase-ca.ts')]).then(([{ Pool }, tls, { SUPABASE_CA }]) => new Pool({ connectionString: required('DATABASE_URL'),
    max: 5, options: '-c search_path=frameport', ssl: { rejectUnauthorized: true, ca: [...tls.rootCertificates, SUPABASE_CA] } }))
  return pgPool
}
let localInit: Promise<DatabaseSync> | undefined
function local() {
  return localInit ??= import('node:sqlite').then(({ DatabaseSync }) => {
    mkdirSync(dataDir,{recursive:true,mode:0o700})
    sqlite = new DatabaseSync(resolve(dataDir,'studio.sqlite'))
    sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON')
    sqlite.exec(migrationTable)
    const done = new Set((sqlite.prepare('SELECT version FROM schema_migrations').all() as { version: string }[]).map(r => r.version))
    for (const m of migrationFiles()) {
      if (done.has(m.version)) continue
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        sqlite.exec(m.sql)
        sqlite.prepare('INSERT INTO schema_migrations (version,name,applied) VALUES (?,?,?)').run(m.version, m.name, Date.now())
        sqlite.exec('COMMIT')
      } catch (e) { sqlite.exec('ROLLBACK'); throw e }
    }
    return sqlite
  })
}
function pgQuery(conn: Pool | PoolClient): Query {
  return async (sql,args=[]) => {
    let index = 0
    return (await conn.query(sql.replace(/\?/g,()=>'$'+(++index)),args)).rows
  }
}
// Serialize local transactions and reads on the shared synchronous SQLite connection.
let tail = Promise.resolve()
async function locked<T>(job:()=>Promise<T>):Promise<T> {
  const previous=tail
  let release!:()=>void
  tail=new Promise<void>(resolve=>{release=resolve})
  await previous
  try { return await job() } finally { release() }
}
function localQuery(conn: DatabaseSync):Query {
  return async <T extends Row>(sql:string,args:Bind[]=[]) => conn.prepare(sql).all(...args) as T[]
}
export const query: Query = async <T extends Row=Row>(s:string,a:Bind[]=[]) => {
  if (cloud) return pgQuery(await pool())<T>(s,a)
  return locked(async()=>localQuery(await local())<T>(s,a))
}
export async function transaction<T>(body:(q:Query)=>Promise<T>):Promise<T> {
  if (!cloud) return locked(async()=>{
    const db=await local()
    db.exec('BEGIN IMMEDIATE')
    try { const value=await body(localQuery(db)); db.exec('COMMIT'); return value }
    catch(e){db.exec('ROLLBACK');throw e}
  })
  const conn=await (await pool()).connect()
  try { await conn.query('BEGIN'); const value=await body(pgQuery(conn)); await conn.query('COMMIT');return value }
  catch(e){await conn.query('ROLLBACK');throw e} finally{conn.release()}
}
