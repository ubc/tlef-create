// Native metadata and file attribution are opaque teacher data. Their `path`
// keys can legitimately equal an asset filename without referring to a file.
export function mapH5PMediaPaths(value, resolvePath) {
  if (Array.isArray(value)) return value.map(item => mapH5PMediaPaths(item, resolvePath));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    key === 'metadata' || key === 'copyright' ? structuredClone(item)
      : key === 'path' && typeof item === 'string' ? resolvePath(item) ?? item
        : mapH5PMediaPaths(item, resolvePath)]));
}
