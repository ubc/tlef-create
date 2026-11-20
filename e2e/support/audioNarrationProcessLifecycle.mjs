import net from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);

// Numeric process identities only: no command lines, environment or credentials.
export function parseProcessRows(text) {
  return text.split('\n').flatMap(line => {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/u);
    return match ? [{ pid: Number(match[1]), ppid: Number(match[2]), state: match[3], started: match[4].replace(/\s+/gu, ' ') }] : [];
  });
}
export const processRows = async () => parseProcessRows((await exec('/bin/ps', ['-axo', 'pid=,ppid=,stat=,lstart='],
  { timeout: 5000, maxBuffer: 4 * 1024 * 1024 })).stdout);
const live = row => !row.state.startsWith('Z');
export function createProcessTracker({ rootPID, snapshot = processRows, kill = process.kill.bind(process) }) {
  const owned = new Map(); let rootSeen = false;
  async function scan() {
    const rows = await snapshot(), current = new Map(rows.map(row => [row.pid, row]));
    const root = current.get(rootPID);
    if (!rootSeen && root) { owned.set(rootPID, root.started); rootSeen = true; }
    const parents = new Set([...owned].filter(([pid, started]) => current.get(pid)?.started === started && live(current.get(pid))).map(([pid]) => pid));
    let changed = true;
    while (changed) {
      changed = false;
      for (const row of rows) if (parents.has(row.ppid) && !parents.has(row.pid) && live(row)
        && (!owned.has(row.pid) || owned.get(row.pid) === row.started)) {
        owned.set(row.pid, row.started); parents.add(row.pid); changed = true;
      }
    }
    return rows.filter(row => owned.get(row.pid) === row.started && live(row));
  }
  async function signalAll(signal) {
    const rows = await scan();
    // Children first. A reused PID with a different start time is never signaled.
    for (const row of rows.sort((a, b) => Number(a.pid === rootPID) - Number(b.pid === rootPID))) {
      try { kill(row.pid, signal); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    }
  }
  return { scan, signalAll, get rootSeen() { return rootSeen; }, get knownCount() { return owned.size; } };
}
export async function portClosed(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port });
    let done = false;
    const finish = result => { if (!done) { done = true; socket.destroy(); resolve(result); } };
    socket.setTimeout(1500, () => finish(false)); socket.once('connect', () => finish(false));
    socket.once('error', error => finish(error.code === 'ECONNREFUSED'));
  });
}
