import { describe, expect, jest, test } from '@jest/globals';
import { createMaterialImageVisionProviderConfigResolver } from '../../services/materialImageVisionProviderConfig.js';

const owner = 'abcdef123456789012345678', privateKey = 'synthetic-private-vision-key', endpoint = 'https://vision.example.invalid/proxy/v1';
function setup({ user = { _id: owner, canUseEnvKey: false }, key, environment = {} } = {}) {
  const defaults = { user: owner, isActive: true, provider: 'openai', modelName: 'configured-vision-model', getDecryptedKey: jest.fn(() => privateKey) };
  const findUser = jest.fn(async () => user), findActiveKey = jest.fn(async () => key === undefined ? defaults : key);
  const readEnvironmentKey = jest.fn(() => 'synthetic-private-environment-key');
  const readEnvironment = jest.fn(() => ({ provider: 'openai', model: 'configured-environment-model', endpoint, adminAllowlist: '', ...environment }));
  return { resolve: createMaterialImageVisionProviderConfigResolver({ findUser, findActiveKey, readEnvironment, readEnvironmentKey }),
    findUser, findActiveKey, readEnvironmentKey, readEnvironment, defaults };
}

describe('owned material image model configuration', () => {
  test('keeps the owned active model and endpoint while hiding credentials in serialization', async () => {
    const state = setup(), config = await state.resolve({ userId: owner });
    expect(config).toMatchObject({ provider: 'openai', model: 'configured-vision-model', credentialSource: 'user-key' });
    expect(config.apiKey).toBe(privateKey); expect(config.endpoint).toBe(endpoint); expect(Object.isFrozen(config)).toBe(true);
    expect(JSON.parse(JSON.stringify(config))).toEqual({ provider: 'openai', model: 'configured-vision-model', credentialSource: 'user-key' });
    expect({ ...config }).not.toHaveProperty('apiKey'); expect({ ...config }).not.toHaveProperty('endpoint');
    expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test('canonicalizes identity before both lookups', async () => {
    const state = setup(); await state.resolve({ userId: owner.toUpperCase() });
    expect(state.findUser).toHaveBeenCalledWith(owner); expect(state.findActiveKey).toHaveBeenCalledWith(owner);
  });
  test.each([undefined, '', 42, 'invalid'])('requires an authenticated owner before account access: %s', async userId => {
    const state = setup(); await expect(state.resolve({ userId })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_NO_KEY' });
    expect(state.findUser).not.toHaveBeenCalled(); expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each([null, { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', canUseEnvKey: true }])('refuses a missing or wrong account without key lookup', async user => {
    const state = setup({ user }); await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_NO_KEY' });
    expect(state.findActiveKey).not.toHaveBeenCalled(); expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test('reads the environment key only after explicit account permission and preserves its configured model', async () => {
    const state = setup({ user: { _id: owner, canUseEnvKey: true }, key: null });
    const config = await state.resolve({ userId: owner });
    expect(config).toMatchObject({ model: 'configured-environment-model', credentialSource: 'authorized-environment' });
    expect(state.readEnvironmentKey).toHaveBeenCalledTimes(1);
  });
  test('uses the existing configured administrator identity rule', async () => {
    const state = setup({ user: { _id: owner, cwlId: 'SyntheticAdmin' }, key: null, environment: { adminAllowlist: 'syntheticadmin' } });
    await expect(state.resolve({ userId: owner })).resolves.toMatchObject({ credentialSource: 'authorized-environment' });
  });
  test('a role or display name cannot authorize environment credentials', async () => {
    const state = setup({ user: { _id: owner, role: 'admin', displayName: 'syntheticadmin' }, key: null, environment: { adminAllowlist: 'syntheticadmin' } });
    await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_NO_KEY' });
    expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each(['anthropic', 'google', 'ollama'])('never replaces an unsupported active %s provider with an environment key', async provider => {
    const state = setup({ key: { user: owner, isActive: true, provider, modelName: 'configured', getDecryptedKey: () => privateKey } });
    await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_PROVIDER_UNSUPPORTED' });
    expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each(['user', 'key', 'decrypt'])('a %s failure cannot trigger credential fallback or expose diagnostics', async stage => {
    const state = setup(), secret = Object.assign(new Error(privateKey + ' ' + endpoint), { code: 'MATERIAL_IMAGE_VISION_NO_KEY' });
    if (stage === 'user') state.findUser.mockRejectedValue(secret);
    if (stage === 'key') state.findActiveKey.mockRejectedValue(secret);
    if (stage === 'decrypt') state.defaults.getDecryptedKey.mockRejectedValue(secret);
    const caught = await state.resolve({ userId: owner }).catch(error => error);
    expect(caught).toMatchObject({ code: 'MATERIAL_IMAGE_VISION_CONFIG_UNAVAILABLE', status: 503 });
    expect(caught.cause).toBeUndefined(); expect(caught.message + caught.stack + JSON.stringify(caught)).not.toContain(privateKey);
    expect(caught.message + caught.stack + JSON.stringify(caught)).not.toContain(endpoint); expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each([
    { user: owner, isActive: false, provider: 'openai', modelName: 'configured', getDecryptedKey: () => privateKey },
    { user: 'bbbbbbbbbbbbbbbbbbbbbbbb', isActive: true, provider: 'openai', modelName: 'configured', getDecryptedKey: () => privateKey },
    { user: owner, isActive: true, provider: 'openai', modelName: 'configured' },
    { user: owner, isActive: true, provider: 'openai', modelName: '', getDecryptedKey: () => privateKey }
  ])('refuses foreign, inactive, incomplete or model-less keys', async key => {
    const state = setup({ key }); await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_CONFIG_UNAVAILABLE' });
    expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each(['', 'key with space', 'key\nheader', null])('refuses malformed credentials without revealing their value', async value => {
    const state = setup(); state.defaults.getDecryptedKey.mockReturnValue(value);
    await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_NO_KEY' });
  });
  test.each(['http://localhost:9000/v1', 'http://127.0.0.1:9000/v1', 'http://[::1]:9000/v1', endpoint + '/'])('allows trusted configured HTTPS or loopback transport: %s', async value => {
    const state = setup({ environment: { endpoint: value } });
    expect((await state.resolve({ userId: owner })).endpoint).toBe(value.replace(/\/+$/u, ''));
  });
  test.each(['http://vision.example.invalid/v1', 'http://localhost.example.invalid/v1', 'file:///tmp/image', 'https://a:b@vision.example.invalid/v1',
    endpoint + '?secret=hidden', endpoint + '#secret', endpoint + '\n', {}, 'x'.repeat(2049)])('refuses an unsafe destination: %s', async value => {
    const state = setup({ environment: { endpoint: value } });
    await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_CONFIG_UNAVAILABLE' });
  });
});
