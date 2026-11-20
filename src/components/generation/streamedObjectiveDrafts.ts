import { readJsonPrefix } from './streamedJson';

export type StreamedObjectiveDraft = {
  title?: string;
  text?: string;
  sourceOutlineSection?: string;
  bloomLevel?: string;
  subpoints: string[];
};

function nonemptyString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function readStreamedObjectiveDrafts(output: string): StreamedObjectiveDraft[] {
  const parsed = readJsonPrefix(output) as { objectives?: unknown } | unknown[] | null;
  const objectives: unknown = Array.isArray(parsed) ? parsed : parsed?.objectives;
  if (!Array.isArray(objectives)) return [];

  const drafts: StreamedObjectiveDraft[] = [];
  for (const candidate of objectives as unknown[]) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) break;
    const objective = candidate as Record<string, unknown>;

    const title = nonemptyString(objective.title);
    const text = nonemptyString(objective.text);
    if (!title && !text) break;

    const bloomLevel = nonemptyString(objective.bloomLevel)?.toLowerCase();
    drafts.push({
      title,
      text,
      sourceOutlineSection: nonemptyString(objective.sourceOutlineSection),
      bloomLevel: bloomLevel && /^(remember|understand|apply|analyze|evaluate|create)$/.test(bloomLevel)
        ? bloomLevel
        : undefined,
      subpoints: Array.isArray(objective.subpoints)
        ? objective.subpoints.map(nonemptyString).filter((item): item is string => item !== undefined)
        : []
    });
  }
  return drafts;
}
