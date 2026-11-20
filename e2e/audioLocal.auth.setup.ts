// Audio-only QA copy; original IFrame/AR sources are unchanged.
import { test as setup, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs/promises';

setup('real isolated Passport session for AudioLocal UI', async ({ request }) => {
  const runId = process.env.CREATE_AUDIO_LOCAL_UI_RUN_ID!;
  await expect.poll(async () => {
    try { const ready = JSON.parse(await fs.readFile(path.resolve('output/h5p-audio-local-ui', runId, 'startup-ready.json'), 'utf8'));
      return ready.runId === runId && ready.actualBootstrapConfirmed === true; }
    catch { return false; }
  }, { timeout: 65000 }).toBe(true);
  const response = await request.post('http://localhost:8151/api/create/auth/auto-login', { data: { cwlId: 'audio-local-ui-admin' } });
  expect(response.ok()).toBe(true);
  const me = await request.get('http://localhost:8151/api/create/auth/me'); expect(me.ok()).toBe(true);
  expect((await me.json()).data).toMatchObject({ authenticated: true, user: { cwlId: 'audio-local-ui-admin' } });
  await request.storageState({ path: path.resolve('output/h5p-audio-local-ui', process.env.CREATE_AUDIO_LOCAL_UI_RUN_ID!, 'auth.json') });
});
