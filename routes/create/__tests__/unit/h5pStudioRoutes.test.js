import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { imagePairOwnedFixture } from '../fixtures/imagePairOwnedFixture.js';
import { imageHotspotQuestionOwnedFixture } from '../fixtures/imageHotspotQuestionOwnedFixture.js';
import { multimediaChoiceOwnedFixture } from '../fixtures/multimediaChoiceOwnedFixture.js';
import { audioDictationOwnedFixture } from '../fixtures/audioDictationOwnedFixture.js';

const owner = '507f1f77bcf86cd799439011';
const findOne = jest.fn();
const find = jest.fn();
const create = jest.fn();
const removeRecord = jest.fn();
const complete = jest.fn();
const deleteContent = jest.fn();
const getJob = jest.fn();
const renderContent = jest.fn();
let signedIn = true;
jest.unstable_mockModule('../../services/studioGenerationJobs.js', () => ({
  default: { get: getJob, start: async (_owner, _id, work) => { await work(async () => {}); return {}; } },
  serializeStudioJob: value => value
}));
let parameters;
const editor = {
  render: jest.fn().mockResolvedValue({ scripts: [] }),
  getContent: jest.fn(async () => ({ params: { params: parameters } })),
  saveOrUpdateContentReturnMetaData: jest.fn(async (_id, params, metadata) => { parameters = params; return { id: '123', metadata }; }),
  deleteContent,
  contentManager: { contentFileExists: jest.fn().mockResolvedValue(true) }
};
jest.unstable_mockModule('../../models/H5PContent.js', () => ({ default: { find, findOne, create, deleteOne: removeRecord } }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne } }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, res, next) => {
  if (!signedIn) return res.status(401).json({ error: 'Login required' });
  req.user = { id: owner }; next();
} }));
jest.unstable_mockModule('../../services/llmService.js', () => ({ default: { streamCompletion: complete } }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: jest.fn() }));
jest.unstable_mockModule('../../services/lumiService.js', () => ({
  getEditor: () => editor, toLumiUser: user => user,
  getSystemUser: () => ({ id: 'system' }), finalizeContentOwnership: jest.fn(),
  getH5PExpressRouter: jest.fn(), importH5PContent: jest.fn(), renderContent
}));
const { default: router } = await import('../../controllers/h5pEditorController.js');
const app = express();
app.use(express.json());
app.use(router);
const body = { library: 'H5P.Chart 1.2', instructions: 'Create a chart of oaks 12 and pines 8.' };

describe('Studio AI REST boundary', () => {
  beforeEach(() => {
    signedIn = true;
    jest.clearAllMocks();
    findOne.mockReturnValue(null);
    complete.mockResolvedValue({ model: 'test', content: JSON.stringify({ title: 'Trees', params: {
      chartType: 'bar', description: 'Compare the source-reported tree counts.',
      data: [{ label: 'Oak', value: 12 }, { label: 'Pine', value: 8 }]
    } }) });
    create.mockImplementation(async value => ({ ...value, _id: 'record' }));
    editor.getContent.mockImplementation(async () => ({ params: { params: parameters } }));
  });

  test('owned Pair editor-model escapes task quotes only for the official input and leaves stored native media/settings/metadata unchanged', async () => {
    const source = imagePairOwnedFixture().source;
    source.parameters.taskDescription = 'Read "energy" &amp; the teacher pairs.';
    const before = structuredClone(source);
    findOne.mockResolvedValueOnce({ owner, lumiContentId: 'owned-pair' });
    editor.getContent.mockResolvedValueOnce({ library: source.library, params: { params: source.parameters, metadata: source.metadata } });
    const response = await request(app).get('/editor-model/owned-pair');
    expect(response.status).toBe(200);
    expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'owned-pair', owner });
    expect(response.body.data.model.params.taskDescription).toBe('Read &quot;energy&quot; &amp; the teacher pairs.');
    expect(response.body.data.model.params.cards).toEqual(before.parameters.cards);
    expect(response.body.data.model.params.behaviour).toBe(true);
    expect(response.body.data.model.metadata).toEqual(before.metadata);
    expect(source).toEqual(before); expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('a non-owned Pair editor-model cannot reach content or quote preparation', async () => {
    const response = await request(app).get('/editor-model/private-pair');
    expect(response.status).toBe(404);
    expect(editor.render).not.toHaveBeenCalled(); expect(editor.getContent).not.toHaveBeenCalled();
  });
  test('owned editor loads the scoped Pair text widget as executable JavaScript without private course data', async () => {
    const response = await request(app).get('/support/image-pair-task-text.js');
    expect(response.status).toBe(200); expect(response.headers['content-type']).toContain('application/javascript');
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.text).toContain('ns.widgets.createImagePairTaskText');
    expect(response.text).toContain('ns.Text.call'); expect(response.text).not.toContain(owner);
  });
  test('owned Find editor response prepares every editable native plain field without touching stored media, geometry, answers or metadata', async () => {
    const source = imageHotspotQuestionOwnedFixture().source, settings = source.parameters.imageHotspotQuestion.hotspotSettings;
    settings.taskDescription = 'Read "energy" &amp;amp; retain the target.';
    settings.hotspot[0].userSettings.feedbackText = 'Correct "teacher" feedback &amp;amp; literal.';
    settings.noneSelectedFeedback = 'Empty "teacher" feedback.';
    settings.l10n.retryText = 'Retry "teacher" task'; settings.l10n.closeText = 'Close "teacher" popup';
    source.parameters.scoreBarLabel = 'Teacher ":num" out of :total'; source.parameters.a11yRetry = 'Retry "teacher" selection';
    const before = structuredClone(source);
    findOne.mockResolvedValueOnce({ owner, lumiContentId: 'owned-find' });
    editor.getContent.mockResolvedValueOnce({ library: source.library, params: { params: source.parameters, metadata: source.metadata } });
    const response = await request(app).get('/editor-model/owned-find');
    expect(response.status).toBe(200); expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'owned-find', owner });
    const params = response.body.data.model.params, changed = params.imageHotspotQuestion.hotspotSettings;
    expect(changed.taskDescription).toBe('Read &quot;energy&quot; &amp;amp; retain the target.');
    expect(changed.hotspot[0].userSettings.feedbackText).toBe('Correct &quot;teacher&quot; feedback &amp;amp; literal.');
    expect(changed.noneSelectedFeedback).toBe('Empty &quot;teacher&quot; feedback.');
    expect(changed.l10n).toEqual({ retryText: 'Retry &quot;teacher&quot; task', closeText: 'Close &quot;teacher&quot; popup' });
    expect(params.scoreBarLabel).toBe('Teacher &quot;:num&quot; out of :total'); expect(params.a11yRetry).toBe('Retry &quot;teacher&quot; selection');
    expect(params.imageHotspotQuestion.backgroundImageSettings).toEqual(before.parameters.imageHotspotQuestion.backgroundImageSettings);
    expect(changed.hotspot[0].computedSettings).toEqual(settings.hotspot[0].computedSettings);
    expect(changed.hotspot.map(region => region.userSettings.correct)).toEqual([true, false]);
    expect(response.body.data.model.metadata).toEqual(before.metadata); expect(source).toEqual(before);
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('a foreign Find editor request cannot load content or prepare protected teacher fields', async () => {
    expect((await request(app).get('/editor-model/private-find')).status).toBe(404);
    expect(editor.render).not.toHaveBeenCalled(); expect(editor.getContent).not.toHaveBeenCalled();
  });
  test('Find editor support serves only the scoped real Text subtype as noncached JavaScript', async () => {
    const response = await request(app).get('/support/find-hotspot-plain-text.js');
    expect(response.status).toBe(200); expect(response.headers['content-type']).toContain('application/javascript');
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.text).toContain('ns.widgets.createImageHotspotQuestionPlainText');
    expect(response.text).toContain('ns.Text.call'); expect(response.text).not.toContain(owner);
  });
  test('MMC editor response protects all parameters while preparing only native plain input quotes', async () => {
    const source = multimediaChoiceOwnedFixture({ header: true }).source;
    source.parameters.question = '<p>Keep "rich body" &amp;amp; teacher task.</p>';
    source.parameters.l10n.result = 'Teacher ":num" of :total &amp;amp; literal';
    source.parameters.l10n.confirmRetry.header = 'Retry "teacher" task?';
    source.parameters.l10n.confirmRetry.body = '<p>Keep "HTML" &amp;amp; body.</p>';
    source.parameters.overallFeedback[0].feedback = 'Teacher "feedback" &amp;amp; literal';
    const images = [source.parameters.media.type, ...source.parameters.options.map(option => option.media)];
    for (const [index, child] of images.entries()) {
      for (const field of ['alt', 'title', 'contentName', 'expandImage', 'minimizeImage']) {
        child.params[field] = `Teacher ${index} "${field}" &amp;amp; literal`;
      }
    }
    const before = structuredClone(source), expected = structuredClone(source.parameters);
    expected.l10n.result = 'Teacher &quot;:num&quot; of :total &amp;amp; literal';
    expected.l10n.confirmRetry.header = 'Retry &quot;teacher&quot; task?';
    expected.overallFeedback[0].feedback = 'Teacher &quot;feedback&quot; &amp;amp; literal';
    for (const child of [expected.media.type, ...expected.options.map(option => option.media)]) {
      for (const field of ['alt', 'title', 'contentName', 'expandImage', 'minimizeImage']) {
        child.params[field] = child.params[field].replaceAll('"', '&quot;');
      }
    }
    findOne.mockResolvedValueOnce({ owner, lumiContentId: 'owned-mmc' });
    editor.getContent.mockResolvedValueOnce({ library: source.library, params: { params: source.parameters, metadata: source.metadata } });
    const response = await request(app).get('/editor-model/owned-mmc');
    expect(response.status).toBe(200); expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'owned-mmc', owner });
    expect(response.body.data.model.params).toEqual(expected);
    expect(response.body.data.model.metadata).toEqual(before.metadata); expect(source).toEqual(before);
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('MMC editor support is authenticated noncached JavaScript and foreign editor content is unavailable', async () => {
    const response = await request(app).get('/support/multimedia-choice-plain-text.js');
    expect(response.status).toBe(200); expect(response.headers['content-type']).toContain('application/javascript');
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.text).toContain('ns.widgets.createMultimediaChoicePlainText');
    expect(response.text).toContain('ns.Text.call'); expect(response.text).not.toContain(owner);
    expect((await request(app).get('/editor-model/private-mmc')).status).toBe(404);
    expect(editor.render).not.toHaveBeenCalled(); expect(editor.getContent).not.toHaveBeenCalled();
    signedIn = false;
    expect((await request(app).get('/support/multimedia-choice-plain-text.js')).status).toBe(401);
    expect((await request(app).get('/editor-model/owned-mmc')).status).toBe(401);
    expect(editor.render).not.toHaveBeenCalled(); expect(editor.getContent).not.toHaveBeenCalled();
  });
  test('Dictation1.3 editor response quotes only native plain fields while audio, transcript meaning, task HTML and metadata remain unchanged in storage', async () => {
    const source = audioDictationOwnedFixture().source;
    source.parameters.taskDescription = '<p>Keep "rich" teacher task &amp;amp; unchanged.</p>';
    source.parameters.sentences[0].text = 'Teacher "answer" &amp;amp; unchanged';
    source.parameters.sentences[0].description = 'Teacher "sentence"';
    source.parameters.l10n = { tryAgain: 'Retry "teacher" task' };
    const before = structuredClone(source), expected = structuredClone(source.parameters);
    expected.sentences[0].text = 'Teacher &quot;answer&quot; &amp;amp; unchanged';
    expected.sentences[0].description = 'Teacher &quot;sentence&quot;';
    expected.sentences[1].description = 'Teacher sentence 2 &quot;speaker&quot; &amp; source';
    expected.l10n.tryAgain = 'Retry &quot;teacher&quot; task';
    findOne.mockResolvedValueOnce({ owner, lumiContentId: 'owned-audio-dictation' });
    editor.getContent.mockResolvedValueOnce({ library: source.library, params: { params: source.parameters, metadata: source.metadata } });
    const response = await request(app).get('/editor-model/owned-audio-dictation');
    expect(response.status).toBe(200); expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'owned-audio-dictation', owner });
    expect(response.body.data.model.params).toEqual(expected);
    expect(response.body.data.model.metadata).toEqual(before.metadata);
    expect(source).toEqual(before); expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('legacy Dictation1.4 editor parameters are not reinterpreted as the new audio-owned type', async () => {
    const source = audioDictationOwnedFixture().source;
    source.parameters.sentences[0].text = 'Legacy "answer"';
    const before = structuredClone(source.parameters);
    findOne.mockResolvedValueOnce({ owner, lumiContentId: 'legacy-dictation' });
    editor.getContent.mockResolvedValueOnce({ library: 'H5P.Dictation 1.4', params: { params: source.parameters, metadata: source.metadata } });
    const response = await request(app).get('/editor-model/legacy-dictation');
    expect(response.status).toBe(200); expect(response.body.data.model.params).toEqual(before);
    expect(source.parameters).toEqual(before);
  });
  test('Dictation support requires authentication and a foreign editor request never loads private audio or transcripts', async () => {
    const response = await request(app).get('/support/audio-dictation-plain-text.js');
    expect(response.status).toBe(200); expect(response.headers['content-type']).toContain('application/javascript');
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.text).toContain('ns.widgets.createAudioDictationPlainText');
    expect(response.text).toContain('ns.Text.call'); expect(response.text).not.toContain(owner);
    expect((await request(app).get('/editor-model/foreign-dictation')).status).toBe(404);
    expect(editor.render).not.toHaveBeenCalled(); expect(editor.getContent).not.toHaveBeenCalled();
    signedIn = false;
    expect((await request(app).get('/support/audio-dictation-plain-text.js')).status).toBe(401);
    expect((await request(app).get('/editor-model/owned-dictation')).status).toBe(401);
    expect(editor.render).not.toHaveBeenCalled(); expect(editor.getContent).not.toHaveBeenCalled();
  });
  test.each(['H5P.Column 1.18', 'H5P.QuestionSet 1.20', 'H5P.InteractiveBook 1.11'])('owned %s editor-model prepares each nested MMC while preserving source native fields', async library => {
    const sources = [false, true].map(header => multimediaChoiceOwnedFixture({ header }).source);
    sources.forEach((source, index) => {
      source.parameters.l10n.result = `Teacher ${index} ":num" of :total &amp;amp; literal`;
      source.parameters.overallFeedback[0].feedback = `Teacher ${index} "feedback"`;
      source.parameters.options.forEach((option, child) => { option.media.params.alt = `Image ${index}.${child} "quoted" &amp;amp; literal`; });
    });
    const children = sources.map((source, index) => ({ library: source.library, params: source.parameters, metadata: source.metadata,
      subContentId: `${index + 1}1111111-aaaa-4bbb-8ccc-123456789abc` }));
    const column = { content: children.map(content => ({ content, useSeparator: 'auto' })) };
    const params = library.startsWith('H5P.Column') ? column : library.startsWith('H5P.QuestionSet') ? { questions: children }
      : { chapters: [{ library: 'H5P.Column 1.18', params: column, metadata: { title: 'Teacher chapter', license: 'CC BY' } }] };
    const metadata = { title: 'Teacher "container"', license: 'CC BY', authors: [{ name: 'Teacher', role: 'Author' }] };
    const before = structuredClone({ params, metadata });
    findOne.mockResolvedValueOnce({ owner, lumiContentId: 'owned-nested-mmc' });
    editor.getContent.mockResolvedValueOnce({ library, params: { params, metadata } });
    const response = await request(app).get('/editor-model/owned-nested-mmc');
    expect(response.status).toBe(200); expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'owned-nested-mmc', owner });
    const output = response.body.data.model.params;
    const actual = library.startsWith('H5P.Column') ? output.content.map(row => row.content)
      : library.startsWith('H5P.QuestionSet') ? output.questions : output.chapters[0].params.content.map(row => row.content);
    actual.forEach((child, index) => {
      expect(child.params.l10n.result).toBe(`Teacher ${index} &quot;:num&quot; of :total &amp;amp; literal`);
      expect(child.params.overallFeedback[0].feedback).toBe(`Teacher ${index} &quot;feedback&quot;`);
      child.params.options.forEach((option, position) => expect(option.media.params.alt).toBe(`Image ${index}.${position} &quot;quoted&quot; &amp;amp; literal`));
      expect(child.metadata).toEqual(children[index].metadata); expect(child.subContentId).toBe(children[index].subContentId);
      expect(child.params.options.map(option => option.correct)).toEqual(sources[index].parameters.options.map(option => option.correct));
    });
    expect(response.body.data.model.metadata).toEqual(metadata); expect({ params, metadata }).toEqual(before);
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('validates course filters and keeps every activity listing owner-scoped', async () => {
    const folderId = '507f1f77bcf86cd799439012';
    find.mockReturnValue({ sort: () => ({ limit: async () => [] }) });
    const response = await request(app).get(`/contents?folderId=${folderId}`);
    expect(response.status).toBe(200);
    expect(find).toHaveBeenCalledWith({ owner, folder: folderId });
    expect((await request(app).get('/contents?folderId=invalid')).status).toBe(400);
    expect((await request(app).get('/contents?quizId[$ne]=x')).status).toBe(400);
    expect(find).toHaveBeenCalledTimes(1);
  });
  test('exposes installed catalog without content or account details', async () => {
    const response = await request(app).get('/ai/catalog');
    expect(response.status).toBe(200);
    expect(response.body.data.types.length).toBeGreaterThan(30);
    expect(response.body.data.types[0]).not.toHaveProperty('directory');
  });
  test('answers a prompt-helper question without saving H5P content or generating a draft', async () => {
    complete.mockResolvedValueOnce({ content: JSON.stringify({ reply: 'What audience?', nextStep: 'continue', draft: '' }) });
    const requestBody = { messages: [{ role: 'user', content: 'Help me ask about energy' }], kind: 'single', layout: 'column',
      activityType: 'Multiple Choice', selectedQuestionTypes: [], evidenceSelected: false };
    const result = await request(app).post('/ai/brief').send(requestBody);
    expect(result.status).toBe(200);
    expect(result.body.data).toMatchObject({ nextStep: 'continue', draft: '' });
    expect(create).not.toHaveBeenCalled();
    expect((await request(app).post('/ai/brief').send({ ...requestBody, messages: [{ role: 'assistant', content: 'No user message' }] })).status).toBe(400);
    expect(complete).toHaveBeenCalledTimes(1);
  });
  test('grounds prompt helper context in selected objectives of an owned Learning Object', async () => {
    const quizId = '507f1f77bcf86cd799439012';
    const objectiveId = '507f1f77bcf86cd799439013';
    findOne.mockReturnValueOnce({ populate: () => ({ populate: async () => ({
      name: 'Forces', folder: '507f1f77bcf86cd799439014',
      learningObjectives: [{ _id: objectiveId, text: 'Explain net force' }]
    }) }) });
    complete.mockResolvedValueOnce({ content: JSON.stringify({ reply: 'I can see the selected objective.', nextStep: 'continue', draft: '' }) });
    const response = await request(app).post('/ai/brief').send({
      messages: [{ role: 'user', content: 'Help me teach forces' }], kind: 'single', layout: 'column',
      activityType: 'Multiple Choice', selectedQuestionTypes: [], evidenceSelected: true,
      quizId, objectiveIds: [objectiveId], materialIds: []
    });
    expect(response.status).toBe(200);
    expect(findOne).toHaveBeenCalledWith({ _id: quizId, createdBy: owner });
    expect(complete.mock.calls[0][0].prompt).toContain('Explain net force');
  });
  test('renders owned previews with the native toolbar and rejects non-owned content', async () => {
    expect((await request(app).get('/contents/private/preview')).status).toBe(404);
    expect(renderContent).not.toHaveBeenCalled();
    findOne.mockResolvedValue({ owner, lumiContentId: 'owned' });
    renderContent.mockResolvedValueOnce('<!doctype html><html></html>');
    const response = await request(app).get('/contents/owned/preview');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(renderContent).toHaveBeenCalledWith('owned', { id: owner }, {
      showFrame: true, showDownloadButton: true, showLicenseButton: true,
      showEmbedButton: false, showH5PIcon: true
    });
  });
  test('looks up receipts and their results only for the signed-in owner', async () => {
    getJob.mockResolvedValueOnce(null);
    expect((await request(app).get('/ai/jobs/another-request')).status).toBe(404);
    expect(getJob).toHaveBeenCalledWith(owner, 'another-request');
    getJob.mockResolvedValueOnce({ status: 'succeeded', contentId: 'deleted-or-not-owned' });
    const response = await request(app).get('/ai/jobs/owned-request');
    expect(response.body.data.content).toBeNull();
    expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'deleted-or-not-owned', owner });
  });
  test('source status neither exposes non-owned drafts nor deleted source quiz details', async () => {
    expect((await request(app).get('/contents/private/source')).status).toBe(404);
    findOne.mockResolvedValueOnce({ owner, quiz: '507f1f77bcf86cd799439012' });
    findOne.mockReturnValueOnce({ populate: () => ({ populate: async () => null }) });
    const response = await request(app).get('/contents/owned/source');
    expect(response.body.data.source).toEqual({ independent: true, quizId: null, folderId: null, title: null, state: 'unavailable' });
    expect(findOne).toHaveBeenLastCalledWith({ _id: '507f1f77bcf86cd799439012', createdBy: owner });
  });
  test('creates a separate compatible empty template without an AI call', async () => {
    const response = await request(app).post('/ai/template').send({ library: 'H5P.Dictation 1.3' });
    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ owner, source: 'editor', status: 'draft' }));
    expect(editor.saveOrUpdateContentReturnMetaData).toHaveBeenCalledWith(undefined, {}, expect.any(Object), 'H5P.Dictation 1.3', { id: owner });
    expect(complete).not.toHaveBeenCalled();
    const invalid = await request(app).post('/ai/template').send({ library: 'H5P.Dictation 1.4' });
    expect(invalid.status).toBe(400);
  });
  test('saves a new owned draft with bounded provenance, not a normal Quiz question', async () => {
    const response = await request(app).post('/ai/generate').send(body);
    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ owner, source: 'ai-studio', status: 'draft', aiGeneration: expect.objectContaining({ validation: 'structural' }) }));
    expect(response.body.data.content.contentId).toBe('123');
    expect(editor.saveOrUpdateContentReturnMetaData.mock.calls[0][1]).toMatchObject({
      graphMode: 'barChart', listOfTypes: [{ text: 'Oak', value: 12 }, { text: 'Pine', value: 8 }]
    });
    expect(JSON.stringify(create.mock.calls)).not.toContain(body.instructions);
  });
  test('rejects a non-owned template before reading Lumi files or calling the model', async () => {
    const response = await request(app).post('/ai/generate').send({ ...body, templateContentId: 'someone-elses' });
    expect(response.status).toBe(404);
    expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'someone-elses', owner });
    expect(editor.getContent).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
  });
  test('rejects invalid quiz ids and media requirements without AI cost', async () => {
    expect((await request(app).post('/ai/generate').send({ ...body, quizId: 'bad' })).status).toBe(400);
    const response = await request(app).post('/ai/generate').send({ ...body, library: 'H5P.MemoryGame 1.3' });
    expect(response.status).toBe(400);
    expect(complete).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
  test('rolls back Lumi content if Mongo ownership cannot be created', async () => {
    create.mockRejectedValueOnce(new Error('Database unavailable'));
    const response = await request(app).post('/ai/generate').send(body);
    expect(response.status).toBe(502);
    expect(deleteContent).toHaveBeenCalledWith('123', { id: 'system' });
    expect(response.body.error.message).not.toContain('Database unavailable');
  });
  test('does not save an incomplete media template even if browser validation allows it', async () => {
    findOne.mockResolvedValue({ owner, save: jest.fn() });
    const response = await request(app).patch('/contents/123').send({ library: 'H5P.Dictation 1.3', params: { metadata: { title: 'Incomplete template' }, params: {} } });
    expect(response.status).toBe(400);
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
});
