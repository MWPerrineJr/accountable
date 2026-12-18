// Lets the test runs on this computer share it, such as `npm run check` in two worktrees at once.
//
// While a run works on a step, it holds a slot by listening on the slot's port. The slot also
// gives it the ports for its own servers, so no two runs use the same ones. The operating system
// frees a port when its program ends, even in a crash, so there is nothing to set or clean up.
//
// The speed tests need a quiet computer, so they take a turn, by listening on the turn's port.
// They start once no other run holds a slot, and no run gets a new slot until they're done.
import net from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'

const MAX_RUNS = 16

/** Clear of the app's own ports, and of the ones operating systems hand out to programs. */
export const PORTS = {
  turn: 20000,
  slots: Array.from({ length: MAX_RUNS }, (_, i) => ({
    slot: 20001 + i,
    api: 20101 + i,
    web: 20201 + i,
  })),
}

const HOST = '127.0.0.1'
// What a run answers on its ports, which tells it apart from any other program.
const ANSWER = 'accountable test run'
// Only a program that isn't a test run takes a connection and then says nothing for this long.
const ANSWER_TIMEOUT_MS = 5_000

/** Listens on the port, or resolves null if it's taken. */
function listen(port, host = HOST) {
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      // A caller that gives up early resets the connection, which mustn't stop this run.
      socket.on('error', () => {})
      socket.end(ANSWER)
    })
    server.once('error', (error) => (error.code === 'EADDRINUSE' ? resolve(null) : reject(error)))
    server.listen(port, host, () => resolve(server))
  })
}

/** What the program on this port says, or null if there isn't one. */
function ask(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, HOST)
    let connected = false
    let answer = ''
    socket.setEncoding('utf8')
    socket.setTimeout(ANSWER_TIMEOUT_MS, () => socket.destroy())
    socket.on('connect', () => (connected = true))
    socket.on('data', (chunk) => (answer += chunk))
    socket.on('error', () => {})
    socket.on('close', () => resolve(connected ? answer : null))
  })
}

const isTestRun = async (port) => (await ask(port)) === ANSWER

/** Vite listens on localhost, which can be either address. */
async function isFree(port) {
  for (const host of [HOST, '::1']) {
    try {
      const server = await listen(port, host)
      if (!server) return false
      await new Promise((resolve) => server.close(resolve))
    } catch (error) {
      // A computer without IPv6 has no ::1, so nothing can be using the port there.
      if (error.code !== 'EADDRNOTAVAIL' && error.code !== 'EAFNOSUPPORT') throw error
    }
  }
  return true
}

function onlyOnce(callback) {
  let called = false
  return () => {
    if (!called) callback()
    called = true
  }
}

/** `ports` and `pollMs` are only for the tests, so they never meet a real run. */
export function shareComputer(ports = PORTS, pollMs = 250) {
  /** The first free slot whose servers' ports are free too. */
  async function claimSlot() {
    for (const { slot, api, web } of ports.slots) {
      const server = await listen(slot)
      if (!server) continue
      if ((await isFree(api)) && (await isFree(web))) {
        return { api, web, release: () => server.close() }
      }
      server.close()
    }
    throw new Error(
      'Every test slot on this computer is taken. Wait for another test run to finish, then try again.',
    )
  }

  /** Takes the speed tests' turn, waiting while another run has it. */
  async function takeTurn(waiting) {
    let wasStranger = false
    for (;;) {
      const turn = await listen(ports.turn)
      if (turn) return turn
      const answer = await ask(ports.turn)
      const isStranger = answer !== null && answer !== ANSWER
      // A run handing its turn back can drop a connection unanswered, as a stranger might. By
      // the next look that run is gone, and a stranger isn't.
      if (isStranger && wasStranger) {
        throw new Error(
          `Port ${ports.turn} is in use by another program, and the speed tests need it.`,
        )
      }
      wasStranger = isStranger
      if (!isStranger) waiting()
      await sleep(pollMs)
    }
  }

  async function someoneIsBusy() {
    return (await Promise.all(ports.slots.map(({ slot }) => isTestRun(slot)))).some(Boolean)
  }

  return {
    /**
     * Holds a slot for a step that can run beside other runs. Waits first if the speed tests
     * have their turn, and calls onWait once if so. Resolves with the servers' ports and
     * `release`, which gives the slot back.
     */
    async startBusy(onWait = () => {}) {
      const waiting = onlyOnce(onWait)
      for (;;) {
        // The slot first, then the look at the turn, so a run taking its turn at the same
        // moment sees this one.
        const run = await claimSlot()
        if (!(await isTestRun(ports.turn))) return run
        run.release()
        waiting()
        while (await isTestRun(ports.turn)) await sleep(pollMs)
      }
    },

    /** Holds the turn and a slot, once no other run is busy. Otherwise the same as startBusy. */
    async startAlone(onWait = () => {}) {
      const waiting = onlyOnce(onWait)
      const turn = await takeTurn(waiting)
      while (await someoneIsBusy()) {
        waiting()
        await sleep(pollMs)
      }
      const run = await claimSlot()
      return {
        ...run,
        release() {
          run.release()
          turn.close()
        },
      }
    },
  }
}
