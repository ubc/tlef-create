import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';

process.env.RAG_SKIP_AUTO_INIT = 'true';
const { QuizRAGService } = await import('../../services/ragService.js');
let directory;
beforeEach(async () => { directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-docx-text-')); });
afterEach(async () => { jest.restoreAllMocks(); await fs.rm(directory, { recursive: true, force: true }); });

async function writeDocument(paragraphs) {
  const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const archive = new AdmZip();
  archive.addFile('[Content_Types].xml', Buffer.from('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
  archive.addFile('_rels/.rels', Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
  archive.addFile('word/document.xml', Buffer.from('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + paragraphs.map(text => '<w:p><w:r><w:t xml:space="preserve">' + xml(text) + '</w:t></w:r></w:p>').join('')
    + '<w:sectPr/></w:body></w:document>'));
  const filename = path.join(directory, 'literal-reading.docx');
  await fs.writeFile(filename, archive.toBuffer());
  return filename;
}

test('DOCX literals survive real extraction, cached material text and indexed evidence', async () => {
  const paragraphs = ['Read the supplied notation literally.',
    '中文 café 🧠; 2 < 3; <script>plain text only</script>; https://example.invalid/lesson.',
    'Keep the entity notation &lt;b&gt; and A & B unchanged.'];
  const service = new QuizRAGService({ autoInitialize: false });
  service.embeddingConfig = { provider: 'test', model: 'test', dimensions: 3, collectionName: 'synthetic-only' };
  service.embeddings = {};
  service.documentParser = { parse: jest.fn(() => { throw new Error('Lossy parser must not receive DOCX text'); }) };
  service.cleanupMaterialEmbeddings = jest.fn(async () => ({ success: true }));
  const indexed = [];
  service.ragModule = { addDocument: jest.fn(async (content, metadata) => {
    indexed.push({ content, metadata }); return ['synthetic-vector'];
  }) };
  const material = { _id: 'synthetic-material', uploadedBy: 'synthetic-owner', folder: 'synthetic-course',
    name: 'Literal reading', type: 'docx', filePath: await writeDocument(paragraphs),
    processingMetadata: {}, save: jest.fn(async () => {}) };

  expect(await service.processAndEmbedMaterial(material)).toMatchObject({ success: true });
  for (const paragraph of paragraphs) {
    expect(material.content).toContain(paragraph);
    expect(indexed.map(row => row.content).join('\n')).toContain(paragraph);
  }
  expect(indexed[0].metadata).toMatchObject({ materialId: material._id, materialName: material.name, chunkIndex: 0 });
  expect(material.processingMetadata).toMatchObject({ parserVersion: 'section-aware-v1', failedChunkIndices: [] });
  expect(service.documentParser.parse).not.toHaveBeenCalled();
});

test('invalid DOCX fails without falling back to a lossy text conversion', async () => {
  const filename = path.join(directory, 'invalid.docx');
  await fs.writeFile(filename, 'not a Word archive');
  const service = new QuizRAGService({ autoInitialize: false });
  service.documentParser = { parse: jest.fn(async () => ({ content: 'incorrect fallback' })) };
  await expect(service.parseDocumentContent(filename, 'docx')).rejects.toThrow();
  expect(service.documentParser.parse).not.toHaveBeenCalled();
});
