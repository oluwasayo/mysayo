import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const dockerEnv = () => {
  if (process.env.DOCKER_HOST) {
    return process.env
  }
  const colima = `${process.env.HOME}/.colima/default/docker.sock`
  if (existsSync(colima)) {
    return { ...process.env, DOCKER_HOST: `unix://${colima}` }
  }
  return process.env
}

const docker = async (args: string[]) => {
  const { stdout } = await execFileAsync('docker', args, {
    env: dockerEnv(),
  })
  return stdout.trim()
}

export const startPostgresContainer = async () => {
  const name = `mysayo-orchestrator-${process.pid}`
  await docker(['rm', '-f', name]).catch(() => undefined)
  await docker([
    'run',
    '-d',
    '--name',
    name,
    '-e',
    'POSTGRES_PASSWORD=postgres',
    '-e',
    'POSTGRES_DB=orchestrator',
    '-p',
    '127.0.0.1::5432',
    'postgres:16-alpine',
  ])

  let ready = 0
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      await docker(['exec', name, 'pg_isready', '-U', 'postgres'])
      ready += 1
      if (ready >= 4) {
        break
      }
    } catch {
      ready = 0
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  if (ready < 4) {
    throw new Error('postgres container did not become ready')
  }

  const mapped = await docker(['port', name, '5432/tcp'])
  const port = mapped.split(':').at(-1)
  if (!port) {
    throw new Error(`could not read mapped port from ${mapped}`)
  }

  return {
    connectionString: `postgres://postgres:postgres@127.0.0.1:${port}/orchestrator`,
    stop: async () => {
      await docker(['rm', '-f', name])
    },
  }
}
