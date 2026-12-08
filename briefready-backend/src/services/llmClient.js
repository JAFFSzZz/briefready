import Groq, { APIConnectionTimeoutError, APIUserAbortError } from 'groq-sdk';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

/**
 * Call Groq chat completions using the official `groq-sdk` and return raw JSON text.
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

    const response = await groq.chat.completions.create(
      {
        model: config.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.1,
        response_format: { type: 'json_object' },
      },
      {
        signal: ctl.signal,
      }
    );

    const content = response?.choices?.[0]?.message?.content;
    if (!content) {
      throw new AppError(502, 'INVALID_LLM_OUTPUT', 'Groq returned no text content.');
    }
    return content;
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
