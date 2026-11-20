// Read-only comparison of actual normal adapters, frontend choices and installed
// runnable activities. A usable native library alone is not normal AI support.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';
import { listH5PTypeAdapters, h5pAdapterAcceptsLibrary } from '../routes/create/config/h5pTypeAdapterRegistry.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.resolve(process.argv[2] || '');
if (!output.startsWith(path.join(root, 'output') + path.sep)) throw new Error('LOCAL_QA_OUTPUT_REQUIRED');
const text = await fs.readFile(path.join(root, 'src/constants/questionTypeCapabilities.ts'), 'utf8');
const block = text.match(/export const QUESTION_TYPES: QuestionTypeOption\[\] = \[([\s\S]*?)\n\];/)?.[1];
if (!block) throw new Error('FRONTEND_CATALOG_REQUIRED');
const frontend = [...block.matchAll(/value: '([^']+)'/g)].map(match => match[1]).sort();
const adapters = listH5PTypeAdapters({ aiEnabled: true }).filter(item => item.convertible);
if (JSON.stringify(frontend) !== JSON.stringify(adapters.map(item => item.type).sort())) throw new Error('FRONTEND_BACKEND_CATALOG_MISMATCH');
const installed = getStudioCatalog().types.filter(item => !item.problems.length);
const formats = new Set(['H5P.Column', 'H5P.InteractiveBook', 'H5P.QuestionSet']);
const remaining = installed.filter(item => !formats.has(item.machineName) && !adapters.some(adapter => h5pAdapterAcceptsLibrary(adapter, item.library)))
  .map(item => ({ title: item.title, library: item.library, mode: item.mode }));
const result = { normalTypes: adapters.length, usableNativeTypes: installed.length, remainingNativeActivities: remaining.length,
  definition: 'Usable native activities unavailable in normal workflow, excluding existing Column/Interactive Book/Question Set formats; native versions matched by explicit adapter identity.',
  frontendBackendChoicesEqual: true, normal: adapters.map(item => ({ type: item.type, library: item.mainLibrary, containers: item.containers })), remaining };
await fs.writeFile(output, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ normalTypes: result.normalTypes, remainingNativeActivities: result.remainingNativeActivities, frontendBackendChoicesEqual: true }));
