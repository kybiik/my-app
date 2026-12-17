import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const [command, path] = process.argv.slice(2)
if (!path || !['init', 'token'].includes(command)) {
  throw new Error('Використання: node taskflow-api/scripts/demo-token.mjs init|token <приватний файл PEM>')
}

if (command === 'init') {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  await writeFile(path, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 })
  console.log(publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'))
} else {
  const key = createPrivateKey(await readFile(path))
  if (createPublicKey(key).asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('Очікується ключ P-256.')
  const iat = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({ aud: 'taskflow-d1', iat, exp: iat + 3600 })).toString('base64url')
  const signature = sign('sha256', Buffer.from(payload), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')
  console.log(`${payload}.${signature}`)
}
