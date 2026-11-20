export function readJsonPrefix(output: string): unknown {
  const source = output.trimStart().replace(/^```(?:json)?\s*/i, '');
  if (!source.startsWith('{') && !source.startsWith('[')) return null;

  // JSON strings disallow unescaped control characters.
  // eslint-disable-next-line no-control-regex
  const token = /\s*("(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"|[{}[\],:]|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/y;
  const closers: string[] = [];
  let previous = '';
  let end = 0;
  let suffix = '';

  // Keep the last prefix ending at a complete value. Close only the enclosing
  // containers, so a half-written field, escape or list item never appears.
  for (let match = token.exec(source); match; match = token.exec(source)) {
    const value = match[1];
    if (value === '{' || value === '[') {
      closers.push(value === '{' ? '}' : ']');
    } else if (value === '}' || value === ']') {
      if (closers.pop() !== value) break;
      end = token.lastIndex;
      suffix = [...closers].reverse().join('');
      if (closers.length === 0) break;
    } else if (
      (previous === ':' || (closers.at(-1) === ']' && (previous === '[' || previous === ',')))
      && (!/^-?\d/.test(value) || /[\s,}\]]/.test(source.charAt(token.lastIndex)))
    ) {
      end = token.lastIndex;
      suffix = [...closers].reverse().join('');
    }
    previous = value;
  }

  try {
    return end ? JSON.parse(source.slice(0, end) + suffix) : null;
  } catch {
    return null;
  }
}
