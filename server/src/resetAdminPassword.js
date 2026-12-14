import readline from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { hashPassword } from './auth.js'
import { pool, query } from './db.js'

function readHidden(prompt) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Run this command in an interactive terminal so the password can be entered safely.')
  }

  return new Promise((resolve, reject) => {
    let value = ''
    stdout.write(prompt)
    stdin.setRawMode(true)
    stdin.resume()

    function finish(error) {
      stdin.removeListener('data', onData)
      stdin.setRawMode(false)
      stdout.write('\n')
      if (error) reject(error)
      else resolve(value)
    }

    function onData(buffer) {
      const key = buffer.toString('utf8')
      if (key === '\u0003') return finish(new Error('Password reset cancelled.'))
      if (key === '\r' || key === '\n') return finish()
      if (key === '\u0008' || key === '\u007f') {
        const characters = Array.from(value)
        if (characters.length) {
          characters.pop()
          value = characters.join('')
          stdout.write('\b \b')
        }
      } else if (!key.startsWith('\u001b')) {
        const printable = Array.from(key).filter((character) => character >= ' ' && character !== '\u007f')
        if (printable.length) {
          value += printable.join('')
          stdout.write('*'.repeat(printable.length))
        }
      }
    }

    stdin.on('data', onData)
  })
}

async function main() {
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
    throw new Error('Set AUTH_SECRET to at least 32 characters in the project root .env, then retry.')
  }

  const prompt = readline.createInterface({ input: stdin, output: stdout })
  const email = (await prompt.question('Admin email: ')).trim().toLowerCase()
  prompt.close()
  if (!email) throw new Error('Admin email is required.')

  const rows = await query(
    'SELECT id,email,role,is_active FROM users WHERE LOWER(email)=:email LIMIT 1',
    { email },
  )
  const admin = rows[0]
  if (!admin || admin.role !== 'admin' || !admin.is_active) {
    throw new Error('No active administrator account matches that email.')
  }

  const password = await readHidden('New password (12 characters minimum): ')
  const confirmation = await readHidden('Confirm new password: ')
  if (password !== confirmation) throw new Error('Passwords do not match.')

  const passwordHash = await hashPassword(password)
  await query('UPDATE users SET password_hash=:passwordHash WHERE id=:id', {
    passwordHash,
    id: admin.id,
  })
  console.log(`Password updated for ${admin.email}. You can now sign in.`)
}

main()
  .catch((error) => {
    console.error('Admin password reset failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })
