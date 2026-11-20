import { test as setup, expect } from '@playwright/test';
import path from 'node:path';

setup('real isolated Passport session for Audio UI', async ({ request }) => {
  const response = await request.post('http://localhost:8151/api/create/auth/auto-login', { data: { cwlId: 'audio-ui-admin' } });
  expect(response.ok()).toBe(true);
  const me = await request.get('http://localhost:8151/api/create/auth/me'); expect(me.ok()).toBe(true);
  expect((await me.json()).data).toMatchObject({ authenticated: true, user: { cwlId: 'audio-ui-admin' } });
  await request.storageState({ path: path.resolve('output/h5p-audio-ui', process.env.CREATE_AUDIO_UI_RUN_ID!, 'auth.json') });
});
