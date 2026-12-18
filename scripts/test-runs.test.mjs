// Checks how test runs share the computer. Each test uses free ports of its own, so it never
// meets a real run, or these same tests in another worktree.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import net from 'node:net'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PORTS, shareComputer } from './test-runs.mjs'

const POLL_MS = 10
// Long enough that a run which should have gone ahead by now would have.
const SETTLE_MS = 200

async function listenOn(port, host = '127.0.0.1') {
  const server = net.createServer((socket) => socket.end('something else'))
  server.listen(port, host)
  await once(server, 'listening')
  return server
}

/** Made-up ports in the shape of PORTS: one for the turn, and three for each slot. */
async function freePorts(slotCount = 3) {
  const servers = await Promise.all(Array.from({ length: 1 + slotCount * 3 }, () => listenOn(0)))
  const [turn, ...rest] = servers.map((server) => server.address().port)
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))))
  const slots = Array.from({ length: slotCount }, (_, i) => {
    const [slot, api, web] = rest.slice(i * 3)
    return { slot, api, web }
  })
  return { turn, slots }
}

const serverPorts = ({ api, web }) => ({ api, web })

/** Says whether a promise has resolved yet. */
function watch(promise) {
  const watched = { done: false }
  promise.then(() => (watched.done = true))
  return watched
}

test('two runs at once get different ports', async () => {
  const ports = await freePorts()
  const [one, other] = await Promise.all([
    shareComputer(ports, POLL_MS).startBusy(),
    shareComputer(ports, POLL_MS).startBusy(),
  ])
  const used = [one.api, one.web, other.api, other.web]
  assert.equal(new Set(used).size, 4, `shared a port: ${used}`)
  one.release()
  other.release()
})

test('a slot can be used again once its run is done', async () => {
  const ports = await freePorts(1)
  const runs = shareComputer(ports, POLL_MS)
  const first = await runs.startBusy()
  await assert.rejects(runs.startBusy(), /Every test slot on this computer is taken/)
  first.release()
  await sleep(SETTLE_MS)
  const second = await runs.startBusy()
  assert.deepEqual(serverPorts(second), serverPorts(ports.slots[0]))
  second.release()
})

for (const [server, host] of [
  ['api', '127.0.0.1'],
  ['web', '127.0.0.1'],
  ['web', '::1'],
]) {
  test(`a slot is passed over when another program has its ${server} port on ${host}`, async () => {
    const ports = await freePorts()
    const stranger = await listenOn(ports.slots[0][server], host)
    const run = await shareComputer(ports, POLL_MS).startBusy()
    assert.deepEqual(serverPorts(run), serverPorts(ports.slots[1]))
    run.release()
    stranger.close()
  })
}

test('a run that crashes gives its slot back', async () => {
  const ports = await freePorts(1)
  const module = path.join(import.meta.dirname, 'test-runs.mjs')
  const code = `
    const { shareComputer } = await import(${JSON.stringify(module)})
    await shareComputer(${JSON.stringify(ports)}).startBusy()
    console.log('busy')
    setInterval(() => {}, 1000)`
  const crashing = spawn('node', ['--input-type=module', '-e', code], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await once(crashing.stdout, 'data')
  const runs = shareComputer(ports, POLL_MS)
  await assert.rejects(runs.startBusy(), /Every test slot/)
  crashing.kill('SIGKILL')
  await once(crashing, 'exit')
  const run = await runs.startBusy()
  run.release()
})

test('the speed tests wait until no other run is busy', async () => {
  const ports = await freePorts()
  const busy = await shareComputer(ports, POLL_MS).startBusy()
  let waits = 0
  const turn = shareComputer(ports, POLL_MS).startAlone(() => waits++)
  const watched = watch(turn)
  await sleep(SETTLE_MS)
  assert.equal(watched.done, false, 'started beside a busy run')
  assert.equal(waits, 1, 'says once that it is waiting')
  busy.release()
  const alone = await turn
  assert.ok(alone.api && alone.web)
  alone.release()
})

test('a run waits to get busy until the speed tests are done', async () => {
  const ports = await freePorts()
  const alone = await shareComputer(ports, POLL_MS).startAlone()
  let waits = 0
  const start = shareComputer(ports, POLL_MS).startBusy(() => waits++)
  const watched = watch(start)
  await sleep(SETTLE_MS)
  assert.equal(watched.done, false, 'got busy beside the speed tests')
  assert.equal(waits, 1, 'says once that it is waiting')
  alone.release()
  const run = await start
  run.release()
})

test('no run gets busy while the speed tests wait for their turn', async () => {
  // Otherwise two other worktrees, busy one after the other, could keep them waiting for good.
  const ports = await freePorts()
  const busy = await shareComputer(ports, POLL_MS).startBusy()
  const turn = shareComputer(ports, POLL_MS).startAlone()
  await sleep(SETTLE_MS)
  const next = shareComputer(ports, POLL_MS).startBusy()
  const watched = watch(next)
  await sleep(SETTLE_MS)
  assert.equal(watched.done, false, 'got busy ahead of the waiting speed tests')
  busy.release()
  const alone = await turn
  assert.equal(watched.done, false)
  alone.release()
  const run = await next
  run.release()
})

test("two runs' speed tests never overlap", async () => {
  const ports = await freePorts()
  let running = 0
  let most = 0
  await Promise.all(
    [1, 2, 3].map(async () => {
      const alone = await shareComputer(ports, POLL_MS).startAlone()
      most = Math.max(most, ++running)
      await sleep(50)
      running--
      alone.release()
    }),
  )
  assert.equal(most, 1)
})

test('the speed tests say so when another program has the port for their turn', async () => {
  const ports = await freePorts()
  const stranger = await listenOn(ports.turn)
  await assert.rejects(
    shareComputer(ports, POLL_MS).startAlone(),
    new RegExp(`Port ${ports.turn} is in use by another program`),
  )
  // A stranger on that port isn't the speed tests, so it holds nobody else up.
  const run = await shareComputer(ports, POLL_MS).startBusy()
  run.release()
  stranger.close()
})

test('every port is used for one thing, and none is one the app uses', () => {
  const all = [PORTS.turn, ...PORTS.slots.flatMap(({ slot, api, web }) => [slot, api, web])]
  assert.equal(new Set(all).size, all.length)
  assert.deepEqual(
    all.filter((port) => [5173, 8000].includes(port)),
    [],
  )
})
