// Observation only: exact existing import-controller path and original bytes.
// Unknown leftovers are retained; this helper never removes import files.
import fs from 'node:fs/promises';
import path from 'node:path';
import { requireFixture, sha } from './arScavengerFixture.mjs';
export async function observeARImportFiles({ root, output, io = fs }) {
  const directory = path.join(root, 'routes/create/uploads/h5p-editor-imports');
  // The controller keeps its real repository path. Reject redirected ancestors
  // before observing or allowing any actual write at that path.
  for (const current of [root, path.join(root, 'routes'), path.join(root, 'routes/create'), path.join(root, 'routes/create/uploads'), directory]) {
    const stat = await io.lstat(current).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
    if (!stat) break;
    requireFixture(stat.isDirectory() && !stat.isSymbolicLink() && await io.realpath(current) === current, 'AR_UI_IMPORT_DIRECTORY_REDIRECT');
  }
  const names = async () => { try { return (await io.readdir(directory)).sort(); } catch (error) { if (error.code === 'ENOENT') return []; throw error; } };
  const baseline = await names(), tracked = new Map(), write = io.writeFile, unlink = io.unlink;
  io.writeFile = async function(file, bytes, ...options) {
    const absolute = typeof file === 'string' ? path.resolve(file) : '';
    if (path.dirname(absolute) !== directory || !/^[a-f0-9]{32}\.h5p$/u.test(path.basename(absolute))) return write.call(io, file, bytes, ...options);
    requireFixture(!baseline.includes(path.basename(absolute)) && !tracked.has(absolute)
      && !(await io.lstat(absolute).catch(error => { if (error.code === 'ENOENT') return null; throw error; })), 'AR_UI_IMPORT_FILE_COLLISION');
    const record = { basename: path.basename(absolute), sha256: sha(bytes), writeCompleted: false, unlinkCompleted: false }; tracked.set(absolute, record);
    const result = await write.call(io, file, bytes, ...options); record.writeCompleted = true; return result;
  };
  io.unlink = async function(file, ...options) { const result = await unlink.call(io, file, ...options);
    const record = typeof file === 'string' && tracked.get(path.resolve(file)); if (record) record.unlinkCompleted = true; return result; };
  return { restore() { io.writeFile = write; io.unlink = unlink; }, async verify() {
    const final = await names(), result = { baselineNameHashes: baseline.map(sha), finalNameHashes: final.map(sha), tracked: [...tracked.values()],
      baselineRestored: JSON.stringify(final) === JSON.stringify(baseline), ownImportFilesAbsent: (await Promise.all([...tracked.keys()].map(async file => {
        try { await io.lstat(file); return false; } catch (error) { if (error.code === 'ENOENT') return true; throw error; }
      }))).every(Boolean) };
    await write.call(io, path.join(output, 'import-file-proof.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
    requireFixture(result.baselineRestored && result.ownImportFilesAbsent && result.tracked.every(record => record.writeCompleted && record.unlinkCompleted), 'AR_UI_IMPORT_TEMP_UNCONFIRMED');
    return result;
  } };
}
