import { mkdirSync, readFileSync } from 'node:fs'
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
type Bind = string | number | null
export type Row = Record<string, any>
type Query = <T extends Row = Row>(sql: string, args?: Bind[]) => Promise<T[]>
let sqlite: DatabaseSync | undefined
let pgPool: Promise<Pool> | undefined
async function pool() {
  pgPool ??= import('pg').then(({ Pool }) => new Pool({ connectionString: required('DATABASE_URL'),
    max: 5, options: '-c search_path=frameport', ssl: { rejectUnauthorized: true } }))
  return pgPool
}
let localInit: Promise<DatabaseSync> | undefined
function local() {
  return localInit ??= import('node:sqlite').then(({ DatabaseSync }) => {
    mkdirSync(dataDir,{recursive:true,mode:0o700})
    sqlite = new DatabaseSync(resolve(dataDir,'studio.sqlite'))
    sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON')
    sqlite.exec(readFileSync(resolve('db/schema.sql'),'utf8'))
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
