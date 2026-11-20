import crypto from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';
import { escapeHtml } from '../exportUtils.js';
import { readStudioLibraries } from '../h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { TEXT_DRAG_DROP_DEFINITION, normalizeTextDragDropContent, normalizeTextDragDropTask } from '../textDragDropContracts.js';

const html = value => `<p>${escapeHtml(value).replace(/\n/g, '<br>')}</p>`;
const wrappedCaptionTitle = 'Task instructions — wrapped text';
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
// Portable paragraph boundaries avoid native 1.14's nowrap label clipping and
// long unbroken strings. No CSS, media, source characters or spaces are added.
function wrappedText(value, budget) {
  const chunks = []; let current = '', units = 0;
  const flush = () => { if (current) chunks.push(current); current = ''; units = 0; };
  for (const { segment } of segmenter.segment(value)) {
    const emojiGlyphs = [...segment].filter(character => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(character)).length;
    const width = Math.max(1, emojiGlyphs * 2);
    if (segment.includes('\n')) { current += segment; flush(); continue; }
    if (units + width > budget) flush();
    current += segment; units += width;
  }
  flush();
  return { html: chunks.map(html).join(''), lines: Math.max(1, chunks.length) };
}
export function buildTextDragDropNativeParameters(input, { library = 'H5P.DragQuestion 1.14', taskText = 'Drag each item into the correct labeled drop zone.', layoutVersion = 2 } = {}) {
  if (!['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'].includes(library)) throw new Error('Use installed DragQuestion 1.14 or 1.15.');
  if (![1, 2].includes(layoutVersion)) throw new Error('Unsupported application text layout.');
  const { dropPairs } = normalizeTextDragDropContent(input), count = dropPairs.length;
  taskText = normalizeTextDragDropTask(taskText);
  // Layout 1 is retained only for recognizing already-reviewed native drafts.
  // Fresh generation/export always uses layout 2 with explicit label headroom.
  const legacy = layoutVersion === 1, caption = wrappedText(taskText, 38);
  const labels = dropPairs.map(pair => wrappedText(pair.dropZoneLabel, 18));
  const bankTexts = dropPairs.map(pair => wrappedText(pair.draggableText, 18));
  const headerHeight = 40 + (legacy ? Math.max(taskText.split('\n').length, Math.ceil(taskText.length / 85)) : caption.lines) * 24;
  // Native 1.14 flex paragraph margins cannot collapse: 20px line + 32px
  // paragraph margins, with padding. Labels use ordinary block paragraphs.
  const boxHeight = legacy ? 128 : Math.max(128, Math.max(...bankTexts.map(text => text.lines)) * 56 + 16);
  // Draggable CSS adds up to 0.8em of border/padding outside its declared box.
  // Every target must fit the largest item, including an incorrect placement.
  const zoneHeight = boxHeight + (legacy ? 0 : 16), zoneWidth = legacy ? 22 : 23;
  const labelHeights = labels.map(label => legacy ? 0 : label.lines * 48 + 16);
  const rowHeights = labelHeights.map(label => legacy ? 144 : label + zoneHeight + 24);
  const rowStarts = rowHeights.map((_row, index) => headerHeight + rowHeights.slice(0, index).reduce((total, height) => total + height, 0));
  const height = headerHeight + rowHeights.reduce((total, height) => total + height, 0) + 24;
  const y = row => 100 * (rowStarts[row] + labelHeights[row]) / height;
  const nativeText = (textHtml, title) => ({ library: 'H5P.AdvancedText 1.1', params: { text: textHtml }, subContentId: crypto.randomUUID(), metadata: { title, license: 'U' } });
  // Rotate the draggable bank so the initial row does not reveal each match.
  const bank = dropPairs.map((_pair, index) => (index + 1) % count);
  const parameters = { question: { settings: { size: { width: 840, height } }, task: {
    elements: [{ type: nativeText(legacy ? html(taskText) : caption.html, legacy ? 'Task instructions' : wrappedCaptionTitle), x: 4, y: 0, width: 48, height: (headerHeight - 16) / 16, dropZones: [], multiple: false, backgroundOpacity: 0 },
      ...bank.map((pairIndex, row) => ({ type: nativeText(legacy ? html(dropPairs[pairIndex].draggableText) : bankTexts[pairIndex].html, `Item ${row + 1}`), x: 4, y: y(row), width: 22, height: boxHeight / 16,
        dropZones: dropPairs.map((_pair, index) => String(index)), multiple: false, backgroundOpacity: 100 }))],
    dropZones: dropPairs.map((pair, index) => ({ label: legacy ? html(pair.dropZoneLabel) : labels[index].html, showLabel: true, x: 55, y: y(index), width: zoneWidth, height: zoneHeight / 16,
      correctElements: [String(bank.indexOf(index) + 1)], backgroundOpacity: 100, single: true, autoAlign: true,
      tipsAndFeedback: { tip: pair.tip ? html(pair.tip) : '', feedbackOnCorrect: `Correct match. ${pair.explanation}`, feedbackOnIncorrect: `This placement does not match the requested association. ${pair.explanation}` } }))
  } }, overallFeedback: [{ from: 0, to: 100, feedback: '' }], behaviour: { enableRetry: true, enableCheckButton: true, singlePoint: false, applyPenalties: true,
    enableScoreExplanation: true, showScorePoints: false, showTitle: false, dropZoneHighlighting: 'always', autoAlignSpacing: 2 } };
  return normalizeStudioParameters(library, parameters, readStudioLibraries());
}

export function convertTextDragDropToH5P(question) {
  const content = typeof question.toObject === 'function' ? question.toObject().content : question.content;
  return { library: TEXT_DRAG_DROP_DEFINITION.library,
    params: buildTextDragDropNativeParameters(content, { taskText: question.questionText }), subContentId: crypto.randomUUID(),
    metadata: { title: TEXT_DRAG_DROP_DEFINITION.label, contentType: TEXT_DRAG_DROP_DEFINITION.label, license: 'U' } };
}

const plain = (value, wrappedParagraphs = false) => {
  if (typeof value !== 'string') throw new Error('Native text associations require text.');
  return decodeHTML(sanitizeHtml(value.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, wrappedParagraphs ? '' : '\n'), { allowedTags: [], allowedAttributes: {} })).trim();
};
export function assertTextDragDropNoAuthoredMedia(parameters) {
  const inspect = value => {
    if (typeof value === 'string' && (/(?:https?:\/\/|www\.|javascript:|data:|file:\/\/)/i.test(value)
      || /<(?:img|audio|video|source|iframe|object|embed|svg|canvas)\b/i.test(value))) throw new Error('Text Drag and Drop cannot author URLs or media.');
    if (!value || typeof value !== 'object') return;
    if (typeof value.path === 'string') throw new Error('Text Drag and Drop cannot author media files.');
    for (const child of Object.values(value)) inspect(child);
  }; inspect(parameters);
  const background = parameters.question?.settings?.background;
  const emptyBackground = background && typeof background === 'object' && !Array.isArray(background) && !Object.keys(background).length;
  if (background !== undefined && !emptyBackground || parameters.question?.task?.elements?.some(element => element.type?.library !== 'H5P.AdvancedText 1.1'))
    throw new Error('Text Drag and Drop supports AdvancedText elements without a background image only.');
}
export function projectNativeTextDragDrop(parameters, { allowMissingExplanation = false } = {}) {
  assertTextDragDropNoAuthoredMedia(parameters);
  const task = parameters.question?.task, size = parameters.question?.settings?.size;
  if (!task || !Array.isArray(task.elements) || !Array.isArray(task.dropZones) || task.dropZones.length < 2 || task.dropZones.length > 6
    || !size || !Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) throw new Error('Invalid native text association task.');
  const draggables = task.elements.map((element, index) => ({ element, index })).filter(({ element }) => element.dropZones?.length);
  const captions = task.elements.filter(element => Array.isArray(element.dropZones) && !element.dropZones.length);
  if (captions.length !== 1 || draggables.length !== task.dropZones.length) throw new Error('Use one task caption and one draggable per labeled target.');
  const wrapped = captions[0].type?.metadata?.title === wrappedCaptionTitle;
  const indices = new Set(draggables.map(({ index }) => String(index))), used = new Set();
  for (const item of [...task.elements, ...task.dropZones]) {
    if (![item.x, item.y, item.width, item.height].every(Number.isFinite) || item.x < 0 || item.y < 0 || item.width <= 0 || item.height <= 0
      || item.x * size.width / 100 + item.width * 16 > size.width + 0.01 || item.y * size.height / 100 + item.height * 16 > size.height + 0.01)
      throw new Error('Native text association layout must stay inside its play area.');
  }
  for (const { element } of draggables) if (element.multiple !== false || new Set(element.dropZones).size !== task.dropZones.length
    || element.dropZones.length !== task.dropZones.length || element.dropZones.some(index => !/^(0|[1-9]\d*)$/.test(String(index)) || Number(index) >= task.dropZones.length))
    throw new Error('Every non-cloned text item must accept each labeled target.');
  const dropPairs = task.dropZones.map(zone => {
    if (zone.single !== true || zone.showLabel !== true || !Array.isArray(zone.correctElements) || zone.correctElements.length !== 1
      || !indices.has(String(zone.correctElements[0])) || used.has(String(zone.correctElements[0]))) throw new Error('Native text targets require unique one-to-one correct associations.');
    used.add(String(zone.correctElements[0]));
    const feedback = zone.tipsAndFeedback || {};
    const explanation = plain(feedback.feedbackOnCorrect ?? '').replace(/^Correct match\.\s*/i, '');
    for (const value of Object.values(feedback)) plain(value);
    return { draggableText: plain(task.elements[Number(zone.correctElements[0])].type.params.text, wrapped), dropZoneLabel: plain(zone.label, wrapped),
      tip: plain(feedback.tip ?? ''), explanation };
  });
  if (parameters.behaviour?.singlePoint !== false || parameters.behaviour?.applyPenalties !== true) throw new Error('Native text association scoring must count pairs and penalize incorrect placements.');
  const question = normalizeTextDragDropTask(plain(captions[0].type.params.text, wrapped));
  if (allowMissingExplanation) {
    const checked = normalizeTextDragDropContent({ dropPairs: dropPairs.map(pair => ({ ...pair, explanation: pair.explanation || 'Unconfigured feedback' })) });
    return { question, content: { dropPairs: checked.dropPairs.map((pair, index) => ({ ...pair, explanation: dropPairs[index].explanation })) } };
  }
  return { question, content: normalizeTextDragDropContent({ dropPairs }) };
}
