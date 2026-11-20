import crypto from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';
import { escapeHtml } from '../exportUtils.js';
import { readStudioLibraries } from '../h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { DATA_ACTIVITY_DEFINITIONS, normalizeDataActivityContent } from '../dataActivityContracts.js';

const html = value => `<p>${escapeHtml(value).replace(/\n/g, '<br>')}</p>`;
const plain = value => {
  if (typeof value !== 'string') throw new Error('Native activity parameters require text.');
  return decodeHTML(sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })).trim();
};
const colors = ['#2563eb', '#ea580c', '#059669', '#7c3aed', '#be123c', '#0e7490'];
const nativeDate = date => date.split('-').map(Number).join(',');
export const projectTimelineDate = date => {
  if (date === undefined || date === '') return '';
  if (typeof date !== 'string' || !/^\d{1,4}(?:,\d{1,2}){0,2}$/.test(date)) throw new Error('Only source-derived Gregorian year/month/day timeline dates are supported.');
  return date.split(',').map((part, index) => part.padStart(index === 0 ? 4 : 2, '0')).join('-');
};
let libraries;
export function buildDataActivityNativeParameters(type, input) {
  const content = normalizeDataActivityContent(type, input);
  switch (type) {
    case 'h5p-summary': return { intro: html(content.intro), summaries: content.statementGroups.map(group => ({
      summary: group.statements.map(html), tip: group.tip ? html(group.tip) : '' })), overallFeedback: [{ from: 0, to: 100, feedback: '' }] };
    case 'questionnaire': return { questionnaireElements: content.questionnaireItems.map((item, index) => ({
      library: { library: item.kind === 'open-ended' ? 'H5P.OpenEndedQuestion 1.0' : 'H5P.SimpleMultiChoice 1.1',
        params: item.kind === 'open-ended' ? { question: item.question, inputRows: '3' }
          : { question: item.question, inputType: item.kind === 'single-choice' ? 'radio' : 'checkbox', alternatives: item.choices.map(text => ({ text, feedback: {} })) },
        metadata: { title: `Questionnaire item ${index + 1}`, license: 'U' } }, requiredField: item.required })),
      successScreenOptions: { enableSuccessScreen: true, successMessage: 'You have completed the questionnaire.' } };
    case 'timeline': return { timeline: { headline: content.title, text: content.introduction ? html(content.introduction) : '',
      date: content.events.map(event => ({ startDate: nativeDate(event.startDate), ...(event.endDate ? { endDate: nativeDate(event.endDate) } : {}),
        headline: event.title, text: html(event.description), asset: {} })), asset: {}, height: 600, defaultZoomLevel: '0', language: 'en' } };
    case 'chart': return { graphMode: content.chartType === 'pie' ? 'pieChart' : 'barChart', figureDefinition: content.description,
      listOfTypes: content.data.map((row, index) => ({ text: row.label, value: row.value, color: colors[index % colors.length], fontColor: '#fff' })) };
    default: throw new Error('Unknown text/data activity converter.');
  }
}
export function convertDataActivityToH5P(question) {
  const definition = DATA_ACTIVITY_DEFINITIONS[question.type];
  const content = typeof question.toObject === 'function' ? question.toObject().content : question.content;
  return { library: definition.library, params: normalizeStudioParameters(definition.library, buildDataActivityNativeParameters(question.type, content), libraries ||= readStudioLibraries()),
    subContentId: crypto.randomUUID(), metadata: { title: definition.label, contentType: definition.label, license: 'U' } };
}
export function projectNativeDataActivity(type, params) {
  switch (type) {
    case 'h5p-summary': return { intro: plain(params.intro), statementGroups: params.summaries.map(group => ({ statements: group.summary.map(plain), tip: group.tip == null ? '' : plain(group.tip) })) };
    case 'questionnaire': return { questionnaireItems: params.questionnaireElements.map(item => {
      const child = item.library;
      if (child?.library === 'H5P.OpenEndedQuestion 1.0') return { kind: 'open-ended', question: plain(child.params.question), choices: [], required: item.requiredField };
      if (child?.library !== 'H5P.SimpleMultiChoice 1.1' || !['radio', 'checkbox'].includes(child.params.inputType)) throw new Error('Questionnaire requires its installed native survey children.');
      return { kind: child.params.inputType === 'radio' ? 'single-choice' : 'multiple-choice', question: plain(child.params.question), choices: child.params.alternatives.map(answer => plain(answer.text)), required: item.requiredField };
    }) };
    case 'timeline': return { title: plain(params.timeline.headline), introduction: plain(params.timeline.text ?? ''), events: params.timeline.date.map(event => ({
      startDate: projectTimelineDate(event.startDate), endDate: projectTimelineDate(event.endDate), title: plain(event.headline), description: plain(event.text ?? '') })) };
    case 'chart': {
      if (!['pieChart', 'barChart'].includes(params.graphMode)) throw new Error('Choose a native bar or pie chart.');
      return { chartType: params.graphMode === 'pieChart' ? 'pie' : 'bar', description: plain(params.figureDefinition), data: params.listOfTypes.map(row => ({ label: plain(row.text), value: row.value })) };
    }
    default: throw new Error('Unknown native text/data activity.');
  }
}
