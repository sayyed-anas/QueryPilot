import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import { fail } from './db.js'
const derive = promisify(scrypt)
const secret = () => randomBytes(32).toString('hex')
const digest = (value) => createHash('sha256').update(value).digest('hex')
export async function hash(password, salt = secret()) {
  return salt + '.' + (await derive(password, salt, 64)).toString('hex')
}
export const credentials = z.object({
  email: z.string().trim().toLowerCase().max(180).email(),
  password: z.string().min(10).max(128),
  name: z.string().trim().min(1).max(60).optional(),
})
const issue = async (db, res, user) => {
  const token = secret()
  await db.query('INSERT INTO qp_sessions(token,user_id) VALUES ($1,$2)', [digest(token), user])
  res.cookie('qp_session', token, {
    httpOnly: true,
    secure:
      process.env.COOKIE_SECURE === 'true' ||
      ['production', 'preview'].includes(process.env.VERCEL_ENV),
    sameSite: 'lax',
    maxAge: 30 * 86400000,
    path: '/',
  })
}
export function session(db) {
  return async (req, res, next) => {
    const raw = req.headers.cookie?.match(/(?:^|; )qp_session=([a-f0-9]{64})(?:;|$)/)?.[1]
    req.session = raw && digest(raw)
    if (raw)
      req.user = await db.one(
        'SELECT u.id,u.name,u.email,u.owner FROM qp_users u JOIN qp_sessions s ON s.user_id=u.id WHERE token=$1 AND expires>now()',
        [req.session]
      )
    if (!req.user) {
      if (req.path !== '/bootstrap')
        throw fail('Session expired. Reload to open a new workspace.', 401)
      req.user = await db.one(
        'INSERT INTO qp_users(id) VALUES ($1) RETURNING id,name,email,owner',
        [randomUUID()]
      )
      await issue(db, res, req.user.id)
    }
    next()
  }
}
export function authRoutes(app, db) {
  app.post('/api/auth/:action', async (req, res) => {
    const action = req.params.action
    let user
    if (action === 'register') {
      if (req.user.email) throw fail('Already signed in.')
      const { email, name, password } = credentials.parse(req.body)
      if (email === process.env.OWNER_EMAIL?.toLowerCase())
        throw fail('That address is reserved for the server operator.')
      try {
        user = await db.one(
          'UPDATE qp_users SET email=$1,name=$2,password=$3 WHERE id=$4 AND email IS NULL RETURNING id',
          [email, name || email.split('@')[0], await hash(password), req.user.id]
        )
      } catch (err) {
        if (err.code === '23505') throw fail('This email is already in use.')
        throw err
      }
    } else if (action === 'login') {
      const { email, password } = credentials.parse(req.body)
      user = await db.one('SELECT id,password FROM qp_users WHERE email=$1', [email])
      const test = await hash(password, user?.password.split('.')[0])
      if (!user || !timingSafeEqual(Buffer.from(test), Buffer.from(user.password)))
        throw fail('Incorrect email or password.', 401)
    } else if (action !== 'logout') throw fail('Unknown action.')
    await db.query('DELETE FROM qp_sessions WHERE token=$1', [req.session])
    if (user) await issue(db, res, user.id)
    else res.clearCookie('qp_session')
    res.json({ ok: true })
  })
}
