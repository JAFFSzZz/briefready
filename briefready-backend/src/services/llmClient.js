import Groq, { APIConnectionTimeoutError, APIUserAbortError } from 'groq-sdk';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

const MAX_JSON_VALIDATE_ATTEMPTS = 3;
const DEFAULT_MAX_COMPLETION_TOKENS = 4096;
const STRICT_JSON_RETRY_INSTRUCTION =
  'CRITICAL JSON CORRECTION: Your previous response failed JSON validation. Return ONLY one raw, syntactically valid JSON object starting with "{" and ending with "}". Do NOT include markdown code fences (```), prose, explanations, comments, or trailing text, and ensure all double quotes inside strings are properly escaped.';

function isJsonValidateFailedError(err) {
  if (err?.status !== 400) return false;
  const code = err?.error?.code || err?.error?.error?.code || err?.code;
  if (code === 'json_validate_failed') return true;
  const msg = String(err?.message || err?.error?.message || err?.error?.error?.message || '');
  return msg.includes('json_validate_failed') || /failed to validate json/i.test(msg);
}

function isGptOssModel(model) {
  return /gpt-oss/i.test(String(model || ''));
}

function buildGroqRequestPayload({ systemPrompt, userPrompt, config, useJsonObjectMode, isRetry }) {
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  if (isRetry) {
    messages.push({ role: 'system', content: STRICT_JSON_RETRY_INSTRUCTION });
  }

  const payload = {
    model: config.model,
    messages,
    temperature: 0.1,
    max_completion_tokens: DEFAULT_MAX_COMPLETION_TOKENS,
  };

  if (useJsonObjectMode) {
    payload.response_format = { type: 'json_object' };
  }

  // Reasoning models like openai/gpt-oss-20b spend completion tokens on reasoning;
  // keeping effort low prevents reasoning overhead from starving or breaking JSON output.
  if (isGptOssModel(config.model)) {
    payload.reasoning_effort = 'low';
  }

  return payload;
}

/**
 * Call Groq chat completions using the official `groq-sdk` and return raw JSON text.
 * Uses simple `response_format: { type: 'json_object' }` with a bounded retry loop
 * specifically for Groq HTTP 400 `json_validate_failed` responses.
 * Reads the key strictly from `config.apiKey` (sourced from `process.env.GROQ_API_KEY`).
 * Never logs API keys or credentials.
 */
export async function callLlmJson({ systemPrompt, userPrompt, config, clientFactory }) {
  if (config.provider !== 'groq') {
    throw new AppError(400, 'UNSUPPORTED_PROVIDER', `Unsupported LLM_PROVIDER "${config.provider}". Expected "groq".`);
  }

  if (!config.hasApiKey) {
    throw new AppError(
      503,
      'MISSING_API_KEY',
      'No GROQ_API_KEY is configured for Groq. Set GROQ_API_KEY in backend environment variables.'
    );
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), config.timeoutMs);

  try {
    const groq = clientFactory
      ? clientFactory(config)
      : new Groq({ apiKey: config.apiKey, timeout: config.timeoutMs });

    let lastErr;
    for (let attempt = 1; attempt <= MAX_JSON_VALIDATE_ATTEMPTS; attempt += 1) {
      if (ctl.signal.aborted) {
        throw new AppError(504, 'LLM_TIMEOUT', `Groq request timed out after ${config.timeoutMs}ms.`);
      }

      // Attempt 1 & 2 enforce Groq JSON object mode; final bounded retry falls back to prompt-guided JSON.
      const useJsonObjectMode = attempt < MAX_JSON_VALIDATE_ATTEMPTS;
      const payload = buildGroqRequestPayload({
        systemPrompt,
        userPrompt,
        config,
        useJsonObjectMode,
        isRetry: attempt > 1,
      });

      try {
        const response = await groq.chat.completions.create(payload, { signal: ctl.signal });
        const content = response?.choices?.[0]?.message?.content;
        if (!content) {
          throw new AppError(502, 'INVALID_LLM_OUTPUT', 'Groq returned no text content.');
        }
        return content;
      } catch (err) {
        lastErr = err;
        if (isJsonValidateFailedError(err) && attempt < MAX_JSON_VALIDATE_ATTEMPTS && !ctl.signal.aborted) {
          logger.warn('Groq json_validate_failed, retrying', {
            attempt,
            maxAttempts: MAX_JSON_VALIDATE_ATTEMPTS,
            model: config.model,
            nextJsonObjectMode: attempt + 1 < MAX_JSON_VALIDATE_ATTEMPTS,
          });
          continue;
        }
        throw err;
      }
    }

    throw lastErr;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (
      err?.name === 'AbortError' ||
      err instanceof APIUserAbortError ||
      err instanceof APIConnectionTimeoutError ||
      ctl.signal.aborted
    ) {
      throw new AppError(504, 'LLM_TIMEOUT', `Groq request timed out after ${config.timeoutMs}ms.`);
    }
    if (typeof err?.status === 'number' && err.status >= 400) {
      logger.warn('Groq upstream error', { status: err.status });
      throw new AppError(
        502,
        'LLM_UPSTREAM_ERROR',
        `Groq provider responded with HTTP ${err.status}${err.message ? `: ${String(err.message).slice(0, 180)}` : ''}`
      );
    }
    logger.error('Groq SDK error', { error: err?.message || 'Unknown error', provider: config.provider });
    throw new AppError(502, 'LLM_NETWORK_ERROR', `Failed to reach Groq API: ${err?.message || 'Unknown error'}`);
  } finally {
    clearTimeout(timer);
  }
}
