import crypto from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import { escapeHtml } from '../exportUtils.js';
import { readStudioLibraries } from '../h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { TEXT_LESSON_DEFINITIONS, normalizeTextLessonContent } from '../textLessonContracts.js';

const html = text => `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
const plain = text => sanitizeHtml(String(text ?? ''), { allowedTags: [], allowedAttributes: {} }).trim();
const bodyText = text => plain(String(text ?? '').replace(/^\s*<h2>[\s\S]*?<\/h2>/i, ''));
const advancedText = (text, title) => ({ library: 'H5P.AdvancedText 1.1', params: { text }, metadata: { title } });
let libraries;
export function buildTextLessonNativeParameters(type, input, questionText = '') {
  const content = normalizeTextLessonContent(type, input, { strict: false });
  switch (type) {
    case 'structure-strip': return { taskDescription: html(questionText), sections: content.sections.map(section => ({ ...section, description: html(section.description) })), behaviour: {} };
    case 'cornell-notes': return { headline: questionText, instructions: html(questionText), exerciseContent: advancedText(html(content.readingText), 'Course reading'),
      notesFields: { recallPlaceholder: content.cuePrompt, notesPlaceholder: content.notesPrompt, summaryPlaceholder: content.summaryPrompt } };
    case 'information-wall': return { infoWall: { header: questionText, propertiesGroup: { properties: content.properties.map(label => ({ label, showLabel: true, searchInProperty: true, styling: {} })), dummy: 'Text properties' },
      panels: content.panels.map(panel => ({ panelTitle: panel.title, entries: panel.entries.map(html) })), behaviour: { useFallbackImage: false, offerFilterField: true } } };
    case 'personality-quiz': return { titleScreen: { title: { text: questionText || 'Reflection outcomes', display: true }, skip: false },
      personalities: content.personalities,
      questions: content.personalityQuestions.map(item => ({ text: item.question, answers: item.answers.map(answer => ({ text: answer.text, personality: answer.personalities.join(', ') })) })),
      resultScreen: { animation: 'none', imagePosition: 'inline' } };
    case 'advent-calendar': return { modeDoorImage: 'manual', doors: content.doors.map(door => ({ type: 'text', text: advancedText(`<h2>${escapeHtml(door.title)}</h2>${html(door.text)}`, door.title) })),
      behaviour: { modeDoorPlacement: 'fixed', doorPlacementRatio: '6x4', randomize: false, designMode: true }, visuals: {}, audio: {} };
    case 'impressive-presentation': return { viewsGroup: { views: content.slides.map((slide, index) => ({
      action: advancedText(`<h2>${escapeHtml(slide.title)}</h2>${html(slide.text)}`, slide.title),
      positioning: { x: index * 1000, y: 0, z: 0 }, backgroundGroup: { transparentBackground: true },
      ordering: { includeInPath: true, uniqueId: index, userDefinedName: slide.title } })), perspectiveRatio: 1 } };
    case 'kewar-code': return { codeType: 'text', introduction: html(questionText), text: content.encodedText };
    case 'game-map': {
      const elements = content.stages.map((stage, index) => ({ id: `create-stage-${index + 1}`, type: 'stage', label: stage.title, canBeStartStage: index === 0,
        time: {}, accessRestrictions: {}, alwaysVisible: true, neighbors: [index - 1, index + 1].filter(i => i >= 0 && i < content.stages.length).map(String),
        telemetry: { x: String(content.stages.length === 1 ? 50 : 10 + index * 80 / (content.stages.length - 1)), y: '50', height: '12', width: '12' },
        contentsList: [{ dummy: false, contentType: { library: 'H5P.MultiChoice 1.16', metadata: { title: stage.title }, params: {
          question: html(stage.question), answers: stage.options.map(option => ({ text: html(option.text), correct: option.isCorrect,
            tipsAndFeedback: { chosenFeedback: html(option.isCorrect ? stage.explanation : `Review why this option does not answer the checkpoint. ${stage.explanation}`),
              notChosenFeedback: html(option.isCorrect ? `This is the expected answer to the checkpoint. ${stage.explanation}` : 'Leaving this distractor unselected is appropriate.') } })),
          overallFeedback: [{ from: 0, to: 100, feedback: html(stage.explanation) }], behaviour: { type: 'single', randomAnswers: true, enableRetry: true, enableSolutionsButton: true, enableCheckButton: true } } } }] }));
      return { showTitleScreen: false, headline: questionText, gamemapSteps: { backgroundImageSettings: {}, gamemap: { elements,
        paths: elements.slice(1).map((_, index) => ({ from: index, to: index + 1, visualsType: 'global' })) } },
        visual: { misc: { dummy: false, useAnimation: false } }, behaviour: { finishScore: elements.length, enableRetry: true, map: { roaming: 'complete', fog: 'all' } },
        endScreen: { overallFeedback: [{ from: 0, to: 100, feedback: 'Review your checkpoint results.' }] } };
    }
  }
}
export function convertTextLessonToH5P(question) {
  const type = question.type, definition = TEXT_LESSON_DEFINITIONS[type];
  const content = typeof question.toObject === 'function' ? question.toObject().content : question.content;
  return { library: definition.library, params: normalizeStudioParameters(definition.library, buildTextLessonNativeParameters(type, content, question.questionText), libraries ||= readStudioLibraries()),
    subContentId: crypto.randomBytes(16).toString('hex'), metadata: { contentType: definition.label, title: definition.label, license: 'U' } };
}
/** A limited text projection validates native template edits without rewriting
 * their accepted layout, subcontent IDs, interface settings or text parameters.
 */
export function projectNativeTextLesson(type, params) {
  switch (type) {
    case 'structure-strip': return { sections: params.sections.map(section => ({ title: plain(section.title), description: plain(section.description), weight: section.weight })) };
    case 'cornell-notes': {
      if (params.exerciseContent?.library !== 'H5P.AdvancedText 1.1') throw new Error('Cornell text generation requires a text reading.');
      return { readingText: plain(params.exerciseContent.params.text), cuePrompt: params.notesFields.recallPlaceholder, notesPrompt: params.notesFields.notesPlaceholder, summaryPrompt: params.notesFields.summaryPlaceholder };
    }
    case 'information-wall': return { properties: params.infoWall.propertiesGroup.properties.map(property => plain(property.label)), panels: params.infoWall.panels.map(panel => ({ title: plain(panel.panelTitle), entries: panel.entries.map(plain) })) };
    case 'personality-quiz': return { personalities: params.personalities.map(personality => ({ name: plain(personality.name), description: plain(personality.description) })),
      personalityQuestions: params.questions.map(item => ({ question: plain(item.text), answers: item.answers.map(answer => ({ text: plain(answer.text), personalities: answer.personality.split(',').map(name => name.trim()) })) })) };
    case 'advent-calendar': return { doors: params.doors.map(door => {
      if (door.type !== 'text' || door.text?.library !== 'H5P.AdvancedText 1.1') throw new Error('Every calendar door must contain text.');
      return { title: plain(door.text.metadata?.title || 'Learning step'), text: bodyText(door.text.params.text) };
    }) };
    case 'impressive-presentation': return { slides: params.viewsGroup.views.map(view => {
      if (view.action?.library !== 'H5P.AdvancedText 1.1') throw new Error('Presentation slides must contain text.');
      return { title: plain(view.ordering.userDefinedName || view.action.metadata?.title || 'Slide'), text: bodyText(view.action.params.text) };
    }) };
    case 'kewar-code': if (params.codeType !== 'text') throw new Error('Only plain-text QR payloads are supported.'); return { encodedText: params.text };
    case 'game-map': return { stages: params.gamemapSteps.gamemap.elements.map(element => {
      if (element.specialStageType || element.contentsList?.length !== 1 || element.contentsList[0].contentType.library !== 'H5P.MultiChoice 1.16') throw new Error('Game Map stages require one text multiple-choice checkpoint.');
      const mc = element.contentsList[0].contentType.params;
      return { title: plain(element.label), question: plain(mc.question), options: mc.answers.map(answer => ({ text: plain(answer.text), isCorrect: answer.correct })),
        explanation: plain(mc.overallFeedback?.[0]?.feedback || mc.answers.find(answer => answer.correct)?.tipsAndFeedback?.chosenFeedback) };
    }) };
  }
}
