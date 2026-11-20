import { describe, expect, jest, test } from '@jest/globals';
import { createAudioSynthesisProviderConfigResolver } from '../../services/audioSynthesisProviderConfig.js';

const owner = 'abcdef123456789012345678';
const privateKey = 'synthetic-private-user-key';
const endpoint = 'https://speech.example.invalid/proxy/v1';
function setup({ user = { _id: owner, cwlId: 'synthetic', canUseEnvKey: false }, key, environment = {} } = {}) {
  const defaults = { user: owner, isActive: true, provider: 'openai', getDecryptedKey: jest.fn(() => privateKey) };
  const findUser = jest.fn(async () => user), findActiveKey = jest.fn(async () => key === undefined ? defaults : key);
  const readEnvironmentKey = jest.fn(() => 'synthetic-private-environment-key');
  const readEnvironment = jest.fn(() => ({ provider: 'openai', endpoint, adminAllowlist: '', ...environment }));
  return { resolve: createAudioSynthesisProviderConfigResolver({ findUser, findActiveKey, readEnvironment, readEnvironmentKey }),
    findUser, findActiveKey, readEnvironmentKey, readEnvironment, defaults };
}

describe('audio provider authority without an environment-key fallback on errors', () => {
  test('uses the active owned key and existing configured OpenAI-compatible endpoint, without exposing either in JSON', async () => {
    const state = setup(), config = await state.resolve({ userId: owner });
    expect(config.provider).toBe('openai'); expect(config.apiKey).toBe(privateKey); expect(config.endpoint).toBe(endpoint);
    expect(config.credentialSource).toBe('user-key'); expect(Object.isFrozen(config)).toBe(true);
    expect(JSON.stringify(config)).toBe('{"provider":"openai","credentialSource":"user-key"}');
    expect({ ...config }).toEqual({ provider: 'openai', credentialSource: 'user-key' });
    expect(state.defaults.getDecryptedKey).toHaveBeenCalledTimes(1); expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test('canonicalizes an uppercase valid object ID before both ownership lookups', async () => {
    const state = setup(); await state.resolve({ userId: owner.toUpperCase() });
    expect(state.findUser).toHaveBeenCalledWith(owner); expect(state.findActiveKey).toHaveBeenCalledWith(owner);
  });
  test.each([undefined, '', 123, 'not-an-object-id'])('refuses invalid identity before loading accounts: %s', async userId => {
    const state = setup(); await expect(state.resolve({ userId })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_NO_KEY' });
    expect(state.findUser).not.toHaveBeenCalled(); expect(state.findActiveKey).not.toHaveBeenCalled(); expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each([null, { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', canUseEnvKey: true }])('a missing or wrong account cannot authorize an environment key', async user => {
    const state = setup({ user, key: null }); await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_NO_KEY' });
    expect(state.findActiveKey).not.toHaveBeenCalled(); expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test('explicit environment-key permission is checked before reading that key', async () => {
    const state = setup({ user: { _id: owner, canUseEnvKey: true }, key: null });
    const config = await state.resolve({ userId: owner }); expect(config.credentialSource).toBe('authorized-environment');
    expect(config.apiKey).toBe('synthetic-private-environment-key'); expect(state.readEnvironmentKey).toHaveBeenCalledTimes(1);
  });
  test('configured admin identity uses the existing allowlist rule', async () => {
    const state = setup({ user: { _id: owner, cwlId: 'SyntheticAdmin' }, key: null, environment: { adminAllowlist: 'syntheticadmin' } });
    await expect(state.resolve({ userId: owner })).resolves.toMatchObject({ credentialSource: 'authorized-environment' });
    expect(state.readEnvironmentKey).toHaveBeenCalledTimes(1);
  });
  test('a display name or role string does not replace the configured administrator identity rule', async () => {
    const state = setup({ user: { _id: owner, displayName: 'syntheticadmin', role: 'admin' }, key: null, environment: { adminAllowlist: 'syntheticadmin' } });
    await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_NO_KEY' });
    expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each(['anthropic', 'google', 'ollama'])('does not replace an active unsupported %s key with environment credentials', async provider => {
    const state = setup({ key: { user: owner, isActive: true, provider, getDecryptedKey: () => privateKey } });
    await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_PROVIDER_UNSUPPORTED' });
    expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each(['user lookup', 'key lookup', 'decryption'])('%s failure stays closed and hides private diagnostics', async stage => {
    const state = setup(); const secret = new Error(privateKey + ' ' + endpoint);
    if (stage === 'user lookup') state.findUser.mockRejectedValue(secret);
    else if (stage === 'key lookup') state.findActiveKey.mockRejectedValue(secret);
    else state.defaults.getDecryptedKey.mockImplementation(() => { throw secret; });
    const caught = await state.resolve({ userId: owner }).catch(error => error);
    expect(caught.code).toBe('AUDIO_SYNTHESIS_CONFIG_UNAVAILABLE'); expect(caught.cause).toBeUndefined();
    expect(caught.message).not.toContain(privateKey); expect(caught.message).not.toContain(endpoint);
    expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each(['key lookup', 'decryption'])('a forged AUDIO_SYNTHESIS code from %s cannot bypass private-diagnostic redaction', async stage => {
    const state = setup(), privateBody = 'synthetic-private-provider-body';
    const dependencyError = Object.assign(new Error(privateKey + ' ' + endpoint + ' ' + privateBody), {
      code: 'AUDIO_SYNTHESIS_NO_KEY', status: 418, cause: { privateBody, privateKey, endpoint } });
    if (stage === 'key lookup') state.findActiveKey.mockRejectedValue(dependencyError);
    else state.defaults.getDecryptedKey.mockRejectedValue(dependencyError);
    const caught = await state.resolve({ userId: owner }).catch(error => error);
    expect(caught).not.toBe(dependencyError); expect(caught).toMatchObject({ code: 'AUDIO_SYNTHESIS_CONFIG_UNAVAILABLE', status: 503 });
    expect(caught.cause).toBeUndefined();
    const diagnostic = JSON.stringify(caught) + caught.message + caught.stack;
    for (const value of [privateKey, endpoint, privateBody]) expect(diagnostic).not.toContain(value);
    expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each([
    { user: owner, isActive: false, provider: 'openai', getDecryptedKey: () => privateKey },
    { user: 'bbbbbbbbbbbbbbbbbbbbbbbb', isActive: true, provider: 'openai', getDecryptedKey: () => privateKey },
    { user: owner, isActive: true, provider: 'openai' }
  ])('refuses a malformed, inactive or foreign key record without fallback', async key => {
    const state = setup({ key }); await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_CONFIG_UNAVAILABLE' });
    expect(state.readEnvironmentKey).not.toHaveBeenCalled();
  });
  test.each(['', 'with space', 'key\nheader', null])('rejects an unusable key without exposing its value', async value => {
    const state = setup({ key: { user: owner, isActive: true, provider: 'openai', getDecryptedKey: () => value } });
    await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_NO_KEY' });
  });
  test.each(['http://localhost:9000/v1', 'http://127.0.0.1:9000/v1', 'http://[::1]:9000/v1', 'https://speech.example.invalid/v1/'])('accepts trusted HTTPS or loopback endpoint %s', async value => {
    const state = setup({ environment: { endpoint: value } }); const config = await state.resolve({ userId: owner });
    expect(config.endpoint).toBe(value.replace(/\/+$/u, ''));
  });
  test.each(['http://speech.example.invalid/v1', 'http://localhost.example.invalid/v1', 'file:///tmp/speech', 'javascript:alert(1)',
    'https://user:password@speech.example.invalid/v1', 'https://speech.example.invalid/v1?secret=hidden', 'https://speech.example.invalid/v1#hidden',
    'https://speech.example.invalid/v1\n', {}, 'x'.repeat(2049)])('rejects unsafe or malformed endpoint without printing it', async value => {
    const state = setup({ environment: { endpoint: value } });
    await expect(state.resolve({ userId: owner })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_CONFIG_UNAVAILABLE' });
  });
});
