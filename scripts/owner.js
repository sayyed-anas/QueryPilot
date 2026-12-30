import 'dotenv/config'
import { hash, credentials } from '../server/auth.js'
import { openDb } from '../server/db.js'
import { randomUUID, randomBytes } from 'node:crypto'
const password = randomBytes(18).toString('base64url')
const { email } = credentials.parse({ email: process.env.OWNER_EMAIL, password })
const db = await openDb()
try {
  const user = await db.one(
    "INSERT INTO qp_users(id,name,email,password,owner) VALUES ($1,'Workspace Owner',$2,$3,true) ON CONFLICT DO NOTHING RETURNING id",
    [randomUUID(), email, await hash(password)]
  )
  console.log(
    user
      ? 'Owner account created. Save this password now: ' + password
      : 'Address already registered. No account was changed.'
  )
} finally {
  await db.close()
}
