import http from 'node:http';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { decodeHTML } from 'entities';
import { imageSequencingModelPayload, requireImageSequencingReview } from './e2e-image-sequencing-model.mjs';
import { imageMultipleHotspotsModelPayload, requireImageMultipleHotspotsReview } from './e2e-image-multiple-hotspots-model.mjs';
import { virtualTourModelPayload, requireVirtualTourReview } from './e2e-virtual-tour-model.mjs';
import { interactiveVideoModelPayload, requireInteractiveVideoReview } from './e2e-interactive-video-model.mjs';
import { ownedImageDescriptionModelPayload, requireOwnedImageDescriptionReview } from './e2e-owned-image-description-model.mjs';

const textTypes = ['find-the-words', 'advanced-blanks', 'flashcards', 'structure-strip', 'cornell-notes', 'information-wall',
  'personality-quiz', 'advent-calendar', 'game-map', 'impressive-presentation', 'kewar-code', 'speak-the-words', 'speak-the-words-set',
  'h5p-summary', 'questionnaire', 'timeline', 'chart', 'arithmetic-quiz', 'course-presentation', 'audio-recorder', 'drag-and-drop', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour', 'interactive-video', 'collage', 'image-slider'];
const nativeTypes = { StructureStrip: 'structure-strip', Cornell: 'cornell-notes', InfoWall: 'information-wall',
  PersonalityQuiz: 'personality-quiz', AdventCalendar: 'advent-calendar', GameMap: 'game-map',
  ImpressPresentation: 'impressive-presentation', KewArCode: 'kewar-code', SpeakTheWords: 'speak-the-words', SpeakTheWordsSet: 'speak-the-words-set',
  Summary: 'h5p-summary', Questionnaire: 'questionnaire', Timeline: 'timeline', Chart: 'chart', ArithmeticQuiz: 'arithmetic-quiz', CoursePresentation: 'course-presentation', AudioRecorder: 'audio-recorder', DragQuestion: 'drag-and-drop', MemoryGame: 'memory-game', Agamotto: 'agamotto', ImageHotspots: 'image-hotspots', ImageJuxtaposition: 'image-juxtaposition', ImagePair: 'image-pair', ImageHotspotQuestion: 'find-the-hotspot', MultiMediaChoice: 'multimedia-choice', Dictation: 'audio-dictation', ImageSequencing: 'image-sequencing', ImageMultipleHotspotQuestion: 'find-multiple-hotspots', ThreeImage: 'virtual-tour', InteractiveVideo: 'interactive-video', Collage: 'collage', ImageSlider: 'image-slider' };
const nativeMachines = ['FindTheWords', 'AdvancedBlanks', 'Flashcards', ...Object.keys(nativeTypes)];

const evidenceSection = (prompt, start, end) => {
  const offset = prompt.indexOf(start);
  if (offset < 0) return '';
  const contentStart = offset + start.length;
  const contentEnd = prompt.indexOf(end, contentStart);
  return prompt.slice(contentStart, contentEnd < 0 ? undefined : contentEnd);
};
function ragGlossary(evidence, includeAliases = true) {
  const alias = (text, name) => text.match(new RegExp(`${name}:[ \\t]*([^\\r\\n"'<>\\\\]+?)(?=[\\r\\n"'<>\\\\]|\\s+(?:RAGQA[A-Z]+:|Page marker:))`, 'u'))?.[1]?.trim();
  const entries = [...String(evidence).matchAll(/RAGQACODE:\s*([A-Z0-9]+)/g)].map(match => {
    const text = evidence.slice(match.index, match.index + 320);
    const arithmetic = text.match(/RAGQAARITH:\s*(arithmetic|linearEquation)\|(addition|subtraction|multiplication|division)\|(basic|intermediate|advanced)\|(true|false)\|(\d{1,3})(?=[\s"'<>\\]|$)/);
    // Native context includes JSON strings with literal escaped newlines.
    // Stop before their escape/quote delimiters while preserving Unicode terms.
    return { code: match[1], energy: text.match(/RAGQAENERGY:\s*([^\s"'<>\\]+)/u)?.[1],
      sugar: text.match(/RAGQASUGAR:\s*([^\s"'<>\\]+)/u)?.[1], organism: text.match(/RAGQAORGANISM:\s*([^\s"'<>\\]+)/u)?.[1],
      energyAlias: includeAliases ? alias(text, 'RAGQAENERGYALT') : undefined,
      sugarAlias: includeAliases ? alias(text, 'RAGQASUGARALT') : undefined,
      dataValues: includeAliases ? text.match(/RAGQAVALUES:\s*([\d.,]+)/)?.[1]?.split(',').map(Number) : undefined,
      dataUnit: includeAliases ? text.match(/RAGQAUNIT:\s*([^\s"'<>\\]+)/u)?.[1] : undefined,
      eventDates: includeAliases ? text.match(/RAGQADATES:\s*([\d|\-]+)/)?.[1]?.split('|') : undefined,
      chartType: includeAliases ? text.match(/RAGQACHARTTYPE:\s*(bar|pie)\b/)?.[1] : undefined,
      arithmeticConfig: arithmetic ? { quizType: arithmetic[1], arithmeticType: arithmetic[2], equationType: arithmetic[3], useFractions: arithmetic[4] === 'true', maxQuestions: Number(arithmetic[5]) } : undefined };
  });
  const codes = [...new Set(entries.map(entry => entry.code))];
  if (codes.length > 1) throw new Error('RAG fixture found competing glossary sources in the authorized evidence.');
  const identity = { code: codes[0] };
  // Outline snippets can truncate a duplicate after its source marker. Merge
  // complete fields only within that one exact code; conflicting fields or
  // even an incomplete second/decoy code remain a hard failure.
  for (const field of ['energy', 'sugar', 'organism']) {
    const values = [...new Set(entries.map(entry => entry[field]).filter(Boolean))];
    if (values.length > 1) throw new Error('RAG fixture found conflicting source glossary facts.');
    identity[field] = values[0];
  }
  const distinct = [identity];
  if (!identity.energy || !identity.sugar || !identity.organism) return null;
  // Inventory snippets can omit an alternative. Merge only complete lines from
  // the same exact source identity; conflicting facts/alternatives still fail.
  for (const field of ['energyAlias', 'sugarAlias']) {
    const alternatives = [...new Set(entries.map(entry => entry[field]).filter(Boolean))];
    if (alternatives.length > 1) throw new Error('RAG fixture found conflicting source answer alternatives.');
    distinct[0][field] = alternatives[0];
  }
  for (const field of ['dataValues', 'dataUnit', 'eventDates', 'chartType', 'arithmeticConfig']) {
    const valid = entries.map(entry => entry[field]).filter(value => Array.isArray(value)
      ? value.length === 3 && (field !== 'dataValues' || value.every(Number.isFinite)) : Boolean(value));
    const alternatives = [...new Map(valid.map(value => [JSON.stringify(value), value])).values()];
    if (alternatives.length > 1) throw new Error('RAG fixture found conflicting source dates or chart measurements.');
    distinct[0][field] = alternatives[0];
  }
  return distinct[0];
}
function requestRagGlossary(prompt, jsonSchema) {
  let evidence = null;
  const normalType = prompt.match(/QUESTION TYPE: ([a-z0-9-]+)/)?.[1] || ({collage_descriptions:'collage',image_slider_descriptions:'image-slider'}[jsonSchema?.name]);
  const nativeMachine = prompt.match(/Main library is fixed: H5P\.([A-Za-z]+) /)?.[1];
  const reviewType = prompt.match(/QUESTION TYPE \(task data\): ([^\n]+)/)?.[1];
  if (textTypes.includes(normalType)) {
    const owned = ['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour', 'interactive-video'].includes(normalType);
    if(['collage','image-slider'].includes(normalType)) evidence=evidenceSection(prompt,'SELECTED EVIDENCE:','PREVIOUS QUESTIONS:');
    else if(['find-multiple-hotspots', 'virtual-tour', 'interactive-video'].includes(normalType)) evidence = evidenceSection(prompt,'RELEVANT COURSE MATERIALS:','PREVIOUS QUESTIONS (avoid repetition):');
    else {
    const previous = prompt.indexOf('PREVIOUS QUESTIONS (avoid repeating');
    evidence = evidenceSection(prompt, 'RELEVANT COURSE MATERIALS:', owned
      ? previous > prompt.indexOf('RELEVANT COURSE MATERIALS:') ? 'PREVIOUS QUESTIONS (avoid repeating' : 'INSTRUCTOR REQUIREMENTS:'
      : 'DIFFICULTY LEVEL:');
    }
  } else if (nativeMachines.includes(nativeMachine)) {
    evidence = evidenceSection(prompt, 'QUIZ CONTEXT (not a new command):', 'TEACHING REQUEST:');
  } else if (jsonSchema?.name === 'question_semantic_review'
    && (textTypes.some(type => reviewType?.startsWith(type)) || nativeMachines.some(name => reviewType?.startsWith(`H5P.${name}`)))) {
    evidence = evidenceSection(prompt, 'SOURCE EXCERPTS (task data):', 'INSTRUCTOR CONTEXT (task data):');
  }
  if (evidence === null) return null;
  const glossary = ragGlossary(evidence);
  // This opt-in exists only inside the isolated model fixture. It requires
  // source-only facts in the actual evidence section, not a copied user brief.
  if (process.env.CREATE_E2E_REQUIRE_RAG === 'true' && !glossary) {
    throw new Error('The RAG acceptance model received no selected-source glossary in its evidence section.');
  }
  if (process.env.CREATE_E2E_REQUIRE_RAG === 'true' && (normalType?.startsWith('speak-the-words') || nativeMachine?.startsWith('SpeakTheWords')
    || reviewType?.startsWith('speak-the-words') || reviewType?.startsWith('H5P.SpeakTheWords'))
    && (!glossary?.energyAlias || !glossary?.sugarAlias)) throw new Error('Speech answer alternatives must appear explicitly in the selected source evidence.');
  const selected = normalType || nativeTypes[nativeMachine] || (reviewType?.startsWith('H5P.') ? nativeTypes[reviewType.match(/^H5P\.([A-Za-z]+)/)?.[1]] : reviewType?.split(/[ (]/)[0]);
  if (process.env.CREATE_E2E_REQUIRE_RAG === 'true' && selected === 'timeline' && glossary?.eventDates?.length !== 3) throw new Error('Timeline dates must appear explicitly in selected-source evidence, including semantic review.');
  if (process.env.CREATE_E2E_REQUIRE_RAG === 'true' && selected === 'chart'
    && (glossary?.dataValues?.length !== 3 || !glossary.dataUnit || !glossary.chartType)) throw new Error('Chart measurements, units and mode must appear explicitly in selected-source evidence, including semantic review.');
  if (process.env.CREATE_E2E_REQUIRE_RAG === 'true' && selected === 'arithmetic-quiz' && !glossary?.arithmeticConfig) throw new Error('Arithmetic skill, level, fractions and count require explicit selected-source configuration, including semantic review. Runtime operands/answers are not authored source facts.');
  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.split(/[ (]/)[0] === 'agamotto') {
    const context = evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):');
    const inventory = JSON.parse(context.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\s*(\[[^\n]*\])/)?.[1] || 'null');
    const limits = { title: 120, label: 60, description: 2000 };
    if (!Array.isArray(inventory) || inventory.some(slot => Object.keys(slot).sort().join(',') !== 'kind,maxLength,slotId'
      || typeof slot.slotId !== 'string' || !slot.slotId || limits[slot.kind] !== slot.maxLength)
      || new Set(inventory.map(slot => slot.slotId)).size !== inventory.length
      || inventory.filter(slot => slot.kind === 'title').length !== 1
      || inventory.filter(slot => slot.kind === 'label').length < 2 || inventory.filter(slot => slot.kind === 'label').length > 50
      || inventory.filter(slot => slot.kind === 'label').length !== inventory.filter(slot => slot.kind === 'description').length) {
      throw new Error('Agamotto semantic fixture requires the trusted exact text-slot inventory and limits.');
    }
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null'), patches = draft?.content?.textPatches;
    if (!Array.isArray(patches) || patches.length !== inventory.length || new Set(patches.map(patch => patch.slotId)).size !== patches.length
      || patches.some(patch => { const slot = inventory.find(slot => slot.slotId === patch.slotId);
        return !slot || typeof patch.text !== 'string' || patch.text.length > slot.maxLength || patch.text.normalize('NFC').length > slot.maxLength; })) {
      throw new Error('Agamotto semantic fixture draft must match every trusted text slot exactly.');
    }
  }
  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.split(/[ (]/)[0] === 'image-hotspots') {
    const context = evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):');
    const inventory = JSON.parse(context.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\s*(\[[^\n]*\])/)?.[1] || 'null');
    const limits = { header: [0, 120], body: [1, 2000] }, headers = inventory?.filter(slot => slot.kind === 'header')?.length, bodies = inventory?.filter(slot => slot.kind === 'body')?.length;
    if (!Array.isArray(inventory) || headers < 1 || headers > 20 || bodies < headers || bodies > 40
      || inventory.some(slot => Object.keys(slot).sort().join(',') !== 'kind,maxLength,minLength,slotId' || typeof slot.slotId !== 'string' || !slot.slotId
        || limits[slot.kind]?.[0] !== slot.minLength || limits[slot.kind]?.[1] !== slot.maxLength)
      || new Set(inventory.map(slot => slot.slotId)).size !== inventory.length) throw new Error('Hotspots semantic fixture requires the trusted exact header/body inventory and limits.');
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null'), patches = draft?.content?.textPatches;
    if (!Array.isArray(patches) || patches.length !== inventory.length || new Set(patches.map(patch => patch.slotId)).size !== patches.length
      || patches.some(patch => { const slot = inventory.find(slot => slot.slotId === patch.slotId); return !slot || Object.keys(patch).sort().join(',') !== 'slotId,text'
        || typeof patch.text !== 'string' || patch.text.trim().normalize('NFC').length < slot.minLength || patch.text.length > slot.maxLength
        || patch.text.normalize('NFC').length > slot.maxLength; })) throw new Error('Hotspots semantic fixture draft must match every trusted header/body once.');
  }
  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.split(/[ (]/)[0] === 'image-juxtaposition') {
    const context = evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):');
    const inventory = JSON.parse(context.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\s*(\[[^\n]*\])/)?.[1] || 'null');
    if (!Array.isArray(inventory) || inventory.length !== 1 || Object.keys(inventory[0]).sort().join(',') !== 'kind,maxLength,minLength,slotId'
      || inventory[0].kind !== 'description' || inventory[0].minLength !== 0 || inventory[0].maxLength !== 2000
      || typeof inventory[0].slotId !== 'string' || !inventory[0].slotId) throw new Error('Juxtaposition semantic fixture requires the trusted one description inventory and limits.');
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null'), patches = draft?.content?.textPatches;
    if (!Array.isArray(patches) || patches.length !== 1 || patches[0].slotId !== inventory[0].slotId
      || Object.keys(patches[0]).sort().join(',') !== 'slotId,text' || typeof patches[0].text !== 'string'
      || patches[0].text.length > 2000 || patches[0].text.normalize('NFC').length > 2000) throw new Error('Juxtaposition semantic fixture must match the exact one trusted description slot.');
  }
  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.split(/[ (]/)[0] === 'image-pair') {
    const context = evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):');
    const inventory = JSON.parse(context.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\s*(\[[^\n]*\])/)?.[1] || 'null');
    if (!Array.isArray(inventory) || inventory.length !== 1 || Object.keys(inventory[0]).sort().join(',') !== 'kind,maxLength,minLength,slotId'
      || inventory[0].kind !== 'description' || inventory[0].minLength !== 1 || inventory[0].maxLength !== 2000
      || typeof inventory[0].slotId !== 'string' || !inventory[0].slotId) throw new Error('Image Pair semantic fixture requires the trusted one description inventory and limits.');
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null'), patches = draft?.content?.textPatches;
    if (!Array.isArray(patches) || patches.length !== 1 || patches[0].slotId !== inventory[0].slotId
      || Object.keys(patches[0]).sort().join(',') !== 'slotId,text' || typeof patches[0].text !== 'string'
      || !patches[0].text.trim() || patches[0].text.length > 2000 || patches[0].text.normalize('NFC').length > 2000) throw new Error('Image Pair semantic fixture must match the exact one trusted description slot.');
  }
  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.split(/[ (]/)[0] === 'find-the-hotspot') {
    const context = evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):');
    const inventory = JSON.parse(context.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\s*(\[[^\n]*\])/)?.[1] || 'null');
    if (!Array.isArray(inventory) || inventory.length !== 1 || Object.keys(inventory[0]).sort().join(',') !== 'kind,maxLength,minLength,slotId'
      || inventory[0].kind !== 'description' || inventory[0].minLength !== 1 || inventory[0].maxLength !== 255
      || typeof inventory[0].slotId !== 'string' || !inventory[0].slotId) throw new Error('Find Hotspot semantic fixture requires the trusted one description inventory and limits.');
    const teacher = JSON.parse(context.match(/TRUSTED ORIGINAL TEACHER TASK \(server-provided task data\):\s*(\{[^\n]*\})/)?.[1] || 'null');
    if (!teacher || typeof teacher.originalTeacherTask !== 'string' || !teacher.originalTeacherTask.trim()
      || teacher.originalTeacherTask.length > 255 || /[\r\n]/.test(teacher.originalTeacherTask))
      throw new Error('Find Hotspot semantic fixture requires the separate trusted original teacher task for visual-target preservation.');
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null'), patches = draft?.content?.textPatches;
    if (!Array.isArray(patches) || patches.length !== 1 || patches[0].slotId !== inventory[0].slotId
      || Object.keys(patches[0]).sort().join(',') !== 'slotId,text' || typeof patches[0].text !== 'string'
      || !patches[0].text.trim() || /[\r\n]/.test(patches[0].text) || patches[0].text.length > 255 || patches[0].text.normalize('NFC').length > 255)
      throw new Error('Find Hotspot semantic fixture must match the exact one trusted description slot.');
    if (!patches[0].text.startsWith(teacher.originalTeacherTask))
      throw new Error('Find Hotspot fixture revised task must retain the original teacher task target.');

  }

  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.startsWith('H5P.ImageHotspotQuestion')) {
    const context = evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):');
    const workflow = JSON.parse(context.trim());
    if (typeof workflow?.trustedBaselineTaskInstructions?.originalTeacherTask !== 'string'
      || !workflow.trustedBaselineTaskInstructions.originalTeacherTask.trim()
      || workflow.trustedBaselineTaskInstructions.originalTeacherTask.length > 255)
      throw new Error('Native Find Hotspot review requires original teacher task separately from candidate wording.');
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null');
    const revised = draft?.content?.imageHotspotQuestion?.hotspotSettings?.taskDescription;
    if (typeof revised !== 'string' || !decodeHTML(revised).startsWith(workflow.trustedBaselineTaskInstructions.originalTeacherTask))
      throw new Error('Native Find Hotspot fixture must retain the original teacher task target in merged parameters.');

  }

  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.split(/[ (]/)[0] === 'multimedia-choice') {
    const context = evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):');
    const inventory = JSON.parse(context.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\s*(\[[^\n]*\])/)?.[1] || 'null');
    if (!Array.isArray(inventory) || inventory.length !== 1 || Object.keys(inventory[0]).sort().join(',') !== 'kind,maxLength,minLength,slotId'
      || inventory[0].kind !== 'body' || inventory[0].minLength !== 1 || inventory[0].maxLength !== 2000
      || typeof inventory[0].slotId !== 'string' || !inventory[0].slotId)
      throw new Error('Multimedia Choice semantic fixture requires the trusted one question-body inventory and limits.');
    const teacher = JSON.parse(context.match(/TRUSTED ORIGINAL TEACHER TASK \(server-provided task data\):\s*(\{[^\n]*\})/)?.[1] || 'null');
    if (typeof teacher?.originalTeacherTask !== 'string' || !teacher.originalTeacherTask.trim()
      || teacher.originalTeacherTask.length > 2000 || teacher.originalTeacherTask.normalize('NFC').length > 2000)
      throw new Error('Multimedia Choice review requires the separate original teacher question body.');
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null'), patches = draft?.content?.textPatches;
    if (!Array.isArray(patches) || patches.length !== 1 || patches[0].slotId !== inventory[0].slotId
      || Object.keys(patches[0]).sort().join(',') !== 'slotId,text' || typeof patches[0].text !== 'string'
      || !patches[0].text.trim() || patches[0].text.length > 2000 || patches[0].text.normalize('NFC').length > 2000)
      throw new Error('Multimedia Choice review draft must match the exact one trusted question-body slot.');
    requireMultimediaChoiceGrounding(patches[0].text, teacher.originalTeacherTask, glossary);
  }
  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.startsWith('H5P.MultiMediaChoice')) {
    const context = JSON.parse(evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):').trim());
    const teacher = context?.trustedBaselineTaskInstructions?.originalTeacherTask;
    if (typeof teacher !== 'string' || !teacher.trim() || teacher.length > 2000 || teacher.normalize('NFC').length > 2000)
      throw new Error('Native Multimedia Choice review requires root-level original teacher question body separately from candidate wording.');
    if (!prompt.includes('NATIVE OWNED MULTIMEDIA CHOICE QUESTION-TEXT REVIEW SCOPE:')
      || !prompt.includes('Do not demand opaque slot IDs, textPatches or an authored correctAnswer field in this merged representation.'))
      throw new Error('Native Multimedia Choice fixture requires the production representation-specific task-text review guidance.');
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null');
    if (typeof draft?.content?.question !== 'string') throw new Error('Native Multimedia Choice review requires actual merged question HTML.');
    requireMultimediaChoiceGrounding(multimediaChoicePlainQuestion(draft.content.question), teacher, glossary);
  }

  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.split(/[ (]/)[0] === 'audio-dictation') {
    const context = evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):');
    const inventory = JSON.parse(context.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\s*(\[[^\n]*\])/)?.[1] || 'null');
    if (!Array.isArray(inventory) || inventory.length !== 1 || Object.keys(inventory[0]).sort().join(',') !== 'kind,maxLength,minLength,slotId'
      || inventory[0].kind !== 'description' || inventory[0].minLength !== 1 || inventory[0].maxLength !== 2000
      || typeof inventory[0].slotId !== 'string' || !inventory[0].slotId)
      throw new Error('Dictation review requires its exact trusted one instruction-slot inventory.');
    const teacher = JSON.parse(context.match(/TRUSTED ORIGINAL TEACHER TASK \(server-provided task data\):\s*(\{[^\n]*\})/)?.[1] || 'null');
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null');
    const patches = draft?.content?.textPatches;
    if (!Array.isArray(patches) || patches.length !== 1 || Object.keys(patches[0]).sort().join(',') !== 'slotId,text'
      || patches[0].slotId !== inventory[0].slotId || typeof patches[0].text !== 'string'
      || !patches[0].text.trim() || patches[0].text.length > 2000 || patches[0].text.normalize('NFC').length > 2000)
      throw new Error('Dictation review draft must contain only the exact one bounded instruction patch.');
    requireAudioDictationGrounding(patches[0].text, teacher?.originalTeacherTask, glossary);
  }
  if (jsonSchema?.name === 'question_semantic_review' && reviewType?.startsWith('H5P.Dictation')) {
    const context = JSON.parse(evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):').trim());
    if (!prompt.includes('REPRESENTATION-SPECIFIC OWNED DICTATION TASK REVIEW:')
      || !prompt.includes('Do not require opaque slot IDs or a model-authored answer key in merged native params.'))
      throw new Error('Native Dictation review requires the production task-only representation guidance.');
    const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null');
    if (typeof draft?.content?.taskDescription !== 'string') throw new Error('Native Dictation review requires the real merged instruction HTML.');
    requireAudioDictationGrounding(audioDictationPlainTask(draft.content.taskDescription), context?.trustedBaselineTaskInstructions?.originalTeacherTask, glossary);
  }
  requireImageSequencingReview({ prompt, jsonSchema, glossary, reviewType,
    instructorContext: evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):') });
  requireImageMultipleHotspotsReview({ prompt, jsonSchema, glossary, reviewType,
    instructorContext: evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):') });
  requireVirtualTourReview({ prompt, jsonSchema, glossary, reviewType,
    instructorContext: evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):') });
  requireOwnedImageDescriptionReview({ prompt, jsonSchema, glossary, reviewType,
    instructorContext: evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):') });
  requireInteractiveVideoReview({ prompt, jsonSchema, glossary, reviewType,
    instructorContext: evidenceSection(prompt, 'INSTRUCTOR CONTEXT (task data):', 'CURRENT INSTRUCTOR REQUEST (task data):') });
  return glossary;
}

// Batch 2 Studio asks for the same compact text content as normal generation.
// The application, not this model fixture, derives the native layout/child IDs.
function speechTask({ code, sugar, organism }) { return `${code}: Which source energy term does ${organism} use to produce ${sugar}?`; }
export function textDragDropFixtureTask({ code, organism }) { return `Match each source glossary term with its role in ${organism} from ${code}.`; }
export function memoryGameDescriptionFixture({ code, energy, sugar, organism }, index) {
  return `Source note ${code}: ${organism} uses ${energy} to produce ${sugar}. Teacher-selected pair ${index + 1} is retained.`;
}
export function agamottoReadingTextFixture({ code, energy, sugar, organism }, kind, index = 0) {
  if (kind === 'title') return `Source reading ${code}`;
  if (kind === 'label') return `${code} note ${index + 1}`;
  if (kind !== 'description') throw new Error('Agamotto fixture requires a trusted reading-slot kind.');
  return `Source ${code}: ${organism} uses ${energy} to produce ${sugar}. Reading note ${index + 1}: explain this source fact in your own words; the teacher-selected image sequence is retained.`;
}
export function imageHotspotsReadingTextFixture({ code, energy, sugar, organism }, kind, index = 0) {
  if (kind === 'header') return `${code} source note ${index + 1}`;
  if (kind !== 'body') throw new Error('Hotspots fixture requires an existing header/body slot.');
  return `Source ${code}: ${organism} uses ${energy} to produce ${sugar}. Reading ${index + 1}: explain this source fact in your own words. The teacher-selected popup and images are retained; no image interpretation is needed.`;
}
export function imageJuxtapositionReadingTextFixture({ code, energy, sugar, organism }) {
  return `Source ${code}: ${organism} uses ${energy} to produce ${sugar}. Explain this explicit source fact while using the teacher-selected comparison. These reading instructions do not establish any visual difference between the images.`;
}
function imageJuxtapositionTextPatches(schema, glossary) {
  const field = schema?.properties?.textPatches, ids = field?.items?.properties?.slotId?.enum;
  if (field?.minItems !== 1 || field?.maxItems !== 1 || !Array.isArray(ids) || ids.length !== 1 || typeof ids[0] !== 'string' || !ids[0]
    || field.items.properties.text?.maxLength !== 2000 || field.items.properties.text?.minLength !== 0) throw new Error('Juxtaposition fixture requires the one exact existing description schema.');
  return [{ slotId: ids[0], text: imageJuxtapositionReadingTextFixture(glossary) }];
}
export function imagePairTaskTextFixture({ code, energy, sugar, organism }) {
  return `Source ${code}: ${organism} uses ${energy} to produce ${sugar}. Follow the teacher-defined image matches while reviewing this fact. These instructions do not identify image contents or invent pair answers.`;
}
export function imageHotspotQuestionTaskTextFixture({ code, energy, sugar, organism }) {
  return `Find the teacher-defined "target" & follow source guidance. Source ${code}: ${organism} uses ${energy} to produce ${sugar}.`;
}
export const MULTIMEDIA_CHOICE_FIXTURE_TEACHER_BODY = 'Choose the teacher-defined image answers while reviewing source guidance.\nPreserve the original correct image choices.';
export function multimediaChoiceQuestionTextFixture({ code, energy, sugar, organism }) {
  return `${MULTIMEDIA_CHOICE_FIXTURE_TEACHER_BODY}\nSource ${code}: ${organism} uses ${energy} to produce ${sugar}. Review this source fact without inferring what an image depicts.`;
}
export const AUDIO_DICTATION_FIXTURE_TEACHER_TASK = 'Listen to the existing teacher recordings and write what you hear.\nKeep the original transcription task.';
export function audioDictationTaskTextFixture({ code, energy, sugar, organism }, teacher = AUDIO_DICTATION_FIXTURE_TEACHER_TASK) {
  return `${teacher}\nSource ${code}: ${organism} uses ${energy} to produce ${sugar}. These source facts are reading context, not a claim about words in the recordings.`;
}
const audioDictationPlainTask = html => decodeHTML(html.replace(/<br\s*\/?\s*>/gi, '\n')
  .replace(/<\/(?:p|div)>\s*<(?:p|div)>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
function requireAudioDictationGrounding(text, teacher, glossary) {
  if (typeof teacher !== 'string' || !teacher.trim() || teacher.length > 2000 || teacher.normalize('NFC').length > 2000
    || teacher !== AUDIO_DICTATION_FIXTURE_TEACHER_TASK || typeof text !== 'string' || !text.startsWith(teacher))
    throw new Error('Dictation revision requires the separate original listening/transcription task.');
  if (!glossary || [glossary.code, glossary.energy, glossary.sugar, glossary.organism].some(term => !text.includes(term)))
    throw new Error('Dictation instruction revision must contain only authorized selected-source glossary facts.');
}
function audioDictationTextPatches(schema, glossary, teacher) {
  const field = schema?.properties?.textPatches, ids = field?.items?.properties?.slotId?.enum;
  if (Object.keys(schema?.properties || {}).join(',') !== 'textPatches' || field?.minItems !== 1 || field?.maxItems !== 1
    || Object.keys(field?.items?.properties || {}).sort().join(',') !== 'slotId,text' || !Array.isArray(ids) || ids.length !== 1
    || typeof ids[0] !== 'string' || !ids[0] || field.items.properties.text?.maxLength !== 2000 || field.items.properties.text?.minLength !== 1)
    throw new Error('Dictation fixture requires one exact bounded instruction schema, without audio, transcripts, key, hints or settings.');
  const text = audioDictationTaskTextFixture(glossary, teacher); requireAudioDictationGrounding(text, teacher, glossary);
  return [{ slotId: ids[0], text }];
}
const multimediaChoicePlainQuestion = html => decodeHTML(html.replace(/<br\s*\/?\s*>/gi, '\n')
  .replace(/<\/p>\s*<p>/gi, '\n\n').replace(/<[^>]+>/g, '')).trim();
function requireMultimediaChoiceGrounding(text, teacher, glossary) {
  if (!text.startsWith(teacher)) throw new Error('Multimedia Choice fixture must retain the original teacher question target.');
  if (!glossary || [glossary.code, glossary.energy, glossary.sugar, glossary.organism].some(term => !text.includes(term)))
    throw new Error('Multimedia Choice question revision must contain the selected-source glossary facts.');
}
function multimediaChoiceTextPatches(schema, glossary) {
  const field = schema?.properties?.textPatches, ids = field?.items?.properties?.slotId?.enum;
  if (Object.keys(schema?.properties || {}).join(',') !== 'textPatches' || field?.minItems !== 1 || field?.maxItems !== 1
    || Object.keys(field?.items?.properties || {}).sort().join(',') !== 'slotId,text'
    || !Array.isArray(ids) || ids.length !== 1 || typeof ids[0] !== 'string' || !ids[0]
    || field.items.properties.text?.maxLength !== 2000 || field.items.properties.text?.minLength !== 1)
    throw new Error('Multimedia Choice fixture requires the exact one existing question-body schema without media/key fields.');
  return [{ slotId: ids[0], text: multimediaChoiceQuestionTextFixture(glossary) }];
}
function imageHotspotQuestionTextPatches(schema, glossary) {
  const field = schema?.properties?.textPatches, ids = field?.items?.properties?.slotId?.enum;
  if (field?.minItems !== 1 || field?.maxItems !== 1 || !Array.isArray(ids) || ids.length !== 1 || typeof ids[0] !== 'string' || !ids[0]
    || field.items.properties.text?.maxLength !== 255 || field.items.properties.text?.minLength !== 1)
    throw new Error('Find Hotspot fixture requires the one exact existing description schema.');
  return [{ slotId: ids[0], text: imageHotspotQuestionTaskTextFixture(glossary) }];
}
function imagePairTextPatches(schema, glossary) {
  const field = schema?.properties?.textPatches, ids = field?.items?.properties?.slotId?.enum;
  if (field?.minItems !== 1 || field?.maxItems !== 1 || !Array.isArray(ids) || ids.length !== 1 || typeof ids[0] !== 'string' || !ids[0]
    || field.items.properties.text?.maxLength !== 2000 || field.items.properties.text?.minLength !== 1) throw new Error('Image Pair fixture requires the one exact existing description schema.');
  return [{ slotId: ids[0], text: imagePairTaskTextFixture(glossary) }];
}
function imageHotspotsTextPatches(schema, glossary) {
  const variants = schema?.properties?.textPatches?.items?.anyOf, counts = variants?.map(variant => variant?.properties?.slotId?.enum?.length);
  if (!Array.isArray(variants) || variants.length !== 2 || counts[0] < 1 || counts[0] > 20 || counts[1] < counts[0] || counts[1] > 40) throw new Error('Hotspots fixture requires the trusted existing header/body schema.');
  const patches = variants.flatMap((variant, kindIndex) => variant.properties.slotId.enum.map((slotId, index) => ({ slotId, text: imageHotspotsReadingTextFixture(glossary, ['header', 'body'][kindIndex], index) })));
  if (new Set(patches.map(patch => patch.slotId)).size !== patches.length) throw new Error('Hotspots fixture cannot invent, duplicate or remove existing slots.');
  return patches;
}
function agamottoTextPatches(schema, glossary) {
  const variants = schema?.properties?.textPatches?.items?.anyOf;
  if (!Array.isArray(variants) || variants.length !== 3) throw new Error('Agamotto fixture requires the exact trusted title/label/description slot schema.');
  const kinds = ['title', 'label', 'description'];
  const counts = variants.map(variant => variant?.properties?.slotId?.enum?.length);
  if (counts[0] !== 1 || counts[1] < 2 || counts[1] > 50 || counts[2] !== counts[1]) throw new Error('Agamotto fixture cannot add/remove image slots.');
  const patches = variants.flatMap((variant, kindIndex) => variant.properties.slotId.enum.map((slotId, index) => ({ slotId, text: agamottoReadingTextFixture(glossary, kinds[kindIndex], index) })));
  if (new Set(patches.map(patch => patch.slotId)).size !== patches.length) throw new Error('Agamotto fixture requires exact unique existing opaque slot IDs.');
  return patches;
}
function structureContent(type, { code, energy, sugar, organism, energyAlias, sugarAlias, dataValues, dataUnit, eventDates, chartType, arithmeticConfig }) {
  const fact = `${code}: ${organism} uses ${energy} to produce ${sugar}.`;
  const roles = [['Energy input', energy], ['Stored sugar', sugar], ['Organism', organism]];
  if (type === 'structure-strip') return { sections: roles.map(([title, term]) => ({ title, description: `${fact} Write about ${term} as ${title.toLowerCase()}.`, weight: 1 })) };
  if (type === 'cornell-notes') return { readingText: fact, cuePrompt: `Record a cue about ${energy}.`, notesPrompt: `Explain the source role of ${organism}.`, summaryPrompt: `Summarize how ${sugar} is produced.` };
  if (type === 'information-wall') return { properties: ['Term', 'Source role'], panels: roles.map(([title, term]) => ({ title, entries: [term, `${code}: ${title.toLowerCase()} for ${organism}.`] })) };
  if (type === 'personality-quiz') {
    const first = `${energy} reader`; const second = `${sugar} reader`;
    return { personalities: [{ name: first, description: `${fact} You chose to review the energy input.` }, { name: second, description: `${fact} You chose to review stored sugar.` }],
      personalityQuestions: [1, 2].map(index => ({ question: `${code}: which source topic would you review next? Choice ${index}.`, answers: [
        { text: `Review ${energy}.`, personalities: index === 1 ? [first, second] : [first] }, { text: `Review ${sugar}.`, personalities: [second] }] })) };
  }
  if (type === 'advent-calendar') return { doors: Array.from({ length: 24 }, (_, index) => ({ title: `Glossary practice ${index + 1}`, text: `${fact} Practice ${index + 1}: explain ${roles[index % 3][1]} in your own words.` })) };
  if (type === 'game-map') return { stages: [['Energy input', energy], ['Stored sugar', sugar]].map(([title, correct]) => ({ title, question: `${code}: which glossary term names ${title.toLowerCase()}?`,
    options: [energy, sugar, organism].map(text => ({ text, isCorrect: text === correct })), explanation: fact })) };
  if (type === 'impressive-presentation') return { slides: roles.map(([title, term]) => ({ title, text: `${code}: ${term} is the source glossary term for ${title.toLowerCase()}.` })) };
  if (type === 'kewar-code') return { encodedText: fact };
  if (type === 'speak-the-words') return { acceptedAnswers: [energy, energyAlias], inputLanguage: 'en-US' };
  if (type === 'speak-the-words-set') return { speechQuestions: [
    { question: speechTask({ code, sugar, organism }), acceptedAnswers: [energy, energyAlias], inputLanguage: 'en-US' },
    { question: `${code}: Which stored sugar does ${organism} produce using ${energy}?`, acceptedAnswers: [sugar, sugarAlias], inputLanguage: 'en-CA' }
  ] };
  if (type === 'h5p-summary') return { intro: `Choose the correct source statements from ${code}.`, statementGroups: [
    { statements: [`${organism} uses ${energy}.`, `${organism} uses ${sugar}.`, `${organism} uses neither ${energy} nor ${sugar}.`], tip: `${code}: ${energy} is the energy input.` },
    { statements: [`${organism} produces ${sugar}.`, `${organism} produces ${energy}.`], tip: `${code}: ${sugar} is stored sugar.` }
  ] };
  if (type === 'questionnaire') return { questionnaireItems: [
    { kind: 'open-ended', question: `${code}: explain how ${organism} uses ${energy} to produce ${sugar}.`, choices: [], required: true },
    { kind: 'single-choice', question: `${code}: which source glossary term would you review?`, choices: [energy, sugar, organism], required: true },
    { kind: 'multiple-choice', question: `${code}: select the source terms you want to discuss.`, choices: [energy, sugar, organism], required: false }
  ] };
  if (type === 'timeline') return { title: `Source chronology ${code}`, introduction: fact, events: [
    { startDate: eventDates[0], endDate: eventDates[1], title: `${energy} observed`, description: `${code}: ${organism} uses ${energy}.` },
    { startDate: eventDates[2], endDate: '', title: `${sugar} recorded`, description: `${code}: ${organism} produces ${sugar}.` }
  ] };
  if (type === 'chart') return { chartType, description: `${fact} Values in ${dataUnit}.`, data: [energy, sugar, organism].map((label, index) => ({ label, value: dataValues[index] })) };
  if (type === 'arithmetic-quiz') return { intro: `${code}: ${organism} uses ${energy} to produce ${sugar}.`, ...arithmeticConfig };
  if (type === 'course-presentation') return { slides: roles.map(([title, term]) => ({ title: `${title}: ${term}`, text: `${fact} Explain ${term} as ${title.toLowerCase()}.` })) };
  if (type === 'audio-recorder') return { recordingPrompt: `Record an explanation of ${fact} Describe the source roles of ${energy}, ${sugar}, and ${organism}.` };
  if (type === 'drag-and-drop') return { dropPairs: roles.slice(0, 2).map(([dropZoneLabel, draggableText]) => ({ draggableText, dropZoneLabel,
    tip: '', explanation: `${fact} ${draggableText} is the source term for ${dropZoneLabel.toLowerCase()}.` })) };
  return null;
}
export { structureContent as buildTextLessonFixtureContent };

// Imported ONLY by the isolated E2E launcher. No production feature flag or
// public mock endpoint can enable this fixture in the application server.
export async function installModelFixture() {
  const embeddingServer = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const parsed = JSON.parse(body || '{}');
    if (parsed.messages) {
      const prompt = parsed.messages.map(message => message.content).join('\n');
      let glossary;
      // Broad inventory snippets need the neutral source identity only; spoken
      // answer aliases are required later in full question/native evidence.
      try { glossary = ragGlossary(prompt, false); } catch (error) {
        res.statusCode = 422;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: { message: error.message, type: 'fixture_source_validation' } }));
        return;
      }
      const sectionIds = [...new Set(prompt.match(/M\d+-S\d+/g) || ['M1-S1'])];
      const topic = glossary?.arithmeticConfig ? 'Synthetic arithmetic practice' : 'Synthetic course glossary';
      const concepts = glossary?.arithmeticConfig ? ['runtime arithmetic skill', 'equation level', 'practice settings'] : ['energy input', 'stored sugar', 'organism'];
      const payload = glossary ? (/clusters/.test(prompt)
        ? { clusters: [{ title: topic, role: 'concept', sectionIds, keyConcepts: concepts }] }
        : { materialQuality: 'structured', recommendedObjectiveCount: 1, instructionalTopics: [{ title: topic, sectionIds, keyConcepts: concepts }], summary: glossary.arithmeticConfig ? 'Practice only the source-specified runtime mathematics configuration.' : 'Interpret the selected fictional glossary and its energy-to-sugar relationship.' })
        : /clusters/.test(prompt)
        ? { clusters: [{ title: 'Photosynthesis', role: 'concept', sectionIds: ['M1-S1'], keyConcepts: ['Sunlight', 'Glucose'] }] }
        : { instructionalTopics: [{ title: 'Photosynthesis', sectionIds: ['M1-S1'], keyConcepts: ['Sunlight', 'Glucose'] }], summary: 'Plants convert light energy into chemical energy.' };
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ id: 'fixture', model: 'e2e-fixture', choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(payload) }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
      return;
    }
    const input = parsed.input;
    const values = Array.isArray(input) ? input : [input];
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ object: 'list', data: values.map((_, index) => ({ object: 'embedding', index, embedding: Array.from({ length: 1536 }, (__, i) => i === 0 ? 1 : 0) })), usage: { prompt_tokens: 1, total_tokens: 1 } }));
  });
  await new Promise(resolve => embeddingServer.listen(0, '127.0.0.1', resolve));
  Object.assign(process.env, {
    LLM_PROVIDER: 'openai', OPENAI_MODEL: 'e2e-fixture', OPENAI_API_KEY: 'e2e-not-a-real-key',
    OPENAI_API_ENDPOINT: `http://127.0.0.1:${embeddingServer.address().port}/v1`,
    EMBEDDINGS_PROVIDER: 'openai', EMBEDDINGS_MODEL: 'text-embedding-3-small', EMBEDDINGS_DIMENSIONS: '1536',
    EMBEDDINGS_API_KEY: 'e2e-not-a-real-key', EMBEDDINGS_API_ENDPOINT: `http://127.0.0.1:${embeddingServer.address().port}/v1`
  });
  const { default: llm } = await import('../routes/create/services/llmService.js');
  let sequence = 0;
  const fixtureCompletion = async ({ prompt, jsonSchema }, onChunk) => {
    const glossary = requestRagGlossary(prompt, jsonSchema);
    let payload;
    if (jsonSchema?.name === 'question_semantic_review') {
      payload = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true,
        feedbackIsConsistent: true, followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [],
        ...(jsonSchema.schema.properties.goalCoverage ? { goalCoverage: jsonSchema.schema.properties.goalCoverage.items.properties.id.enum.map(id => ({ id, isCovered: true })) } : {}) };
    } else if (prompt.includes('END OF TASK DATA. Respond with one action decision')) {
      const requestMatch = prompt.match(/"latestRequest":("(?:\\.|[^"\\])*")/);
      const latestRequest = requestMatch ? JSON.parse(requestMatch[1]) : '';
      const requestedLibrary = latestRequest.match(/H5P\.([A-Za-z]+) (\d+\.\d+)/);
      const library = requestedLibrary && nativeMachines.includes(requestedLibrary[1]) ? requestedLibrary[0] : null;
      if (!library) throw new Error('The deterministic authoring fixture only supports an explicitly requested text library.');
      if (['MemoryGame', 'Agamotto', 'ImageHotspots', 'ImageJuxtaposition', 'ImagePair', 'ImageHotspotQuestion', 'MultiMediaChoice', 'Dictation', 'ImageSequencing', 'ImageMultipleHotspotQuestion', 'ThreeImage', 'InteractiveVideo', 'Collage', 'ImageSlider'].includes(requestedLibrary[1]) && !/"current":\{[^\n]*"representation":"native-fork"/.test(prompt)) throw new Error('Owned media requires the current accepted saved native template; the fixture cannot invent fresh media.');
      payload = ['MemoryGame', 'Agamotto', 'ImageHotspots', 'ImageJuxtaposition', 'ImagePair', 'ImageHotspotQuestion', 'MultiMediaChoice', 'Dictation', 'ImageSequencing', 'ImageMultipleHotspotQuestion', 'ThreeImage', 'InteractiveVideo', 'Collage', 'ImageSlider'].includes(requestedLibrary[1])
        ? { action: 'revise_activity', reply: ['Collage','ImageSlider'].includes(requestedLibrary[1])
          ? 'I will revise only existing alternative and nonempty hover text from selected evidence, preserving each teacher meaning, images, layout, crop, order, native activity title and full metadata.'
          : requestedLibrary[1] === 'InteractiveVideo'
          ? 'I will revise only the existing reading bodies from selected evidence, preserving the teacher video, timing, interactions, questions, keys, feedback, submission settings and complete metadata.'
          : requestedLibrary[1] === 'ThreeImage'
          ? 'I will revise only the existing scene descriptions and AdvancedText reading from selected evidence, retaining teacher media, routing, child questions, keys and full metadata without inspecting images, audio or video.'
          : requestedLibrary[1] === 'ImageMultipleHotspotQuestion'
          ? 'I will revise only the existing multiple-hotspot task instructions using selected evidence, preserving the original two-hazard teacher target, background image, regions, correct flags, completion threshold, feedback and full metadata.'
          : requestedLibrary[1] === 'ImageSequencing'
          ? 'I will revise only the existing image-ordering task instructions using selected evidence, preserving the original teacher visual target, correct source order, images, captions, optional audio and settings.'
          : requestedLibrary[1] === 'MultiMediaChoice'
          ? 'I will revise only the existing question body using selected evidence, preserving the original teacher-defined visual target, image-choice bindings, correct flags, feedback and settings.'
          : requestedLibrary[1] === 'ImageHotspotQuestion'
          ? 'I will revise only the existing teacher hotspot task wording using selected evidence, preserving the same visual target, media and settings.'
          : requestedLibrary[1] === 'ImagePair'
          ? 'I will revise only the existing pairing instructions from selected evidence, preserving teacher images, their matching associations and settings.'
          : requestedLibrary[1] === 'ImageJuxtaposition'
          ? 'I will revise only the existing comparison reading description from selected evidence, preserving both teacher images, their assignment, labels and settings.'
          : requestedLibrary[1] === 'ImageHotspots'
          ? 'I will revise existing popup headers and reading text from selected evidence, preserving teacher images, locations and settings.'
          : requestedLibrary[1] === 'Agamotto'
          ? 'I will revise only the saved heading, labels and reading descriptions from selected evidence, preserving teacher images and slider settings.'
          : 'I will revise only the saved card descriptions from the selected evidence and preserve the teacher media and pairs.', clarification: [] }
        : !prompt.includes('"tool":"list_activity_types"')
        ? { action: 'tool', tool: 'list_activity_types', arguments: { representation: 'native-h5p', container: 'standalone', limit: 20 } }
        : { action: 'build_native_plan', library, reply: 'The text-only native activity plan is ready for review.', clarification: [] };
    } else if (jsonSchema?.name === 'studio_assistant_objectives') {
      const ids = JSON.parse(prompt.match(/AVAILABLE SOURCE IDS: (\[[^\n]*\])/)?.[1] || '[]');
      payload = { objectives: [{ text: 'Identify the source glossary terms for energy, stored sugar, and the organism.', sourceIds: ids.slice(0, 2) }] };
    } else if (prompt.includes('Main library is fixed: H5P.FindTheWords 1.4')) {
      payload = { title: 'Photosynthesis word search', params: { taskDescription: 'Find the photosynthesis terms.', wordList: 'SUNLIGHT,GLUCOSE,PLANTS' } };
    } else if (prompt.includes('Main library is fixed: H5P.AdvancedBlanks 1.4')) {
      payload = { title: 'Photosynthesis advanced blanks', params: { content: { task: 'Complete the photosynthesis statements.',
        blanksText: 'Plants use ___ to produce ___.', blanksList: [[{ text: 'sunlight', isCorrect: true }], [{ text: 'glucose', isCorrect: true }]] } } };
    } else if (prompt.includes('Main library is fixed: H5P.Flashcards 1.7')) {
      payload = { title: 'Photosynthesis answer cards', params: { description: 'Type the photosynthesis term.',
        cards: [{ text: 'Which energy source powers photosynthesis?', answer: 'Sunlight', tip: 'Think of our closest star.' }, { text: 'Which sugar do plants produce?', answer: 'Glucose' }] } };
    } else if (prompt.includes('QUESTION TYPE: find-the-words')) {
      payload = { questionText: 'Find the photosynthesis terms in the grid.', content: { wordList: ['SUNLIGHT', 'GLUCOSE', 'PLANTS'] },
        explanation: 'Plants use sunlight to produce glucose during photosynthesis.' };
    } else if (prompt.includes('QUESTION TYPE: advanced-blanks')) {
      payload = { questionText: 'Complete the photosynthesis statements.', content: { textWithBlanks: 'Plants use ___ to produce ___.',
        correctAnswers: ['sunlight', 'glucose'], blankOptions: [['sunlight', 'sound'], ['glucose', 'oxygen']] },
        explanation: 'Sunlight provides the energy for producing glucose.' };
    } else if (prompt.includes('QUESTION TYPE: flashcards')) {
      payload = { questionText: 'Type the correct photosynthesis term for each card.', content: { cards: [
        { question: 'Which energy source powers photosynthesis?', answer: 'Sunlight', tip: 'The energy comes from our closest star.' },
        { question: 'Which sugar do plants produce?', answer: 'Glucose' }] },
        explanation: 'Sunlight provides energy, and plants store it in glucose.' };
    } else if (!glossary && prompt.includes('Main library is fixed: H5P.Chart 1.2')) {
      // Preserve the existing Studio recovery scenario through Chart's new
      // compact facade. Strict RAG mode has already rejected missing evidence.
      payload = { title: 'E2E tree survey', params: { chartType: 'bar', description: 'Tree survey counts.', data: [{ label: 'Oak', value: 12 }, { label: 'Pine', value: 8 }] } };
      await new Promise(resolve => setTimeout(resolve, 2000));
    } else if (prompt.includes('PARAMS JSON SCHEMA')) {
      payload = { title: 'E2E tree survey', params: { graphMode: 'barChart', listOfTypes: [{ text: 'Oak', value: 12 }, { text: 'Pine', value: 8 }] } };
      await new Promise(resolve => setTimeout(resolve, 2000));
    } else if (prompt.includes('"planItems"')) {
      const requestedType = prompt.match(/E2E requested type: ([a-z0-9-]+)/)?.[1];
      const selected = textTypes.includes(requestedType) ? requestedType : 'multiple-choice';
      payload = { recommendedTotalQuestions: 1, totalQuestionRationale: 'One focused check.', planItems: [{ type: selected, learningObjectiveIndex: 0, count: 1, difficulty: 'moderate', bloomLevel: 'understand', focusArea: selected === 'multiple-choice' ? 'Photosynthesis' : 'Source glossary', rationale: 'Check the supplied source.' }] };
    } else if (prompt.includes('"objectives"')) {
      const rag = ragGlossary(prompt, false);
      const sectionIds = [...new Set(prompt.match(/M\d+-S\d+/g) || ['M1-S1'])];
      payload = rag ? { generationSummary: ['Covers the selected synthetic course glossary.'], objectives: [{
        title: rag.arithmeticConfig ? 'Practice the source mathematics skill' : 'Interpret the source glossary',
        text: rag.arithmeticConfig ? 'Practice the arithmetic skill specified in the selected source.' : 'Identify the source glossary terms for energy, stored sugar, and the organism.',
        topic: rag.arithmeticConfig ? 'Synthetic arithmetic practice' : 'Synthetic course glossary', sourceOutlineSection: rag.arithmeticConfig ? 'Synthetic arithmetic practice' : 'Synthetic course glossary', sourceSectionIds: sectionIds,
        subpoints: rag.arithmeticConfig ? ['Apply the source-specified skill.', 'Use the selected equation and fraction settings.', 'Interpret runtime feedback after practice.'] : ['Identify the glossary term for the energy input.', 'Identify the glossary term for stored sugar.', 'Identify the glossary term for the organism.'],
        bloomLevel: 'understand', rationale: 'Use only the selected course material.' }] }
        : { generationSummary: ['Covers photosynthesis.'], objectives: [{ title: 'Explain photosynthesis', text: 'Explain how plants use sunlight to make glucose.', topic: 'Photosynthesis', sourceOutlineSection: 'Photosynthesis', sourceSectionIds: ['M1-S1'], subpoints: ['Sunlight provides energy for photosynthesis.', 'Plants use carbon dioxide and water to make glucose.'], bloomLevel: 'understand', rationale: 'Supported by the material.' }] };
    } else {
      payload = { questionText: `Which energy source powers photosynthesis? (${++sequence})`, content: { options: [{ text: 'Sunlight', isCorrect: true }, { text: 'Sound', isCorrect: false }, { text: 'Gravity', isCorrect: false }, { text: 'Wind', isCorrect: false }] }, correctAnswer: 'Sunlight', explanation: 'Plants use sunlight to convert carbon dioxide and water into glucose.' };
    }
    if (glossary && jsonSchema?.name !== 'question_semantic_review') {
      const { code, energy, sugar, organism } = glossary;
      const title = `Source glossary ${code}`;
      const explanation = `${organism} uses ${energy} as the energy input and produces the stored sugar ${sugar}, according to the selected synthetic glossary.`;
      const cards = [{ question: 'Which glossary term names the energy input?', answer: energy },
        { question: 'Which glossary term names stored sugar?', answer: sugar }, { question: 'Which glossary term names the organism?', answer: organism }];
      const normalType = prompt.match(/QUESTION TYPE: ([a-z0-9-]+)/)?.[1] || ({collage_descriptions:'collage',image_slider_descriptions:'image-slider'}[jsonSchema?.name]);
      const nativeType = nativeTypes[prompt.match(/Main library is fixed: H5P\.([A-Za-z]+) /)?.[1]];
      const compact = structureContent(normalType || nativeType, glossary);
      if (normalType === 'image-hotspots' || nativeType === 'image-hotspots') {
        const schema = jsonSchema?.schema || JSON.parse(prompt.match(/(?:FULL OUTER RESPONSE JSON SCHEMA|OUTPUT JSON SCHEMA(?: \([^\n]*\))?):\s*(\{[^\n]+\})/)?.[1] || '{}');
        if (nativeType) {
          const template = JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null');
          if (!template || Object.keys(template).join(',') !== 'textSlots' || !Array.isArray(template.textSlots)
            || template.textSlots.some(slot => Object.keys(slot).sort().join(',') !== 'existingText,kind,slotId' || typeof slot.existingText !== 'string')) throw new Error('Hotspots native fixture must receive only the server-owned text-slot projection, without coordinates, paths, alts, native identities or metadata.');
          const patches = imageHotspotsTextPatches(schema.properties?.params, glossary);
          if (patches.length !== template.textSlots.length || template.textSlots.some(slot => !patches.some(patch => patch.slotId === slot.slotId))
            || new Set(template.textSlots.map(slot => slot.slotId)).size !== template.textSlots.length) throw new Error('Hotspots native fixture requires exact saved header/body IDs.');
          payload = { title, params: { textPatches: patches } };
        } else payload = { questionText: `${title}: read the teacher-selected hotspot source notes.`, explanation,
          content: { textPatches: imageHotspotsTextPatches(schema.properties?.content, glossary) } };
      }
      else if (normalType === 'image-juxtaposition' || nativeType === 'image-juxtaposition') {
        const schema = jsonSchema?.schema || JSON.parse(prompt.match(/(?:FULL OUTER RESPONSE JSON SCHEMA|OUTPUT JSON SCHEMA(?: \([^\n]*\))?):\s*(\{[^\n]+\})/)?.[1] || '{}');
        if (nativeType) {
          const template = JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null');
          if (!template || Object.keys(template).join(',') !== 'textSlots' || !Array.isArray(template.textSlots) || template.textSlots.length !== 1
            || Object.keys(template.textSlots[0]).sort().join(',') !== 'existingText,kind,slotId' || template.textSlots[0].kind !== 'description'
            || typeof template.textSlots[0].existingText !== 'string') throw new Error('Juxtaposition native fixture must receive only its one existing text slot, without before/after images, labels, paths or identities.');
          const patches = imageJuxtapositionTextPatches(schema.properties?.params, glossary);
          if (patches[0].slotId !== template.textSlots[0].slotId) throw new Error('Juxtaposition native fixture requires the exact saved description ID.');
          payload = { title, params: { textPatches: patches } };
        } else payload = { questionText: `${title}: read the selected source instructions using the saved comparison.`, explanation,
          content: { textPatches: imageJuxtapositionTextPatches(schema.properties?.content, glossary) } };
      }
      else if (['collage','image-slider'].includes(normalType) || ['collage','image-slider'].includes(nativeType)) {
        payload = ownedImageDescriptionModelPayload({ prompt, jsonSchema, glossary, native: Boolean(nativeType), title, explanation });
      }
      else if (normalType === 'interactive-video' || nativeType === 'interactive-video') {
        payload = interactiveVideoModelPayload({ prompt, jsonSchema, glossary, native: Boolean(nativeType), title, explanation });
      }
      else if (normalType === 'virtual-tour' || nativeType === 'virtual-tour') {
        payload = virtualTourModelPayload({ prompt, jsonSchema, glossary, native: Boolean(nativeType), title, explanation });
      }
      else if (normalType === 'find-multiple-hotspots' || nativeType === 'find-multiple-hotspots') {
        payload = imageMultipleHotspotsModelPayload({ prompt, jsonSchema, glossary, native: Boolean(nativeType), title, explanation });
      }
      else if (normalType === 'image-sequencing' || nativeType === 'image-sequencing') {
        payload = imageSequencingModelPayload({ prompt, jsonSchema, glossary, native: Boolean(nativeType), title, explanation });
      }
      else if (normalType === 'audio-dictation' || nativeType === 'audio-dictation') {
        const schema = jsonSchema?.schema || {};
        if (jsonSchema?.name !== (nativeType ? 'studio_audio_dictation_task_text' : 'audio_dictation_task_text'))
          throw new Error('Dictation requires its exact normal/native instruction-only schema name.');
        const inventory = nativeType
          ? JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null')?.textSlots
          : JSON.parse(prompt.match(/FIXED TEMPLATE TEXT INVENTORY \(written instructions only; no audio\/transcript\/answer inspection\):\s*(\[[^\n]+\])/)?.[1] || 'null');
        if (!Array.isArray(inventory) || inventory.length !== 1 || Object.keys(inventory[0]).sort().join(',') !== 'existingText,kind,slotId'
          || inventory[0].kind !== 'description' || typeof inventory[0].existingText !== 'string' || !inventory[0].existingText.trim())
          throw new Error('Dictation generation may receive only the existing instruction slot; no audio, transcript, answer or metadata authority.');
        if (nativeType) {
          const template = JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null');
          if (Object.keys(template).join(',') !== 'textSlots' || Object.keys(schema.properties || {}).sort().join(',') !== 'params,title')
            throw new Error('Native Dictation fixture receives only its exact instruction projection.');
        } else if (Object.keys(schema.properties || {}).sort().join(',') !== 'content,explanation,questionText')
            throw new Error('Normal Dictation schema requires the full outer instruction-only response.');
        const patches = audioDictationTextPatches(schema.properties[nativeType ? 'params' : 'content'], glossary, inventory[0].existingText);
        if (patches[0].slotId !== inventory[0].slotId) throw new Error('Dictation fixture must preserve its exact server-supplied instruction slot ID.');
        payload = nativeType ? { title, params: { textPatches: patches } }
          : { questionText: `${title}: follow the original teacher listening/transcription task with source reading context.`, explanation,
            content: { textPatches: patches } };
      }
      else if (normalType === 'multimedia-choice' || nativeType === 'multimedia-choice') {
        const schema = jsonSchema?.schema || {};
        if (jsonSchema?.name !== (nativeType ? 'studio_multimedia_choice_question_text' : 'multimedia_choice_question_text'))
          throw new Error('Multimedia Choice requires its exact dedicated normal/native compact schema name.');
        if (nativeType) {
          if (Object.keys(schema.properties || {}).sort().join(',') !== 'params,title') throw new Error('Multimedia Choice native schema exposes only title and bounded text params.');
          const template = JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null');
          if (!template || Object.keys(template).join(',') !== 'textSlots' || !Array.isArray(template.textSlots) || template.textSlots.length !== 1
            || Object.keys(template.textSlots[0]).sort().join(',') !== 'existingText,kind,slotId' || template.textSlots[0].kind !== 'body'
            || typeof template.textSlots[0].existingText !== 'string' || !template.textSlots[0].existingText.trim())
            throw new Error('Multimedia Choice native fixture receives only its one existing question-body slot, without images, alts, choice keys, child identities or metadata.');
          const patches = multimediaChoiceTextPatches(schema.properties.params, glossary);
          if (patches[0].slotId !== template.textSlots[0].slotId) throw new Error('Multimedia Choice native fixture requires the exact saved question-body ID.');
          requireMultimediaChoiceGrounding(patches[0].text, template.textSlots[0].existingText, glossary);
          payload = { title, params: { textPatches: patches } };
        } else {
          if (Object.keys(schema.properties || {}).sort().join(',') !== 'content,explanation,questionText') throw new Error('Multimedia Choice normal schema exposes only full outer task, explanation and bounded text content.');
          const inventory = JSON.parse(prompt.match(/FIXED TEMPLATE TEXT INVENTORY \(existing task text only; not image inspection\):\s*(\[[^\n]+\])/)?.[1] || 'null');
          if (!Array.isArray(inventory) || inventory.length !== 1 || Object.keys(inventory[0]).sort().join(',') !== 'existingText,kind,slotId'
            || inventory[0].kind !== 'body' || typeof inventory[0].existingText !== 'string' || !inventory[0].existingText.trim())
            throw new Error('Multimedia Choice normal fixture requires the exact trusted task-text inventory without image choices, alts or key fields.');
          const patches = multimediaChoiceTextPatches(schema.properties.content, glossary);
          if (patches[0].slotId !== inventory[0].slotId) throw new Error('Multimedia Choice normal fixture requires the exact saved question-body ID.');
          requireMultimediaChoiceGrounding(patches[0].text, inventory[0].existingText, glossary);
          payload = { questionText: `${title}: follow the original teacher image-choice question while reviewing selected source guidance.`, explanation,
            content: { textPatches: patches } };
        }
      }
      else if (normalType === 'find-the-hotspot' || nativeType === 'find-the-hotspot') {
        const schema = jsonSchema?.schema || JSON.parse(prompt.match(/(?:FULL OUTER RESPONSE JSON SCHEMA|OUTPUT JSON SCHEMA(?: \([^\n]*\))?):\s*(\{[^\n]+\})/)?.[1] || '{}');
        if (nativeType) {
          const template = JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null');
          if (!template || Object.keys(template).join(',') !== 'textSlots' || !Array.isArray(template.textSlots) || template.textSlots.length !== 1
            || Object.keys(template.textSlots[0]).sort().join(',') !== 'existingText,kind,slotId' || template.textSlots[0].kind !== 'description'
            || typeof template.textSlots[0].existingText !== 'string') throw new Error('Find Hotspot native fixture must receive only its one existing text slot, without images, geometry, flags or identities.');
          const patches = imageHotspotQuestionTextPatches(schema.properties?.params, glossary);
          if (patches[0].slotId !== template.textSlots[0].slotId) throw new Error('Find Hotspot native fixture requires the exact saved description ID.');
          payload = { title, params: { textPatches: patches } };
        } else payload = { questionText: `${title}: follow the existing teacher hotspot task using source guidance.`, explanation,
          content: { textPatches: imageHotspotQuestionTextPatches(schema.properties?.content, glossary) } };
      }
      else if (normalType === 'image-pair' || nativeType === 'image-pair') {
        const schema = jsonSchema?.schema || JSON.parse(prompt.match(/(?:FULL OUTER RESPONSE JSON SCHEMA|OUTPUT JSON SCHEMA(?: \([^\n]*\))?):\s*(\{[^\n]+\})/)?.[1] || '{}');
        if (nativeType) {
          const template = JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null');
          if (!template || Object.keys(template).join(',') !== 'textSlots' || !Array.isArray(template.textSlots) || template.textSlots.length !== 1
            || Object.keys(template.textSlots[0]).sort().join(',') !== 'existingText,kind,slotId' || template.textSlots[0].kind !== 'description'
            || typeof template.textSlots[0].existingText !== 'string') throw new Error('Image Pair native fixture must receive only its one existing text slot, without teacher images, pairing associations, paths or identities.');
          const patches = imagePairTextPatches(schema.properties?.params, glossary);
          if (patches[0].slotId !== template.textSlots[0].slotId) throw new Error('Image Pair native fixture requires the exact saved description ID.');
          payload = { title, params: { textPatches: patches } };
        } else payload = { questionText: `${title}: follow teacher-defined matches while reviewing the selected source.`, explanation,
          content: { textPatches: imagePairTextPatches(schema.properties?.content, glossary) } };
      }
      else if (normalType === 'agamotto' || nativeType === 'agamotto') {
        const schema = jsonSchema?.schema || JSON.parse(prompt.match(/(?:FULL OUTER RESPONSE JSON SCHEMA|OUTPUT JSON SCHEMA(?: \([^\n]*\))?):\s*(\{[^\n]+\})/)?.[1] || '{}');
        if (nativeType) {
          const template = JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null');
          if (!template?.items?.length || template.items.some(item => item.image?.library !== 'H5P.Image 1.1' || !item.image?.params?.file?.path)) throw new Error('Agamotto native fixture requires saved real image children; it cannot invent or interpret images.');
          payload = { title, params: { textPatches: agamottoTextPatches(schema.properties?.params, glossary) } };
        } else payload = { questionText: `${title}: read the source-grounded notes using the saved image sequence.`, explanation,
          content: { textPatches: agamottoTextPatches(schema.properties?.content, glossary) } };
      }
      else if (normalType === 'memory-game') {
        const schema = jsonSchema?.schema || JSON.parse(prompt.match(/FULL OUTER RESPONSE JSON SCHEMA:\s*(\{[^\n]+\})/)?.[1] || '{}');
        const cardIds = schema.properties?.content?.properties?.cardDescriptions?.items?.properties?.cardId?.enum;
        if (!Array.isArray(cardIds) || cardIds.length < 2) throw new Error('Memory fixture requires the exact existing opaque template card IDs.');
        payload = { questionText: `${title}: review the source notes after matching the teacher-selected pairs.`, explanation,
          content: { cardDescriptions: cardIds.map((cardId, index) => ({ cardId, description: memoryGameDescriptionFixture(glossary, index) })) } };
      }
      else if (nativeType === 'memory-game') {
        const template = JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null');
        if (!template?.cards?.length || template.cards.some(card => !card.image?.path)) throw new Error('Memory native fixture requires saved real media; it cannot generate or infer images.');
        const schema = jsonSchema?.schema || JSON.parse(prompt.match(/OUTPUT JSON SCHEMA(?: \([^\n]*\))?:\s*(\{[^\n]+\})/)?.[1] || '{}');
        const cardIds = schema.properties?.params?.properties?.cardDescriptions?.items?.properties?.cardId?.enum;
        if (!Array.isArray(cardIds) || cardIds.length !== template.cards.length) throw new Error('Memory native fixture requires the exact saved-template description-only contract.');
        payload = { title, params: { cardDescriptions: cardIds.map((cardId, index) => ({ cardId, description: memoryGameDescriptionFixture(glossary, index) })) } };
      }
      else if (prompt.includes('QUESTION TYPE: find-the-words')) payload = { questionText: `${title}: find the three glossary terms.`, content: { wordList: [energy, sugar, organism] }, explanation };
      else if (prompt.includes('QUESTION TYPE: advanced-blanks')) payload = { questionText: `${title}: complete the glossary statements.`,
        content: { textWithBlanks: `${organism} uses ___ to make the stored sugar ___.`, correctAnswers: [energy, sugar], blankOptions: [[energy, organism], [sugar, organism]] }, explanation };
      else if (prompt.includes('QUESTION TYPE: flashcards')) payload = { questionText: `${title}: type each glossary term.`, content: { cards }, explanation };
      else if (prompt.includes('Main library is fixed: H5P.FindTheWords')) payload = { title, params: { taskDescription: `Find the three glossary terms from ${code}.`, wordList: [energy, sugar, organism].join(',') } };
      else if (prompt.includes('Main library is fixed: H5P.AdvancedBlanks')) payload = { title, params: { content: { task: `Complete the glossary statements from ${code}.`,
        blanksText: `${organism} uses ___ to make the stored sugar ___.`, blanksList: [[{ text: energy, isCorrect: true }], [{ text: sugar, isCorrect: true }]] } } };
      else if (prompt.includes('Main library is fixed: H5P.Flashcards')) payload = { title, params: { description: `Type the glossary terms from ${code}.`, cards: cards.map(card => ({ text: card.question, answer: card.answer })) } };
      else if (nativeType === 'speak-the-words') payload = { title, params: { question: speechTask(glossary), ...compact } };
      else if (normalType === 'speak-the-words') payload = { questionText: speechTask(glossary), content: compact, explanation };
      else if (nativeType === 'drag-and-drop') payload = { title, params: { question: textDragDropFixtureTask(glossary), ...compact } };
      else if (normalType === 'drag-and-drop') payload = { questionText: textDragDropFixtureTask(glossary), content: compact, explanation };
      else if (compact) payload = nativeType ? { title, params: compact } : { questionText: `${title}: use the selected glossary for this text activity.`, content: compact, explanation };
    }
    const content = JSON.stringify(payload);
    const model = glossary ? 'e2e-fixture-rag-evidence' : 'e2e-fixture';
    onChunk?.(content, { partial: true, totalLength: content.length, model });
    return { content, model };
  };
  llm.streamCompletion = async (options, onChunk) => {
    try { return await fixtureCompletion(options, onChunk); }
    catch (error) {
      // Only the isolated E2E launcher imports this fixture. Preserve its
      // synthetic guard failure before the application returns a neutral
      // public error. Never record configuration, credentials or headers.
      const uploads = process.env.UPLOAD_DIR;
      if (typeof uploads === 'string' && path.isAbsolute(uploads) && path.basename(uploads) === 'uploads'
        && path.basename(path.dirname(uploads)).startsWith('create-e2e-h5p-')) {
        try {
          const directory = path.join(uploads, 'e2e-fixture-errors'); await mkdir(directory, { recursive: true });
          await writeFile(path.join(directory, `completion-${randomUUID()}.json`), JSON.stringify({
            deterministicFixtureOnly: true, prompt: options.prompt, jsonSchema: options.jsonSchema,
            error: { name: error.name, code: error.code, message: error.message }, originalThrowPreserved: true
          }, null, 2));
        } catch { console.error('[E2E fixture completion diagnostic unavailable]'); }
        console.error('[E2E fixture completion error]', error.name, error.code || '', error.message);
      }
      throw error;
    }
  };
}
