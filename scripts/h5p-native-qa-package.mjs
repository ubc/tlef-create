// Preserve an independently generated native draft's exact library version.
// QA only: no conversion, model calls, credentials or application data writes.
import fs from 'node:fs/promises';
import path from 'node:path';

export async function withExactNativeLibrary(document, library, parameters) {
  if (!/^H5P\.[A-Za-z0-9]+ \d+\.\d+$/.test(library)) throw new Error('INVALID_NATIVE_LIBRARY');
  const [machineName, version] = library.split(' ');
  const [majorVersion, minorVersion] = version.split('.').map(Number);
  const queue = [{ machineName, majorVersion, minorVersion, runtime: true }];
  // Child activities can be selected by parameters rather than declared as
  // unconditional dependencies. Include their exact versions as well.
  const visit = value => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      if (typeof value.library === 'string' && /^H5P\.[A-Za-z0-9]+ \d+\.\d+$/.test(value.library)) {
        const [name, number] = value.library.split(' ');
        const [major, minor] = number.split('.').map(Number);
        queue.push({ machineName: name, majorVersion: major, minorVersion: minor, runtime: true });
      }
      Object.values(value).forEach(visit);
    }
  };
  visit(parameters);
  const allLibs = new Map();
  const runtimeKeys = new Set();
  while (queue.length) {
    const { runtime, ...dependency } = queue.shift();
    const key = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
    if (allLibs.has(key) && (!runtime || runtimeKeys.has(key))) continue;
    allLibs.set(key, { ...dependency, dirName: key });
    if (runtime) runtimeKeys.add(key);
    const descriptor = JSON.parse(await fs.readFile(path.join(document.packaging.libraryPath, key, 'library.json'), 'utf8'));
    queue.push(...(descriptor.preloadedDependencies || []).map(dependency => ({ ...dependency, runtime })),
      ...(descriptor.editorDependencies || []).map(dependency => ({ ...dependency, runtime: false })));
  }
  return { ...document, library, parameters,
    metadata: { ...document.metadata, mainLibrary: machineName,
      preloadedDependencies: [...runtimeKeys].map(key => allLibs.get(key)).map(({ machineName, majorVersion, minorVersion }) => ({ machineName, majorVersion, minorVersion })) },
    packaging: { ...document.packaging, allLibs } };
}
