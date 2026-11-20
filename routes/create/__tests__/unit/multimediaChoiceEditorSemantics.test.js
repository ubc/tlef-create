import fs from 'node:fs/promises';
import vm from 'node:vm';
import { expect, test } from '@jest/globals';
import H5PServer from '@lumieducation/h5p-server';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { multimediaChoiceOwnedFixture } from '../fixtures/multimediaChoiceOwnedFixture.js';
import { multimediaChoiceEditorSemantics as customize, installMultimediaChoiceEditorSemantics,
  prepareMultimediaChoiceEditorParameters as prepare, multimediaChoiceEditorTextSupportScript as script }
  from '../../services/multimediaChoiceEditorSemantics.js';

const entry = getStudioCatalog().libraries.get('H5P.MultiMediaChoice 0.3');
const library = { machineName:'H5P.MultiMediaChoice', majorVersion:0, minorVersion:3 };
function textFields(fields, prefix = []) {
  return fields.flatMap(field => {
    const path = [...prefix, field.name];
    return field.type === 'text' ? [{ path:path.join('.'), field }]
      : field.type === 'group' ? textFields(field.fields, path)
        : field.type === 'list' ? textFields(field.field.fields, [...path, '*']) : [];
  });
}
test('exact MMC client semantics specialize all21 localization Text fields and feedback, without touching HTML or server semantics', () => {
  const before = structuredClone(entry.semantics), result = customize(library, entry.semantics, entry.descriptor);
  const plain = textFields(result).filter(({ field }) => field.widget === 'createMultimediaChoicePlainText');
  expect(plain).toHaveLength(22); expect(plain.every(({ field }) => field.maxLength === 255)).toBe(true);
  expect(plain.filter(({ path }) => path.startsWith('l10n.'))).toHaveLength(21);
  const html = textFields(result).filter(({ field }) => field.widget === 'html');
  expect(html.map(({ path }) => path)).toEqual(['question','l10n.confirmCheck.body','l10n.confirmRetry.body']);
  expect(html.every(({ field }) => field.maxLength === undefined)).toBe(true);
  expect(result.find(field => field.name === 'l10n').common).toBe(false);
  expect(result.find(field => field.name === 'l10n').fields.filter(field=>field.type==='group').every(field=>field.common===false)).toBe(true);
  expect(entry.semantics).toEqual(before); expect(customize(library, result, entry.descriptor)).toBe(result);
});
test.each(['machine','major','minor','descriptor-machine','patch','null-semantics','empty-semantics'])
('unrelated library data remains untouched: %s', kind => {
  const name = {...library}, descriptor = {...entry.descriptor}; let semantics = structuredClone(entry.semantics);
  if(kind === 'machine') name.machineName = 'H5P.Image';
  if(kind === 'major') name.majorVersion = 1;
  if(kind === 'minor') name.minorVersion = 4;
  if(kind === 'descriptor-machine') descriptor.machineName = 'H5P.Image';
  if(kind === 'patch') descriptor.patchVersion = 45;
  if(kind === 'null-semantics') semantics = null;
  if(kind === 'empty-semantics') semantics = [];
  expect(customize(name, semantics, descriptor)).toBe(semantics);
});
test.each(['html','textarea','explicit-limit','wrong-type'])('existing custom root Text configuration is preserved: %s', kind => {
  const semantics = structuredClone(entry.semantics), target = semantics.find(field => field.name === 'l10n').fields[0];
  if(kind === 'html' || kind === 'textarea') target.widget = kind;
  if(kind === 'explicit-limit') target.maxLength = 500;
  if(kind === 'wrong-type') target.type = 'number';
  expect(customize(library, semantics, entry.descriptor).find(field => field.name === 'l10n').fields[0]).toBe(target);
});
test('response quote cloning covers known root and actual Image children only, preserving teacher branches and absence', () => {
  const {source} = multimediaChoiceOwnedFixture({header:true}), params = source.parameters;
  params.l10n.checkAnswer = 'Root "quoted" &amp; literal'; params.overallFeedback[0].feedback = 'Feedback "quoted"';
  for(const child of [...params.options.map(option => option.media),params.media.type]) {
    for(const field of ['alt','title','contentName','expandImage','minimizeImage']) child.params[field] = `${field} "quoted" &amp; literal`;
  }
  params.question = '<p>Question "HTML" &amp; literal</p>'; params.l10n.confirmCheck.body = '<p>Body "HTML"</p>';
  params.unknown = 'Unknown "value"'; delete params.l10n.noAnswer;
  const before = structuredClone(params), result = prepare(source.library, params, entry.descriptor);
  expect(result.l10n.checkAnswer).toBe('Root &quot;quoted&quot; &amp; literal');
  expect(result.overallFeedback[0].feedback).toBe('Feedback &quot;quoted&quot;');
  for(const child of [...result.options.map(option => option.media),result.media.type]) {
    for(const field of ['alt','title','contentName','expandImage','minimizeImage']) expect(child.params[field]).toBe(`${field} &quot;quoted&quot; &amp; literal`);
  }
  expect(result.question).toBe(params.question);expect(result.l10n.confirmCheck.body).toBe(params.l10n.confirmCheck.body);
  expect(result.unknown).toBe(params.unknown);expect(result.l10n).not.toHaveProperty('noAnswer');
  expect(result.options[0].media.params.file).toBe(params.options[0].media.params.file);
  expect(result.options[0].media.metadata).toBe(params.options[0].media.metadata);
  expect(params).toEqual(before);expect(prepare(source.library, result, entry.descriptor)).toBe(result);
  expect(prepare('H5P.Image 1.1', params, entry.descriptor)).toBe(params);
  expect(prepare(source.library, params, {...entry.descriptor,patchVersion:45})).toBe(params);
});
test.each(['H5P.Column 1.18', 'H5P.QuestionSet 1.20', 'H5P.InteractiveBook 1.11'])('%s root response prepares two real nested MMC libraries without changing unrelated media or metadata', container => {
  const sources = [false, true].map(header => multimediaChoiceOwnedFixture({ header }).source);
  sources.forEach((source, index) => {
    source.parameters.l10n.checkAnswer = `Teacher ${index} "quoted" &amp; literal`;
    source.parameters.overallFeedback[0].feedback = `Feedback ${index} "quoted"`;
    for (const child of [...source.parameters.options.map(option => option.media), ...(source.parameters.media?.type ? [source.parameters.media.type] : [])]) child.params.title = `Image ${index} "quoted" &amp;amp; literal`;
  });
  const children = sources.map((source, index) => ({ library: source.library, params: source.parameters,
    subContentId: `${index + 1}1111111-aaaa-4bbb-8ccc-123456789abc`, metadata: source.metadata }));
  const column = { content: children.map(content => ({ content, useSeparator: 'auto' })) };
  const params = container.startsWith('H5P.Column') ? column : container.startsWith('H5P.QuestionSet') ? { questions: children }
    : { chapters: [{ library: 'H5P.Column 1.18', params: column }] };
  params.metadata = { title: 'Unrelated "metadata"', opaque: { library: sources[0].library, params: structuredClone(sources[0].parameters) } };
  const before = structuredClone(params), result = prepare(container, params, entry.descriptor);
  const actual = container.startsWith('H5P.Column') ? result.content.map(row => row.content)
    : container.startsWith('H5P.QuestionSet') ? result.questions : result.chapters[0].params.content.map(row => row.content);
  actual.forEach((child, index) => {
    expect(child.params).toEqual(prepare(sources[index].library, sources[index].parameters, entry.descriptor));
    expect(child.metadata).toBe(children[index].metadata); expect(child.subContentId).toBe(children[index].subContentId);
  });
  expect(result.metadata).toBe(params.metadata); expect(params).toEqual(before);
  expect(prepare(container, result, entry.descriptor)).toBe(result);
  expect(prepare(container, params, { ...entry.descriptor, patchVersion: 45 })).toBe(params);
});
test('subtype installs idempotently without replacing Text, Library or ShowWhen', () => {
  const context = {window:{}};vm.runInNewContext(script(),context);
  function Text(){} function Library(){} function ShowWhen(){}
  Text.prototype.validate=()=>true;
  const process=()=>{};
  context.window.H5PEditor={Text,Library,ShowWhen,widgets:{text:Text,showWhen:ShowWhen,library:Library},processSemanticsChunk:process};
  vm.runInNewContext(script(),context);const ns=context.window.H5PEditor,ctor=ns.widgets.createMultimediaChoicePlainText,scoped=ns.processSemanticsChunk;
  expect(ctor.prototype.validate).toBe(Text.prototype.validate);expect(ns.Text).toBe(Text);expect(ns.Library).toBe(Library);expect(ns.ShowWhen).toBe(ShowWhen);
  vm.runInNewContext(script(),context);expect(ns.processSemanticsChunk).toBe(scoped);expect(ns.widgets.createMultimediaChoicePlainText).toBe(ctor);
});
test('actual Lumi client response is specialized while raw MMC/Image server and global client semantics stay original', async () => {
  const rootUrl = new URL('../../h5p-libs/', import.meta.url), storage = new H5PServer.fsImplementations.FileLibraryStorage(rootUrl.pathname);
  const filenames = ['H5P.MultiMediaChoice-0.3/semantics.json','H5P.Image-1.1/semantics.json'];
  const before = await Promise.all(filenames.map(name => fs.readFile(new URL(name, rootUrl),'utf8')));
  const editor = new H5PServer.H5PEditor({load:async()=>undefined,save:async()=>{}},new H5PServer.H5PConfig(),storage,{},{});
  installMultimediaChoiceEditorSemantics(editor,()=>entry.descriptor);
  const data = await editor.getLibraryData('H5P.MultiMediaChoice',0,3,'en');
  expect(textFields(data.semantics).filter(({field})=>field.widget==='createMultimediaChoicePlainText')).toHaveLength(22);
  expect(await editor.libraryManager.getSemantics(library)).toEqual(entry.semantics);
  const image = await editor.getLibraryData('H5P.Image',1,1,'en');
  expect(image.semantics).toEqual(getStudioCatalog().libraries.get('H5P.Image 1.1').semantics);
  expect(await Promise.all(filenames.map(name=>fs.readFile(new URL(name,rootUrl),'utf8')))).toEqual(before);
});
