export const isSpeechQuestionType = (type: string) => type === 'speak-the-words' || type === 'speak-the-words-set';
export const isSpeechH5PLibrary = (library?: string | null) => /^H5P\.SpeakTheWords(?:Set)?(?: \d+\.\d+)?$/.test(library || '');
export const isAudioRecorderQuestionType = (type: string) => type === 'audio-recorder';
export const isAudioRecorderH5PLibrary = (library?: string | null) => /^H5P\.AudioRecorder(?: 1\.0)?$/.test(library || '');
export const h5pPreviewAllow = (microphone: boolean) => microphone ? 'fullscreen; microphone *' : 'fullscreen';
// The server independently validates recorder documents before allowing their device access.
export const h5pPreviewSandbox = (audioRecorder: boolean) => audioRecorder ? 'allow-scripts allow-same-origin allow-downloads' : 'allow-scripts';
