import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { generate, day } from './demo.js'
export const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status, public: true })
function applicationPool(url) {
  const pool = new pg.Pool({
    connectionString: url,
    max: 5,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 5000,
    allowExitOnIdle: true,
    application_name: 'QueryPilot',
    query_timeout: 18000,
  })
  pool.on('error', (err) => console.warn('Idle PostgreSQL connection closed', err.code))
  return pool
}
export async function openDb(url = process.env.DATABASE_URL, path = '.querypilot') {
  let client
  if (url) client = applicationPool(url)
  else {
    const { PGlite } = await import('@electric-sql/pglite')
    const { vector } = await import('@electric-sql/pglite/vector')
    client = new PGlite(path, { extensions: { vector } })
    await client.waitReady
  }
  const query = (sql, values = []) => client.query(sql, values)
  const one = async (...a) => (await query(...a)).rows[0]
  async function transaction(work, readOnly = false) {
    if (!url)
      return client.transaction(async (tx) => {
        if (readOnly) await tx.query('SET TRANSACTION READ ONLY')
        return work(tx)
      })
    const c = await client.connect()
    try {
      await c.query(readOnly ? 'BEGIN READ ONLY' : 'BEGIN')
      await c.query("SET LOCAL statement_timeout = '8s'")
      const result = await work(c)
      await c.query('COMMIT')
      return result
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {})
      throw e
    } finally {
      c.release()
    }
  }
  try {
    const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
    await transaction(async (tx) => {
      if (url) {
        // Transaction-scoped locks also work through Neon's pooled connection.
        await tx.query('SELECT pg_advisory_xact_lock(147975, 1)')
        await tx.query(schema)
      } else await tx.exec(schema)
      await tx.query('DELETE FROM qp_sessions WHERE expires < now()')
      await tx.query(
        "DELETE FROM qp_users WHERE email IS NULL AND created_at < now() - interval '31 days' AND NOT EXISTS (SELECT 1 FROM qp_sessions WHERE user_id=qp_users.id)"
      )
      if ((await tx.query('SELECT 1 FROM qp_sales LIMIT 1')).rows.length) return
      const data = generate(day(1))
      for (let i = 0; i < data.length; i += 2000)
        await tx.query(
          `
        INSERT INTO qp_sales SELECT (v->>0)::int,(v->>1)::date,v->>2,v->>3,v->>4,v->>5,v->>6,
          (v->>7)::int,(v->>8)::numeric,(v->>9)::numeric
          FROM jsonb_array_elements($1::jsonb) v ON CONFLICT DO NOTHING`,
          [JSON.stringify(data.slice(i, i + 2000))]
        )
    })
  } catch (err) {
    if (url) await client.end().catch(() => {})
    else await client.close().catch(() => {})
    throw err
  }
  const read = (sql, params) => transaction((tx) => tx.query(sql, params), true)
  const close = async () => {
    if (url) await client.end()
    else await client.close()
  }
  return {
    query,
    one,
    transaction,
    read,
    close,
    storage: url ? 'PostgreSQL' : 'Embedded PostgreSQL',
  }
}
