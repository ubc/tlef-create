// Called only by the opt-in parent runner before Playwright can start Chrome.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { requireFixture, sha } from './arScavengerFixture.mjs';
export async function prepareARCamera({ storage, generated, signal }) {
  signal?.throwIfAborted();
  requireFixture(await fs.realpath(storage) === storage && (await fs.lstat(storage)).isDirectory(), 'AR_UI_CAMERA_DIRECTORY');
  for (const marker of generated.markers) await fs.writeFile(path.join(storage, `marker-${marker.index}.png`), Buffer.from(marker.bordered.split(',')[1], 'base64'), { flag: 'wx' });
  await fs.writeFile(path.join(storage, 'blank.png'), Buffer.from(generated.blank.split(',')[1], 'base64'), { flag: 'wx' });
  const sequence = [['blank.png', 2], ['marker-0.png', 5], ['blank.png', 2], ['marker-1.png', 16], ['blank.png', 2], ['marker-2.png', 16], ['blank.png', 2], ['marker-3.png', 5], ['blank.png', 2]];
  const concat = path.join(storage, 'sequence.txt'), camera = path.join(storage, 'camera.y4m');
  await fs.writeFile(concat, sequence.map(([name, seconds]) => `file '${path.join(storage, name)}'\nduration ${seconds}`).join('\n') + `\nfile '${path.join(storage, 'marker-3.png')}'\n`, { flag: 'wx' });
  signal?.throwIfAborted();
  const child = spawn('/usr/local/bin/ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concat,
    '-vf', 'scale=224:224,pad=320:240:(ow-iw)/2:(oh-ih)/2:white', '-r', '10', '-pix_fmt', 'yuv420p', '-f', 'yuv4mpegpipe', '-y', camera], { stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.resume(); const stop = () => child.kill('SIGKILL'), timer = setTimeout(stop, 30000); signal?.addEventListener('abort', stop, { once: true });
  try { await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', code => code === 0 ? resolve() : reject(Error('AR_UI_FFMPEG_FAILED'))); }); }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }
  signal?.throwIfAborted(); const stat = await fs.lstat(camera), bytes = await fs.readFile(camera);
  requireFixture(stat.isFile() && !stat.isSymbolicLink() && bytes.length > 60000000 && bytes.length < 100 * 1024 * 1024
    && /^YUV4MPEG2 W320 H240 F10:1 /u.test(bytes.subarray(0, 100).toString()), 'AR_UI_CAMERA_FILE');
  return { path: camera, bytes: bytes.length, sha256: sha(bytes), beforeChrome: true, ffmpegPID: child.pid, ffmpegExitCode: child.exitCode };
}
