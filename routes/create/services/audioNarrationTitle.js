// A saved task/session title may be multiline or contain a literal comparison.
// Only the derived native metadata title has this narrower single-line shape.
export function audioNarrationNativeTitle(value) {
  return (String(value || '').normalize('NFC').replace(/[<>]/gu, ' ')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim() || 'Audio listening resource')
    .slice(0, 200).replace(/[\uD800-\uDBFF]$/u, '');
}
