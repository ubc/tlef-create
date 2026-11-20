// Pure QA archive check. No filesystem, environment or provider initialization.
import path from 'node:path';
import { createHash } from 'node:crypto';

const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const unescapeCSS = text => text.replace(/\\([0-9a-f]{1,6})(?:\r\n|[\t\n\r\f ])?|\\([^\n\r\f])/gi,
  (_match, hex, character) => {
    if (!hex) return character;
    const point = parseInt(hex, 16);
    assert(point > 0 && point <= 0x10ffff, 'ARCHIVE_CSS_ASSET_PATH_INVALID');
    return String.fromCodePoint(point);
  });

// Tokenize only resource-bearing CSS syntax; strings/comments elsewhere cannot
// invent URLs. The caller binds every parsed stylesheet to installed bytes.
function references(css) {
  const found = [];
  const stringAt = start => {
    const quote = css[start]; let cursor = start + 1, text = '';
    while (cursor < css.length) {
      const character = css[cursor++];
      if (character === quote) return { text, end: cursor };
      text += character;
      if (character === '\\' && cursor < css.length) text += css[cursor++];
    }
    assert(false, 'ARCHIVE_CSS_SYNTAX_INVALID');
  };
  for (let cursor = 0; cursor < css.length;) {
    if (css.startsWith('/*', cursor)) {
      const end = css.indexOf('*/', cursor + 2);
      assert(end >= 0, 'ARCHIVE_CSS_SYNTAX_INVALID'); cursor = end + 2; continue;
    }
    if (css[cursor] === '"' || css[cursor] === "'") { cursor = stringAt(cursor).end; continue; }
    const tail = css.slice(cursor);
    const imported = /^@import\s+(["'])/i.exec(tail);
    if (imported) {
      const value = stringAt(cursor + imported[0].length - 1); found.push(unescapeCSS(value.text)); cursor = value.end; continue;
    }
    const url = /^url\s*\(\s*/i.exec(tail);
    if (!url || cursor > 0 && /[\w-]/.test(css[cursor - 1])) { cursor++; continue; }
    cursor += url[0].length; let text = '';
    if (css[cursor] === '"' || css[cursor] === "'") {
      const value = stringAt(cursor); text = value.text; cursor = value.end;
      while (/\s/.test(css[cursor] || '') && cursor < css.length) cursor++;
    } else {
      while (cursor < css.length && css[cursor] !== ')') {
        const character = css[cursor++]; text += character;
        if (character === '\\' && cursor < css.length) text += css[cursor++];
      }
    }
    assert(css[cursor] === ')', 'ARCHIVE_CSS_SYNTAX_INVALID'); cursor++;
    found.push(unescapeCSS(text.trim()));
  }
  return found;
}

export function virtualTourCSSAssetPath(folder, cssPath, reference) {
  assert(typeof folder === 'string' && /^[A-Za-z0-9_.-]+-\d+\.\d+$/.test(folder), 'ARCHIVE_CSS_ASSET_PATH_INVALID');
  assert(typeof cssPath === 'string' && cssPath && !cssPath.startsWith('/') && !/[\\\u0000-\u001f\u007f]/.test(cssPath)
    && !/^[a-z][a-z0-9+.-]*:/i.test(cssPath)
    && !cssPath.split('/').some(segment => segment === '.' || segment === '..'), 'ARCHIVE_CSS_ASSET_PATH_INVALID');
  assert(typeof reference === 'string' && reference.length > 0 && !/[\\\u0000-\u001f\u007f]/.test(reference), 'ARCHIVE_CSS_ASSET_PATH_INVALID');
  if (/^data:/i.test(reference)) return null;
  assert(!reference.startsWith('/') && !/^[a-z][a-z0-9+.-]*:/i.test(reference), 'ARCHIVE_CSS_ASSET_PATH_INVALID');
  let localPath;
  try { localPath = decodeURIComponent(reference.split(/[?#]/, 1)[0]); }
  catch { assert(false, 'ARCHIVE_CSS_ASSET_PATH_INVALID'); }
  assert(!localPath.startsWith('/') && !/[\\\u0000-\u001f\u007f]/.test(localPath)
    && !/^[a-z][a-z0-9+.-]*:/i.test(localPath), 'ARCHIVE_CSS_ASSET_PATH_INVALID');
  // A fragment/query-only reference refers to this same hash-bound stylesheet.
  const resolved = localPath ? path.posix.normalize(path.posix.join(folder, path.posix.dirname(cssPath), localPath)) : `${folder}/${cssPath}`;
  assert(resolved.startsWith(`${folder}/`) && resolved.length > folder.length + 1, 'ARCHIVE_CSS_ASSET_PATH_INVALID');
  return resolved;
}

export function assertVirtualTourCSSAssetClosure({ folder, cssPath, cssBuffer, readArchiveFile, readCurrentFile }) {
  assert(typeof readArchiveFile === 'function' && typeof readCurrentFile === 'function', 'ARCHIVE_CSS_READERS_REQUIRED');
  const checked = new Set(), stylesheets = new Set(), cssAssetSHA256 = {};
  const check = (entryPath, provided) => {
    const archived = provided ?? readArchiveFile(entryPath), current = readCurrentFile(entryPath);
    assert(Buffer.isBuffer(archived) && archived.length > 0 && Buffer.isBuffer(current) && current.length > 0, 'ARCHIVE_CSS_ASSET_MISSING');
    assert(hash(archived) === hash(current), 'ARCHIVE_CSS_ASSET_BYTES_CHANGED');
    return archived;
  };
  // The descriptor path is already relative to the library, whereas resources
  // resolve relative to each CSS file (including any local @import stylesheet).
  const visit = (relativePath, provided) => {
    virtualTourCSSAssetPath(folder, relativePath, '#stylesheet');
    const entryPath = `${folder}/${relativePath}`, bytes = check(entryPath, provided);
    if (stylesheets.has(entryPath)) return;
    stylesheets.add(entryPath);
    for (const reference of references(bytes.toString('utf8'))) {
      const resource = virtualTourCSSAssetPath(folder, relativePath, reference);
      if (resource === null) continue;
      const resourceBytes = check(resource);
      checked.add(resource); cssAssetSHA256[resource] = hash(resourceBytes);
      if (/\.css$/i.test(resource)) visit(resource.slice(folder.length + 1), resourceBytes);
    }
  };
  visit(cssPath, cssBuffer);
  return { cssLocalAssetChecks: checked.size, cssAssetSHA256 };
}
