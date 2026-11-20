import { createHash } from 'node:crypto';

const entityTags = value => {
  if (typeof value !== 'string') return [];
  if (value.trim() === '*') return ['*'];
  const tags = [];
  let rest = value.trim();
  while (rest) {
    const tag = rest.match(/^(?:W\/)?"[\x21\x23-\x7e\x80-\xff]*"/u);
    if (!tag) return [];
    tags.push(tag[0]); rest = rest.slice(tag[0].length).trim();
    if (!rest) return tags;
    if (!rest.startsWith(',')) return [];
    rest = rest.slice(1).trim();
    if (!rest) return [];
  }
  return tags;
};

/** Resolve one byte range only. Unsupported units/multipart use the full body. */
export function ownedMediaByteRange(value, length) {
  if (!Number.isSafeInteger(length) || length < 1) throw new TypeError('Expected nonempty media bytes.');
  if (value === undefined) return null;
  if (typeof value !== 'string') return { unsatisfiable: true };
  const unit = value.match(/^([^=]+)=(.*)$/u);
  if (!unit || unit[1].trim().toLowerCase() !== 'bytes') return null;
  if (unit[2].includes(',')) return null;
  const match = unit[2].trim().match(/^(\d*)-(\d*)$/u);
  if (!match || !match[1] && !match[2]) return { unsatisfiable: true };
  const size = BigInt(length);
  if (!match[1]) {
    const suffix = BigInt(match[2]);
    if (!suffix) return { unsatisfiable: true };
    return { start: Number(suffix >= size ? 0n : size - suffix), end: length - 1 };
  }
  const start = BigInt(match[1]);
  const end = match[2] ? BigInt(match[2]) : size - 1n;
  if (start >= size || end < start) return { unsatisfiable: true };
  return { start: Number(start), end: Number(end >= size ? size - 1n : end) };
}

// Call only after verifying the existing owner/question/version/digest token.
// A range or HEAD request never bypasses authorization or immutable-file checks.
export function sendOwnedMediaResponse(req, res, file) {
  if (!Buffer.isBuffer(file?.bytes) || !file.bytes.length || typeof file.mime !== 'string')
    throw new TypeError('Expected verified owned media.');
  const length = file.bytes.length;
  const etag = `"${createHash('sha256').update(file.bytes).digest('hex')}"`;
  res.set('Cache-Control', 'private, no-store');
  res.set('Content-Security-Policy', "sandbox; default-src 'none'");
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Disposition', 'inline');
  res.set('Accept-Ranges', 'bytes');
  res.set('ETag', etag);
  res.type(file.mime);
  const match = req.headers['if-match'];
  if (match !== undefined && !entityTags(match).some(tag => tag === '*' || tag === etag)) {
    res.set('Content-Length', '0');
    return res.status(412).end();
  }
  const noneMatch = req.headers['if-none-match'];
  if (noneMatch !== undefined && entityTags(noneMatch).some(tag => tag === '*' || tag.replace(/^W\//u, '') === etag)) {
    const status = ['GET', 'HEAD'].includes(req.method) ? 304 : 412;
    if (status === 412) res.set('Content-Length', '0');
    return res.status(status).end();
  }
  // RFC 9110 14.2 defines Range only for GET. HEAD describes the full
  // selected representation, even when it includes an invalid Range header.
  const range = req.method !== 'GET' || req.headers['if-range'] !== undefined && req.headers['if-range'] !== etag
    ? null : ownedMediaByteRange(req.headers.range, length);
  if (range?.unsatisfiable) {
    res.set('Content-Range', `bytes */${length}`);
    res.set('Content-Length', '0');
    return res.status(416).end();
  }
  const bytes = range ? file.bytes.subarray(range.start, range.end + 1) : file.bytes;
  res.set('Content-Length', String(bytes.length));
  if (range) res.set('Content-Range', `bytes ${range.start}-${range.end}/${length}`);
  res.status(range ? 206 : 200);
  return req.method === 'HEAD' ? res.end() : res.end(bytes);
}
