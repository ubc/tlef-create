/**
 * H5P previews run in a script-enabled sandbox without a same-origin grant.
 * Browsers therefore treat the preview document as an opaque origin and apply
 * CORS to font files referenced by H5P library CSS. These assets are public,
 * immutable runtime files, so explicitly allow sandboxed players to read them
 * while keeping authored content isolated from the CREATE application.
 */
export function allowSandboxedH5PAsset(_req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}

// An opaque preview can fetch a public library descriptor with JSON headers.
// Handle its read-only preflight before the application's credentialed CORS
// middleware; never grant this policy to course data or mutation endpoints.
export function allowSandboxedH5PLibraryPreflight(req, res, next) {
  // Connect (Vite) uses the same HTTP objects without Express's path/get APIs.
  const requestPath = req.path || String(req.url || '').split('?')[0];
  if (req.method !== 'OPTIONS' || !requestPath.startsWith('/api/create/h5p-preview/libs/')) return next();
  const method = String(req.headers?.['access-control-request-method'] || '').toUpperCase();
  const headers = String(req.headers?.['access-control-request-headers'] || '')
    .split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!['GET', 'HEAD'].includes(method) || headers.some(value => !['content-type', 'x-requested-with'].includes(value))) {
    res.statusCode = 403;
    return res.end();
  }
  allowSandboxedH5PAsset(req, res, () => {});
  res.removeHeader('Access-Control-Allow-Credentials');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
  res.setHeader('Access-Control-Max-Age', '300');
  const vary = new Set(String(res.getHeader('Vary') || '').split(',').map(value => value.trim()).filter(Boolean));
  vary.add('Access-Control-Request-Method');
  vary.add('Access-Control-Request-Headers');
  res.setHeader('Vary', [...vary].join(', '));
  res.statusCode = 204;
  return res.end();
}
