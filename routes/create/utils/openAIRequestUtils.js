export function isGpt5Family(model = '') {
  return /^gpt-[5-9](?:\.|-|$)/i.test(model);
}

// Strict output schemas are not supported by the first GPT-4o snapshot or the
// o1 preview/mini models. Compatible third-party endpoints retain JSON mode.
export function supportsOpenAIStructuredOutputs(model = '', endpoint = '') {
  if (endpoint.replace(/\/$/, '') !== 'https://api.openai.com/v1') return false;
  const name = model.toLowerCase();
  if (name === 'gpt-4o' || /^gpt-4o-mini(?:$|-\d{4}-\d{2}-\d{2}$)/.test(name)) return true;
  const snapshot = name.match(/^gpt-4o-(\d{4}-\d{2}-\d{2})$/)?.[1];
  if (snapshot) return snapshot >= '2024-08-06';
  if (name === 'o1' || /^o1-\d{4}-\d{2}-\d{2}$/.test(name)) return true;
  return /^(?:gpt-4\.1|gpt-[5-9](?:\.\d+)?|o[34])(?:-|$)/.test(name)
    && !/(?:audio|realtime|transcribe|search|chat-latest)/.test(name);
}

// Preserve the existing completion facade fields while retaining reported
// subsets. Missing provider counts stay unknown; token limits are not usage.
export function normalizeCompletionUsage(value) {
  const usage = value && typeof value === 'object' ? value : {};
  const reported = (...values) => values.find(value => Number.isFinite(value) && value >= 0);
  return {
    promptTokens: reported(usage.prompt_tokens, usage.input_tokens, usage.promptTokens, usage.prompt_eval_count),
    completionTokens: reported(usage.completion_tokens, usage.output_tokens, usage.completionTokens, usage.eval_count),
    totalTokens: reported(usage.total_tokens, usage.totalTokens),
    cachedTokens: reported(usage.prompt_tokens_details?.cached_tokens, usage.input_tokens_details?.cached_tokens, usage.cachedTokens),
    cacheWriteTokens: reported(usage.prompt_tokens_details?.cache_write_tokens, usage.input_tokens_details?.cache_write_tokens, usage.cacheWriteTokens),
    reasoningTokens: reported(usage.completion_tokens_details?.reasoning_tokens, usage.output_tokens_details?.reasoning_tokens, usage.reasoningTokens)
  };
}

export function extractBalancedJson(value = '') {
  // Scanning starts at the first JSON delimiter, so outer Markdown fences
  // need no replacement. Preserve literal fences inside question strings.
  const text = String(value).trim();
  const start = text.search(/[\[{]/);
  if (start < 0) return '';

  const opening = text[start];
  const closing = opening === '[' ? ']' : '}';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (character === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (character === opening) depth += 1;
    if (character === closing) depth -= 1;
    if (depth === 0) return text.slice(start, index + 1);
  }
  return '';
}

// Split a prompt at a caller-marked boundary: the stable rules before it are
// sent as a separate instructions block that providers can cache.
export function splitCacheablePrompt(prompt, marker) {
  const index = marker && typeof prompt === 'string' ? prompt.indexOf(marker) : -1;
  return index > 0 ? { instructions: prompt.slice(0, index).trimEnd(), prompt: prompt.slice(index) } : { instructions: '', prompt };
}

export function buildOpenAIStreamingRequest({
  model,
  prompt,
  temperature,
  maxTokens,
  useResponsesApi,
  reasoningEffort = null,
  jsonMode = false,
  jsonSchema = null,
  instructions = '',
  promptCacheKey = null,
  tools = null,
  toolChoice = null,
  officialEndpoint = false
}) {
  // Function tools replace a JSON text protocol; they cannot be combined with
  // a forced JSON text format in the same request.
  const hasTools = Array.isArray(tools) && tools.length > 0;
  const format = hasTools ? null : jsonSchema
    ? { type: 'json_schema', name: jsonSchema.name, schema: jsonSchema.schema, strict: true }
    : (jsonMode ? { type: 'json_object' } : null);
  // Stable instructions first and a stage cache key let the provider reuse the
  // repeated prefix across calls (prompt caching) instead of rebilling it.
  const cacheKey = promptCacheKey && officialEndpoint ? { prompt_cache_key: String(promptCacheKey).slice(0, 64) } : {};
  if (useResponsesApi) {
    return {
      model,
      ...(instructions ? { instructions } : {}),
      input: prompt,
      max_output_tokens: maxTokens,
      stream: true,
      ...cacheKey,
      ...(hasTools ? { tools: tools.map(tool => ({ type: 'function', name: tool.name, description: tool.description, parameters: tool.parameters, strict: false })),
        tool_choice: toolChoice || 'required', parallel_tool_calls: false } : {}),
      ...(format ? { text: { format } } : {}),
      ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {})
    };
  }

  return {
    model,
    messages: [...(instructions ? [{ role: 'system', content: instructions }] : []), { role: 'user', content: prompt }],
    max_completion_tokens: maxTokens,
    stream: true,
    stream_options: { include_usage: true },
    ...cacheKey,
    ...(hasTools ? { tools: tools.map(tool => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.parameters } })),
      tool_choice: toolChoice || 'required', parallel_tool_calls: false } : {}),
    ...(format ? { response_format: jsonSchema
      ? { type: 'json_schema', json_schema: { name: jsonSchema.name, schema: jsonSchema.schema, strict: true } }
      : format } : {}),
    ...(!isGpt5Family(model) && !/^o[134](?:-|$)/i.test(model) ? { temperature } : {})
  };
}

export function extractResponsesOutputText(response = {}) {
  if (typeof response.output_text === 'string' && response.output_text) {
    return response.output_text;
  }

  return (Array.isArray(response.output) ? response.output : [])
    .flatMap(item => Array.isArray(item?.content) ? item.content : [])
    .filter(part => part?.type === 'output_text' && typeof part.text === 'string')
    .map(part => part.text)
    .join('');
}

export function getLearningObjectiveCompletionOptions(model, retry = false) {
  if (!isGpt5Family(model)) {
    return { maxTokens: 2600, reasoningEffort: null };
  }

  return {
    // GPT-5 output budgets include both hidden reasoning and visible JSON.
    // Reserve enough room for both, then double it for the single bounded retry.
    maxTokens: retry ? 24000 : 12000,
    // GPT-5.4 nano supports `none` and is intended for extraction-style work.
    // Older GPT-5 aliases do not all support `none`, so keep those on `low`.
    reasoningEffort: model.toLowerCase().startsWith('gpt-5.4-nano') ? 'none' : 'low'
  };
}

export function getBlueprintCompletionOptions(model, retry = false) {
  if (!isGpt5Family(model)) {
    return { maxTokens: retry ? 4800 : 2400, reasoningEffort: null };
  }

  return {
    // Structured GPT-5 responses share their output budget with reasoning.
    // Keep this aligned with the LO workflow and permit one bounded retry.
    maxTokens: retry ? 24000 : 12000,
    reasoningEffort: model.toLowerCase().startsWith('gpt-5.4-nano') ? 'none' : 'low'
  };
}

export function getQuestionCompletionOptions(model, isLongForm = false) {
  if (!isGpt5Family(model)) {
    return {
      maxTokens: isLongForm ? 4000 : 2000,
      reasoningEffort: null
    };
  }

  return {
    // Responses API output budgets include both reasoning and the visible
    // question JSON. The previous 4,000-token budget could finish before any
    // visible output was emitted by GPT-5 nano.
    maxTokens: isLongForm ? 12000 : 8000,
    reasoningEffort: model.toLowerCase().startsWith('gpt-5.4-nano') ? 'none' : 'low'
  };
}

export function isOpenAIOutputBudgetError(error) {
  return error?.code === 'OPENAI_MAX_OUTPUT_TOKENS';
}

export function buildOpenAIIncompleteResponseError(model, reason = 'unknown') {
  const error = new Error(
    reason === 'max_output_tokens'
      ? `Model ${model} used its output budget before completing the visible response`
      : `Model ${model} returned an incomplete response (${reason})`
  );
  error.code = reason === 'max_output_tokens'
    ? 'OPENAI_MAX_OUTPUT_TOKENS'
    : 'OPENAI_RESPONSE_INCOMPLETE';
  error.incompleteReason = reason;
  return error;
}

export function parseCoursePromptReviewResponse(content = '') {
  const withoutFence = String(content)
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const jsonMatch = withoutFence.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('Prompt review did not return a JSON object');
  }

  const parsed = JSON.parse(jsonMatch[0]);
  const normalizeItems = value => (
    Array.isArray(value)
      ? value.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()).slice(0, 5)
      : []
  );
  const revisedPrompt = typeof parsed.revisedPrompt === 'string'
    ? parsed.revisedPrompt.trim().slice(0, 12000)
    : '';

  return {
    warnings: normalizeItems(parsed.warnings),
    suggestions: normalizeItems(parsed.suggestions),
    revisedPrompt,
    changeSummary: normalizeItems(parsed.changeSummary)
  };
}
