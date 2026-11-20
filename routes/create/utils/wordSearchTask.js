/** H5P generates a randomized grid at playback; an AI-authored grid or fixed
 * placement instruction would describe a different puzzle. */
export function wordSearchTaskProblem(task) {
  const lines = String(task || '').split(/\r?\n/);
  const gridRows = lines.filter(line => /^(?:\p{L}\s+){2,}\p{L}\s*$/u.test(line.trim()));
  if (gridRows.length >= 2) return 'Describe the word-search task without drawing a letter grid. H5P generates the playable grid.';
  if (/\bwords?\s+(?:all\s+)?(?:run|are placed|appear|go)\s+(?:only\s+)?(?:from\s+)?(?:left\s+to\s+right|right\s+to\s+left|top\s+to\s+bottom|bottom\s+to\s+top|in\s+(?:row|column)\s*\d)/i.test(String(task))) {
    return 'Do not claim fixed word positions or directions. H5P generates and places the words at playback.';
  }
  return null;
}
