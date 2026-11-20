import crypto from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';
import { escapeHtml } from '../exportUtils.js';
import { readStudioLibraries } from '../h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { PRACTICE_PRESENTATION_DEFINITIONS, normalizePracticePresentationContent, normalizePracticePresentationReadContent } from '../practicePresentationContracts.js';

const html = text => `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
const plain = value => { if (typeof value !== 'string') throw new Error('Native reading content requires text.');
  return decodeHTML(sanitizeHtml(value.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n'), { allowedTags: [], allowedAttributes: {} })).trim(); };
export function buildPracticePresentationNativeParameters(type, input) {
  const content = normalizePracticePresentationContent(type, input);
  if (type === 'arithmetic-quiz') return { ...content };
  return { presentation: { slides: content.slides.map(slide => ({ elements: [{ x: 5, y: 5, width: 90, height: 85,
    action: { library: 'H5P.AdvancedText 1.1', params: { text: `<h2>${escapeHtml(slide.title)}</h2>${html(slide.text)}` }, subContentId: crypto.randomUUID(),
      metadata: { title: slide.title, license: 'U' } }, title: slide.title, backgroundOpacity: 0, displayAsButton: false, invisible: false }],
    keywords: [{ main: slide.title, subs: [] }] })), keywordListEnabled: true },
    override: { activeSurface: false, hideSummarySlide: true, showSolutionButton: 'off', retryButton: 'off', enablePrintButton: false } };
}
let libraries;
export function convertPracticePresentationToH5P(question) {
  const definition = PRACTICE_PRESENTATION_DEFINITIONS[question.type];
  const content = typeof question.toObject === 'function' ? question.toObject().content : question.content;
  const readContent = normalizePracticePresentationReadContent(question.type, content);
  return { library: definition.library, params: normalizeStudioParameters(definition.library, buildPracticePresentationNativeParameters(question.type, readContent), libraries ||= readStudioLibraries()),
    subContentId: crypto.randomUUID(), metadata: { title: definition.label, contentType: definition.label, license: 'U' } };
}
export function projectNativePracticePresentation(type, params) {
  if (type === 'arithmetic-quiz') return { intro: plain(params.intro ?? ''), quizType: params.quizType, arithmeticType: params.arithmeticType ?? 'addition',
    equationType: params.equationType ?? 'intermediate', useFractions: params.useFractions ?? false, maxQuestions: params.maxQuestions };
  if (type !== 'course-presentation' || !Array.isArray(params.presentation?.slides)) throw new Error('Course Presentation needs native reading slides.');
  return { slides: params.presentation.slides.map((slide, index) => {
    if (!Array.isArray(slide.elements) || !slide.elements.length || slide.elements.some(element => element.action?.library !== 'H5P.AdvancedText 1.1'
      || typeof element.action.params?.text !== 'string' || element.displayAsButton || element.invisible))
      throw new Error('This Course Presentation path supports visible AdvancedText reading elements only.');
    const texts = slide.elements.map(element => element.action.params.text), heading = texts[0].match(/^\s*<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
    return { title: heading ? plain(heading[1]) : plain(slide.keywords?.[0]?.main || slide.elements[0].title || `Slide ${index + 1}`),
      text: texts.map((text, textIndex) => plain(!textIndex && heading ? text.slice(heading[0].length) : text)).filter(Boolean).join('\n') };
  }) };
}
