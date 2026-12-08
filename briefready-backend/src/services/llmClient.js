import { GoogleGenAI } from '@google/genai';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

/**
 * Call Google Gemini using the official `@google/genai` SDK and return raw JSON text.
 * Reads the key from `config.apiKey` (sourced from `process.env.GEMINI_API_KEY`).
 * Never logs API keys or credentials.
 */
export async function callLlmJson({ systemPrompt, userPrompt, config, clientFactory }) {
  if (config.provider !== 'gemini') {
    throw new AppError(400, 'UNSUPPORTED_PROVIDER', `Unsupported LLM_PROVIDER "${config.provider}". Expected "gemini".`);
  }

  if (!config.hasApiKey) {
    throw new AppError(
      503,
      'MISSING_API_KEY',
      'No GEMINI_API_KEY is configured for Gemini. Set GEMINI_API_KEY in backend environment variables.'
    );
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), config.timeoutMs);

  try {
    const ai = clientFactory ? clientFactory(config) : new GoogleGenAI({ apiKey: config.apiKey });
    const response = await ai.models.generateContent({
      model: config.model,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        temperature: 0.1,
        responseMimeType: 'application/json',
        abortSignal: ctl.signal,
      },
    });

    const content = response?.text;
    if (!content) {
      throw new AppError(502, 'INVALID_LLM_OUTPUT', 'Gemini returned no text content.');
    }
    return content;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err?.name === 'AbortError' || ctl.signal.aborted) {
      throw new AppError(504, 'LLM_TIMEOUT', `Gemini request timed out after ${config.timeoutMs}ms.`);
    }
    if (typeof err?.status === 'number' && err.status >= 400) {
      logger.warn('Gemini upstream error', { status: err.status });
      throw new AppError(
        502,
        'LLM_UPSTREAM_ERROR',
        `Gemini provider responded with HTTP ${err.status}${err.message ? `: ${String(err.message).slice(0, 180)}` : ''}`
      );
    }
    logger.error('Gemini SDK error', { error: err?.message || 'Unknown error', provider: config.provider });
    throw new AppError(502, 'LLM_NETWORK_ERROR', `Failed to reach Gemini API: ${err?.message || 'Unknown error'}`);
  } finally {
    clearTimeout(timer);
  }
}
