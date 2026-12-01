// Live acceptance for H5P Studio "Build activity": creates real autonomous
// tasks for the local faculty user through the server's own service layer,
// runs them with the configured model and reports where each one stops.
// It writes to the configured MongoDB and spends model credits.
//   node scripts/studio-build-live-e2e.mjs
//   E2E_PARALLEL=3 E2E_PROMPTS='["Quiz my students on SQL joins"]' node scripts/studio-build-live-e2e.mjs
import 'dotenv/config';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
const { createAuthoringSession, readAuthoringSession, startAuthoringWorker } = await import('../routes/create/services/authoring/authoringService.js');
await mongoose.connect(process.env.MONGODB_URI);
const User = mongoose.connection.db.collection('users');
const owner = String((await User.findOne({ cwlId: process.env.E2E_CWL_ID || 'faculty-user' }))?._id || process.env.E2E_OWNER);
if (owner === 'undefined') throw new Error('owner not found');
await (await import('../routes/create/services/lumiService.js')).initializeLumi();
if (process.env.E2E_WORKER !== '0') startAuthoringWorker();
const prompts = (process.env.E2E_PROMPTS ? JSON.parse(process.env.E2E_PROMPTS) : [
  'Make a 5 question quiz on photosynthesis for first-year biology',
  'Create an interactive book about Newton\'s three laws of motion',
  '帮我生成一个关于二次方程的练习',
  'Build a mixed activity with multiple choice, true/false and fill in the blank on the water cycle',
  'Quiz my students on SQL joins',
  'Create flashcards for key cell organelles',
]);
const parallel = Number(process.env.E2E_PARALLEL || 2);
const timeoutMs = Number(process.env.E2E_TIMEOUT_MS || 15 * 60_000);
const done = ['ready', 'needs_attention', 'cancelled', 'awaiting_approval', 'objectives_ready', 'awaiting_requirements', 'exploring'];
async function one(prompt) {
  const t0 = Date.now();
  let s = await createAuthoringSession(owner, { requestId: crypto.randomUUID(), instructions: prompt, mode: 'build' });
  let last = '';
  while (Date.now() - t0 < timeoutMs) {
    await new Promise(r => setTimeout(r, 3000));
    s = await readAuthoringSession(owner, s.id);
    const line = `${s.status} ${s.run?.status || ''} ${s.run?.checkpoint || ''}`;
    if (line !== last) { console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${prompt.slice(0, 40)} :: ${line}`); last = line; }
    if (done.includes(s.status) && (!s.run || !['queued', 'running', 'waiting'].includes(s.run.status))) break;
  }
  const q = s.versions?.[0];
  const res = { prompt, id: s.id, status: s.status, run: s.run?.status, checkpoint: s.run?.checkpoint, error: s.error || s.run?.error || '',
    versions: s.versions?.length || 0, questions: q?.questionCount ?? q?.questions ?? null, secs: Math.round((Date.now() - t0) / 1000),
    lastAssistant: s.messages?.filter(m => m.role === 'assistant').at(-1)?.text?.slice(0, 300) };
  console.log('RESULT', JSON.stringify(res));
  return res;
}
const queue = [...prompts]; const results = [];
await Promise.all(Array.from({ length: parallel }, async () => { while (queue.length) results.push(await one(queue.shift())); }));
console.log('\nSUMMARY');
for (const r of results) console.log(r.status === 'ready' ? 'PASS' : 'FAIL', r.secs + 's', r.status, r.run, r.checkpoint, '|', r.prompt.slice(0, 50), '|', r.error.slice(0, 200));
console.log(`${results.filter(r => r.status === 'ready').length}/${results.length} ready`);
process.exit(0);
