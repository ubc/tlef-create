import { expect, test } from '@jest/globals';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import { sandboxStorageSupportScript } from '../../services/h5pSandboxStorageSupport.js';

test('opaque preview storage is ephemeral and lets the actual GuidedTour library load', async () => {
  const window = { origin: 'null' };
  Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw Object.assign(new Error('Opaque origin'), { name: 'SecurityError' }); } });
  const context = vm.createContext({ window, H5P: { jQuery: {} } });
  vm.runInContext(sandboxStorageSupportScript(), context);
  const storage = window.localStorage;
  expect(storage.getItem('unseen')).toBeNull();
  storage.setItem('__proto__', 'seen'); storage.setItem('tour', 1);
  expect(storage.getItem('__proto__')).toBe('seen'); expect(storage.getItem('tour')).toBe('1'); expect(storage.length).toBe(2);
  vm.runInContext(await fs.readFile(new URL('../../h5p-libs/H5P.GuidedTour-1.0/scripts/h5p-guided-tour.js', import.meta.url), 'utf8'), context);
  expect(typeof context.H5P.GuidedTour).toBe('function');
  vm.runInContext(sandboxStorageSupportScript(), context);
  expect(window.localStorage).toBe(storage);
  storage.removeItem('tour'); expect(storage.getItem('tour')).toBeNull(); storage.clear(); expect(storage.length).toBe(0);
});

test.each(['http://localhost:8092', 'null'])('available storage is preserved at origin %s', origin => {
  const store = { getItem() { return 'existing'; } }, window = { origin, localStorage: store };
  vm.runInContext(sandboxStorageSupportScript(), vm.createContext({ window }));
  expect(window.localStorage).toBe(store);
});

test('the guard does not override a non-opaque denied store', () => {
  const window = { origin: 'https://example.test' };
  const getter = () => { throw Object.assign(new Error('Denied'), { name: 'SecurityError' }); };
  Object.defineProperty(window, 'localStorage', { configurable: true, get: getter });
  vm.runInContext(sandboxStorageSupportScript(), vm.createContext({ window }));
  expect(Object.getOwnPropertyDescriptor(window, 'localStorage').get).toBe(getter);
});
