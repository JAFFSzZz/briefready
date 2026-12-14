/**
 * API service layer — the ONLY place the UI talks to the Express backend.
 *
 * Uses HTTP-only session cookies (`credentials: 'include'`) plus an in-memory
 * opaque session Bearer token (`Authorization: Bearer ...`) for cross-origin
 * deployments where browsers restrict third-party cookies, paired with an
 * in-memory CSRF token (`X-CSRF-Token`) on all state-changing requests.
 */
import { load } from '../utils/storage';
import { delay } from '../utils/helpers';
import { mockAnalyze, mockProcessReply, mockValidateScope, mockApplyUpdate } from './mockEngine';
import { buildBrief } from '../utils/brief';

const TIMEOUT_MS = 45000;
const VALID_STATUSES = new Set(['confirmed', 'unclear', 'missing', 'proposed', 'deferred', 'conflict']);
const VALID_PROPOSAL_TYPES = new Set(['Resolve', 'Modify', 'Add', 'Defer', 'Exclude', 'Conflict']);

// Kept strictly in JS memory (never localStorage) for cross-origin session & CSRF protection
let csrfTokenMemory = '';
let sessionTokenMemory = '';

export function setCsrfToken(token) {
  csrfTokenMemory = typeof token === 'string' ? token : '';
}

export function setSessionToken(token) {
  sessionTokenMemory = typeof token === 'string' ? token : '';
}

function config() {
  const s = load('settings', {});
  return {
    baseUrl: (s.apiBaseUrl || import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, ''),
    allowMock: import.meta.env.PROD ? false : s.allowMock !== false,
  };
}

class BackendHttpError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'BackendHttpError';
    this.status = status;
    this.code = code;
    this.isBackendHttpError = true;
  }
}

async function request(method, path, body = undefined, timeoutMs = TIMEOUT_MS) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (sessionTokenMemory) {
    headers.Authorization = `Bearer ${sessionTokenMemory}`;
  }
  if (csrfTokenMemory && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    headers['X-CSRF-Token'] = csrfTokenMemory;
  }

  try {
    const res = await fetch(`${config().baseUrl}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      if (res.status === 401) {
        setSessionToken('');
        setCsrfToken('');
      }
      const msg = parsed?.error || parsed?.message || `Backend responded with HTTP ${res.status}`;
      throw new BackendHttpError(msg, res.status, parsed?.code || 'HTTP_ERROR');
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new BackendHttpError('Backend returned non-JSON response.', res.status, 'INVALID_RESPONSE');
    }
    if (typeof parsed.csrfToken === 'string') {
      setCsrfToken(parsed.csrfToken);
    }
    if (typeof parsed.sessionToken === 'string') {
      setSessionToken(parsed.sessionToken);
    }
    return parsed;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new BackendHttpError(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`, 504, 'TIMEOUT');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callWithOptionalDevMock(path, body, isValid, mockFn) {
  try {
    const data = await request('POST', path, body);
    if (!isValid(data)) {
      throw new BackendHttpError('Backend returned an unexpected or invalid AI response shape.', 502, 'INVALID_SHAPE');
    }
    const source = data.source === 'mock' ? 'mock' : 'ai';
    return {
      data,
      source,
      ...(source === 'mock' ? { fallbackReason: 'Backend is running in explicit development mock mode.' } : {}),
    };
  } catch (err) {
    if (err.isBackendHttpError || !config().allowMock) {
      throw err.isBackendHttpError ? err : new Error(err.message || 'Backend request failed.');
    }
    await delay(450);
    return {
      data: mockFn(body),
      source: 'mock',
      fallbackReason: `Backend unreachable in dev mode (${err.message})`,
    };
  }
}

function isValidRequirementsArray(reqs) {
  return (
    Array.isArray(reqs) &&
    reqs.every(
      (r) =>
        r &&
        typeof r === 'object' &&
        typeof r.id === 'string' &&
        typeof r.name === 'string' &&
        VALID_STATUSES.has(r.status) &&
        Array.isArray(r.evidence)
    )
  );
}

function isValidProposalsArray(props) {
  return (
    Array.isArray(props) &&
    props.every(
      (p) =>
        p &&
        typeof p === 'object' &&
        VALID_PROPOSAL_TYPES.has(p.type) &&
        typeof p.quote === 'string' &&
        typeof p.proposedStatus === 'string'
    )
  );
}

// --- Authentication API ---
export const fetchSession = () => request('GET', '/auth/me');
export const loginRequest = (body) => request('POST', '/auth/login', body);
export const registerRequest = (body) => request('POST', '/auth/register', body);
export const demoSessionRequest = () => request('POST', '/auth/demo', {});
export const resetDemoProjectRemote = (id = 'proj_breifley_demo') =>
  request('POST', `/projects/${encodeURIComponent(id)}/reset`, { confirm: true });
export async function logoutRequest() {
  try {
    return await request('POST', '/auth/logout', {});
  } finally {
    setSessionToken('');
    setCsrfToken('');
  }
}

// --- Project Persistence API (PostgreSQL-backed, ownership-enforced) ---
export const listProjectsRemote = () => request('GET', '/projects');
export const getProjectRemote = (id) => request('GET', `/projects/${encodeURIComponent(id)}`);
export const createProjectRemote = (project) => request('POST', '/projects', project);
export const updateProjectRemote = (id, patch) => request('PATCH', `/projects/${encodeURIComponent(id)}`, patch);
export const deleteProjectRemote = (id, expectedVersion) =>
  request(
    'DELETE',
    `/projects/${encodeURIComponent(id)}${expectedVersion !== undefined && expectedVersion !== null ? `?version=${encodeURIComponent(expectedVersion)}` : ''}`
  );
export const addRequirementRemote = (projectId, requirement) =>
  request('POST', `/projects/${encodeURIComponent(projectId)}/requirements`, requirement);
export const updateRequirementRemote = (projectId, reqId, changes) =>
  request('PATCH', `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(reqId)}`, changes);
export const rejectProposalRemote = (projectId, proposalId, expectedVersion) =>
  request(
    'POST',
    `/projects/${encodeURIComponent(projectId)}/proposals/${encodeURIComponent(proposalId)}/reject`,
    expectedVersion !== undefined ? { expectedVersion } : {}
  );

// --- Scope & AI Workflow API ---
export const analyzeRequest = (body) =>
  callWithOptionalDevMock('/analyze', body, (d) => isValidRequirementsArray(d?.requirements), mockAnalyze);

export const validateScope = (body) =>
  callWithOptionalDevMock(
    '/validate-scope',
    body,
    (d) => typeof d?.ok === 'boolean' && Array.isArray(d?.issues),
    mockValidateScope
  );

export const generateBrief = (body) =>
  callWithOptionalDevMock(
    '/generate-brief',
    body,
    (d) => d?.fields && typeof d.fields === 'object',
    ({ project }) => ({ fields: buildBrief(project) })
  );

export const processReply = (body) =>
  callWithOptionalDevMock('/process-reply', body, (d) => isValidProposalsArray(d?.proposals), mockProcessReply);

export const applyUpdates = (body) =>
  callWithOptionalDevMock('/apply-updates', body, (d) => isValidRequirementsArray(d?.requirements), mockApplyUpdate);

/** Used by Settings. Checks GET /api/health to inspect backend, DB, and AI configuration status. */
export async function checkBackend() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  const { baseUrl } = config();
  try {
    const res = await fetch(`${baseUrl}/health`, { method: 'GET', credentials: 'include', signal: ctl.signal });
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.includes('json')) {
      const info = await res.json();
      const dbOk = info.database?.connected;
      const dbPart = info.database?.configured ? (dbOk ? 'DB connected' : 'DB unreachable') : 'DB not configured';
      if (info.mockMode) {
        return {
          ok: true,
          message: `Backend reachable in explicit dev mock mode (${dbPart}).`,
        };
      }
      if (!info.aiConfigured) {
        return {
          ok: false,
          message: `Backend reachable (${dbPart}), but no LLM API key is configured for "${info.provider}".`,
        };
      }
      return {
        ok: dbOk !== false,
        message: `Backend reachable · AI ready (${info.provider}/${info.model}) · ${dbPart}.`,
      };
    }
    return { ok: false, message: `Unexpected response from ${baseUrl}/health (HTTP ${res.status}).` };
  } catch (e) {
    return { ok: false, message: `Could not reach ${baseUrl}: ${e.message}` };
  } finally {
    clearTimeout(timer);
  }
}
