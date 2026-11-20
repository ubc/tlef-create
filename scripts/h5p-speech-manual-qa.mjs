// Read-only microphone acceptance page for the reviewed synthetic batch-three
// packages. No model, database, upload, recording or transcript persistence.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { renderNativeH5PPreview } from '../routes/create/services/h5pNativePreviewService.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pages = new Map();
const cards = [];
for (const scope of ['normal', 'native']) {
  for (const type of ['speak-the-words', 'speak-the-words-set']) {
    const name = `${scope}-${type}`;
    const archive = new AdmZip(await fs.readFile(path.join(root, `output/h5p-ai-batch3/packages/${name}.h5p`)));
    const metadata = JSON.parse(archive.readAsText('h5p.json'));
    const parameters = JSON.parse(archive.readAsText('content/content.json'));
    const version = metadata.preloadedDependencies.find(item => item.machineName === metadata.mainLibrary);
    const library = `${metadata.mainLibrary} ${version.majorVersion}.${version.minorVersion}`;
    pages.set(`/${name}`, await renderNativeH5PPreview({ library, metadata, parameters }, {
      coreBasePath: '/core', libraryBasePath: '/libs', xapiBridge: { questionId: name },
    }));
    const tasks = type === 'speak-the-words' ? [parameters] : parameters.questions.map(item => item.params);
    cards.push(`<section><h2>${scope === 'normal' ? 'Normal workflow' : 'Native AI draft'} · ${type === 'speak-the-words' ? 'Speak the Words' : 'Speak the Words Set'}</h2>
      <ol>${tasks.map(item => `<li>${escape(item.question.replace(/<[^>]*>/g, ''))}<br>可说的答案：<strong>${item.acceptedAnswers.map(escape).join(' / ')}</strong>；语言：${escape(item.inputLanguage)}</li>`).join('')}</ol>
      <iframe title="${escape(name)}" src="/${name}" allow="microphone *; fullscreen" ${scope === 'normal' ? 'sandbox="allow-scripts"' : ''}></iframe>
      <p class="result" data-question="${escape(name)}">等待答题评分</p></section>`);
  }
}
const index = `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>H5P 真人语音验收</title>
<style>body{max-width:1100px;margin:24px auto;padding:0 20px;font:16px/1.6 system-ui;color:#1f2937;background:#f3f4f6}section{background:white;padding:20px;margin:24px 0;border:1px solid #d1d5db;border-radius:8px}iframe{border:0;width:100%;height:500px}h1{font-size:28px}h2{font-size:20px}.result{font-weight:600}</style>
<h1>H5P 真人语音验收</h1><p>内容来自本批已经通过真实模型和 RAG 审核的四个生成结果。这个页面使用真实浏览器识别器，没有模拟识别事件。</p>
<ol><li>请使用支持 Web Speech 的 Chrome。点击 Push to speak，允许麦克风，然后说出下面列出的英文答案。</li><li>先说一个错误答案，查看反馈；点击 Retry 后再说一个正确答案。Set 请完成每题，再点击 Finish，确认整组得分。</li><li>若浏览器未返回转写或报错，记录看到的提示；页面不会把传输失败计作错误答案。</li></ol>
<p>本地页面不保存录音或转写文本。浏览器的识别服务可能处理声音。Native 卡片使用正式 native renderer；AI chatbox 持久化及 Studio 自身的 iframe 由单独自动化回归验证。</p>
${cards.join('')}<script>addEventListener('message',event=>{const data=event.data;const frame=[...document.querySelectorAll('iframe')].find(item=>item.contentWindow===event.source);if(!frame)return;if(data?.type!=='tlef:h5p-xapi'||data.questionId!==frame.title)return;const score=data.statement?.result?.score;if(!Number.isFinite(score?.raw)||!Number.isFinite(score?.max))return;const label=document.querySelector('[data-question="'+frame.title+'"]');label.textContent='最近评分：'+score.raw+' / '+score.max;});</script></html>`;

const types = { '.js': 'text/javascript', '.css': 'text/css', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif' };
const server = http.createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    response.setHeader('Permissions-Policy', 'microphone=*');
    response.setHeader('Cache-Control', 'no-store');
    if (pathname === '/' || pages.has(pathname)) {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      if (pathname.startsWith('/normal-')) response.setHeader('Content-Security-Policy', 'sandbox allow-scripts');
      response.end(pathname === '/' ? index : pages.get(pathname)); return;
    }
    const match = /^\/(core|libs)\/(.+)$/.exec(pathname);
    if (!match) { response.writeHead(404); response.end(); return; }
    const base = path.join(root, 'routes/create', match[1] === 'core' ? 'h5p-core' : 'h5p-libs');
    const candidate = path.resolve(base, match[2]);
    if (!candidate.startsWith(base + path.sep) || !types[path.extname(candidate)]) { response.writeHead(404); response.end(); return; }
    const bytes = await fs.readFile(candidate);
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Content-Type', types[path.extname(candidate)]);
    response.end(bytes);
  } catch { response.writeHead(404); response.end(); }
});
server.listen(8063, '127.0.0.1', () => console.log('Real microphone acceptance: http://127.0.0.1:8063/'));
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close());
