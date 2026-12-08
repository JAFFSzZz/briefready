import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient, createTestHarness, registerAndLogin } from './testHelper.js';

test('GET /api/health reports provider "groq", AI configuration status, and database without exposing secrets', async () => {
  const srv = await createTestHarness();
  try {
    const rootHealthRes = await fetch(`${srv.baseUrl}/health`);
    assert.equal(rootHealthRes.status, 200);
    const rootHealth = await rootHealthRes.json();
    assert.equal(rootHealth.provider, 'groq');
    assert.equal(rootHealth.model, 'openai/gpt-oss-20b');

    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.provider, 'groq');
    assert.equal(body.model, 'openai/gpt-oss-20b');
    assert.equal(body.aiConfigured, true);
    assert.equal(body.mockMode, false);
    assert.equal(body.database.connected, true);
    assert.equal(JSON.stringify(body).includes('test-only-stub-key'), false);
  } finally {
    await srv.close();
  }

  const srvUnconfigured = await createTestHarness({
    configOverrides: { GROQ_API_KEY: '', GEMINI_API_KEY: '', LLM_API_KEY: '', MOCK_MODE: 'auto' },
  });
  try {
    const res = await fetch(`${srvUnconfigured.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.provider, 'groq');
    assert.equal(body.aiConfigured, false);
    assert.equal(body.mockMode, true);
  } finally {
    await srvUnconfigured.close();
  }
});

test('1. Successful request analysis with mocked Groq structured JSON', async () => {
  const inputText = 'Build a modern e-commerce website with product pages and secure payments. No blog needed.';
  const srv = await createTestHarness({
    llmCall: async () =>
      JSON.stringify({
        requirements: [
          {
            id: 'R1',
            key: 'deliverable',
            name: 'Deliverable type',
            value: 'E-commerce website',
            status: 'confirmed',
            scope: 'included',
            category: 'Deliverables',
            priority: 'high',
            confidence: 0.96,
            explanation: 'Explicitly requested.',
            evidence: [{ messageId: 'msg_1', quote: 'e-commerce website', start: 15, end: 33 }],
          },
          {
            id: 'R2',
            key: 'vague:modern',
            name: 'Design style',
            value: 'modern',
            status: 'unclear',
            scope: 'pending',
            category: 'Design & style',
            priority: 'medium',
            explanation: 'Subjective adjective.',
            question: 'Can you share 2-3 reference sites?',
            evidence: [{ messageId: 'msg_1', quote: 'modern', start: 8, end: 14 }],
          },
          {
            id: 'R3',
            key: 'feature:Blog',
            name: 'Blog',
            value: 'Explicitly excluded by client',
            status: 'confirmed',
            scope: 'excluded',
            category: 'Scope Exclusions',
            priority: 'medium',
            explanation: 'Client explicitly rejected blog.',
            evidence: [{ messageId: 'msg_1', quote: 'No blog needed.', start: 75, end: 90 }],
          },
          {
            id: 'R4',
            key: 'deadline',
            name: 'Deadline',
            value: '',
            status: 'missing',
            scope: 'pending',
            category: 'Deadline',
            priority: 'high',
            explanation: 'No target date stated.',
            question: 'What is your target launch date?',
            evidence: [],
          },
        ],
      }),
  });

  try {
    const client = createClient(srv.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', {
      text: inputText,
      name: 'Storefront',
      category: 'E-commerce',
      messageId: 'msg_1',
    });
    assert.equal(status, 200);
    assert.equal(data.source, 'ai');
    assert.equal(data.provider, 'groq');
    assert.equal(data.requirements.length, 4);
    assert.equal(data.requirements[0].evidence[0].quote, 'e-commerce website');
    assert.equal(
      inputText.slice(data.requirements[0].evidence[0].start, data.requirements[0].evidence[0].end),
      'e-commerce website'
    );
    assert.equal(data.requirements[2].scope, 'excluded');
  } finally {
    await srv.close();
  }
});

test('2. Invalid request handling returns 400 with structured error', async () => {
  const srv = await createTestHarness();
  try {
    const client = createClient(srv.baseUrl);
    await registerAndLogin(client);

    const shortRes = await client.post('/api/analyze', { text: 'hi' });
    assert.equal(shortRes.status, 400);
    assert.equal(shortRes.data.code, 'INVALID_REQUEST');

    const malformedRes = await client.post('/api/analyze', undefined, { rawBody: '{bad json' });
    assert.equal(malformedRes.status, 400);
    assert.equal(malformedRes.data.code, 'INVALID_JSON');

    const badScope = await client.post('/api/validate-scope', {});
    assert.equal(badScope.status, 400);
  } finally {
    await srv.close();
  }
});

test('3. Missing GROQ_API_KEY behavior when MOCK_MODE=false returns 503 error and ignores legacy key vars', async () => {
  const srv = await createTestHarness({
    configOverrides: {
      GROQ_API_KEY: '',
      GEMINI_API_KEY: 'ignored-legacy-gemini-key',
      LLM_API_KEY: 'ignored-legacy-llm-key',
      MOCK_MODE: 'false',
    },
  });
  try {
    const client = createClient(srv.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', {
      text: 'Build a modern website quickly for our bakery.',
    });
    assert.equal(status, 503);
    assert.equal(data.code, 'MISSING_API_KEY');
    assert.equal(data.requirements, undefined);
  } finally {
    await srv.close();
  }
});

test('4. Invalid AI output (malformed JSON or invalid status) is rejected safely', async () => {
  const srvMalformed = await createTestHarness({
    llmCall: async () => 'Not valid JSON at all',
  });
  try {
    const client = createClient(srvMalformed.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', {
      text: 'Build a portfolio website with 4 pages by May 10.',
    });
    assert.equal(status, 502);
    assert.equal(data.code, 'INVALID_LLM_JSON');
  } finally {
    await srvMalformed.close();
  }

  const srvBadStatus = await createTestHarness({
    llmCall: async () =>
      JSON.stringify({
        requirements: [
          { id: 'R1', name: 'Website', status: 'invented_status', category: 'Deliverables', evidence: [] },
        ],
      }),
  });
  try {
    const client = createClient(srvBadStatus.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', {
      text: 'Build a portfolio website with 4 pages by May 10.',
    });
    assert.equal(status, 502);
    assert.equal(data.code, 'INVALID_LLM_OUTPUT');
  } finally {
    await srvBadStatus.close();
  }
});

test('5 & 6. Evidence offset alignment & ScopeGuard downgrade of ungrounded claims', async () => {
  const inputText = 'We need a web app for booking appointments.';
  const srv = await createTestHarness({
    llmCall: async () =>
      JSON.stringify({
        requirements: [
          {
            id: 'R1',
            name: 'Booking web app',
            value: 'web app for booking appointments',
            status: 'confirmed',
            scope: 'included',
            category: 'Deliverables',
            evidence: [{ messageId: 'msg_1', quote: 'web app for booking appointments', start: 999, end: 1030 }],
          },
          {
            id: 'R2',
            name: 'SMS notifications',
            value: 'Automated SMS reminders',
            status: 'confirmed',
            scope: 'included',
            category: 'Features',
            evidence: [{ messageId: 'msg_1', quote: 'send automated SMS reminders', start: 0, end: 28 }],
          },
        ],
      }),
  });

  try {
    const client = createClient(srv.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', {
      text: inputText,
      messageId: 'msg_1',
    });
    assert.equal(status, 200);
    const r1 = data.requirements.find((r) => r.id === 'R1');
    const r2 = data.requirements.find((r) => r.id === 'R2');

    assert.equal(r1.status, 'confirmed');
    assert.equal(inputText.slice(r1.evidence[0].start, r1.evidence[0].end), 'web app for booking appointments');

    assert.equal(r2.status, 'proposed');
    assert.equal(r2.scope, 'pending');
    assert.equal(r2.evidence.length, 0);

    const valRes = await client.post('/api/validate-scope', {
      project: {
        messages: [{ id: 'msg_1', text: inputText }],
        requirements: [
          ...data.requirements,
          { id: 'R9', name: 'Bad Item', status: 'proposed', scope: 'included', evidence: [], history: [] },
        ],
      },
    });
    assert.equal(valRes.status, 200);
    assert.equal(valRes.data.ok, false);
    assert.equal(valRes.data.issues.some((i) => i.reqId === 'R9'), true);
  } finally {
    await srv.close();
  }
});

test('7 & 8. Client reply matching & conflicting reply detection', async () => {
  const project = {
    id: 'proj_stateless',
    name: 'Bakery Site',
    messages: [{ id: 'msg_1', type: 'original', text: 'Need a website with contact form. Launch by May 1.' }],
    requirements: [
      {
        id: 'R1',
        key: 'contact_form',
        name: 'Contact form',
        value: 'Contact form',
        status: 'confirmed',
        scope: 'included',
        category: 'Features',
        evidence: [{ messageId: 'msg_1', quote: 'contact form', start: 20, end: 32 }],
        history: [],
      },
      {
        id: 'R2',
        key: 'deadline',
        name: 'Deadline',
        value: 'May 1',
        status: 'confirmed',
        scope: 'included',
        category: 'Deadline',
        evidence: [{ messageId: 'msg_1', quote: 'May 1', start: 44, end: 49 }],
        history: [],
      },
      {
        id: 'R3',
        key: 'pages',
        name: 'Pages',
        value: '',
        status: 'missing',
        scope: 'pending',
        category: 'Pages',
        evidence: [],
        history: [],
      },
    ],
  };

  const replyText = 'We need 5 pages: Home, About, Menu, Gallery, Contact. Launch by June 15. Maybe add loyalty points.';
  const srv = await createTestHarness({
    llmCall: async () =>
      JSON.stringify({
        proposals: [
          {
            id: 'P1',
            type: 'Resolve',
            reqId: 'R3',
            reqName: 'Pages',
            proposedValue: '5 pages: Home, About, Menu, Gallery, Contact',
            proposedStatus: 'confirmed',
            proposedScope: 'included',
            quote: '5 pages: Home, About, Menu, Gallery, Contact',
            start: 8,
            end: 52,
            explanation: 'Client answered the missing page count.',
          },
          {
            id: 'P2',
            type: 'Resolve',
            reqId: 'R2',
            reqName: 'Deadline',
            proposedValue: 'June 15',
            proposedStatus: 'confirmed',
            proposedScope: 'included',
            quote: 'Launch by June 15',
            start: 54,
            end: 71,
            explanation: 'Different deadline without explicit revision.',
          },
        ],
        unmatched: [
          {
            quote: 'Maybe add loyalty points.',
            start: 73,
            end: 98,
            message: 'Tentative mention — ask if loyalty points are in Phase 1.',
          },
        ],
      }),
  });

  try {
    const client = createClient(srv.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/process-reply', {
      project,
      text: replyText,
      messageId: 'msg_2',
    });
    assert.equal(status, 200);
    assert.equal(data.source, 'ai');
    assert.equal(data.proposals.length, 2);
    assert.equal(data.proposals[0].type, 'Resolve');
    assert.equal(data.proposals[1].type, 'Conflict');
    assert.equal(data.proposals[1].proposedStatus, 'conflict');
    assert.equal(data.proposals[1].previousQuote, 'May 1');
    assert.equal(data.unmatched.length, 1);
  } finally {
    await srv.close();
  }
});

test('9 & 10. Approved update application & rejection of unapproved/invalid updates', async () => {
  const project = {
    id: 'proj_stateless_2',
    name: 'Bakery Site',
    messages: [
      { id: 'msg_1', text: 'Need a website.' },
      { id: 'msg_2', text: 'We need 5 pages.' },
    ],
    requirements: [
      {
        id: 'R1',
        key: 'deliverable',
        name: 'Deliverable',
        value: 'Website',
        status: 'confirmed',
        scope: 'included',
        category: 'Deliverables',
        evidence: [{ messageId: 'msg_1', quote: 'website', start: 7, end: 14 }],
        history: [],
      },
      {
        id: 'R2',
        key: 'pages',
        name: 'Pages',
        value: '',
        status: 'missing',
        scope: 'pending',
        category: 'Pages',
        evidence: [],
        history: [],
      },
    ],
  };

  const validProposal = {
    id: 'P1',
    messageId: 'msg_2',
    type: 'Resolve',
    reqId: 'R2',
    reqName: 'Pages',
    proposedValue: '5 pages',
    proposedStatus: 'confirmed',
    proposedScope: 'included',
    quote: '5 pages',
    start: 8,
    end: 15,
    decision: 'pending',
  };

  const srv = await createTestHarness();
  try {
    const client = createClient(srv.baseUrl);
    await registerAndLogin(client);

    const unapproved = await client.post('/api/apply-updates', {
      project,
      proposal: validProposal,
      approved: false,
    });
    assert.equal(unapproved.status, 400);
    assert.equal(unapproved.data.code, 'UPDATE_NOT_APPROVED');

    const invalidTransition = await client.post('/api/apply-updates', {
      project,
      proposal: { ...validProposal, reqId: 'R1', decision: 'accepted' },
      approved: true,
    });
    assert.equal(invalidTransition.status, 400);
    assert.equal(invalidTransition.data.code, 'INVALID_STATUS_TRANSITION');

    const applied = await client.post('/api/apply-updates', {
      project,
      proposal: { ...validProposal, decision: 'accepted' },
      approved: true,
    });
    assert.equal(applied.status, 200);
    const updatedR2 = applied.data.requirements.find((r) => r.id === 'R2');
    assert.equal(updatedR2.status, 'confirmed');
    assert.equal(updatedR2.value, '5 pages');
    assert.equal(updatedR2.history.length, 1);
    assert.equal(updatedR2.history[0].event, 'resolved');
    assert.equal(updatedR2.history[0].actor, 'user');
  } finally {
    await srv.close();
  }
});

test('11. Mock fallback works across analyze & generate-brief when no GROQ_API_KEY is configured in dev', async () => {
  const srv = await createTestHarness({
    configOverrides: {
      NODE_ENV: 'development',
      GROQ_API_KEY: '',
      MOCK_MODE: 'auto',
    },
  });
  try {
    const client = createClient(srv.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', {
      text: 'Build a modern website quickly with a contact form.',
      messageId: 'msg_1',
    });
    assert.equal(status, 200);
    assert.equal(data.source, 'mock');
    assert.equal(Array.isArray(data.requirements), true);

    const briefRes = await client.post('/api/generate-brief', {
      project: {
        name: 'Mock Brief',
        requirements: data.requirements,
      },
    });
    assert.equal(briefRes.status, 200);
    assert.equal(briefRes.data.source, 'mock');
    assert.equal(briefRes.data.fields.deadline, 'To be confirmed');
  } finally {
    await srv.close();
  }
});

test('12. Production mode NEVER silently uses mock output even if MOCK_MODE=true', async () => {
  const { analyzeRequestService } = await import('../src/services/scopeEngine.js');
  const { getConfig } = await import('../src/config/env.js');
  const prodConfig = getConfig({ NODE_ENV: 'production', GROQ_API_KEY: '', MOCK_MODE: 'true' });
  assert.equal(prodConfig.mockMode, false);
  await assert.rejects(
    () => analyzeRequestService({ text: 'Build a modern website quickly.', messageId: 'msg_1' }, { config: prodConfig }),
    (err) => err.code === 'MISSING_API_KEY'
  );
});

test('POST /api/generate-brief uses Groq SDK with GROQ_MODEL, preserves format, and enforces To be confirmed', async () => {
  let capturedCall = null;
  const srv = await createTestHarness({
    configOverrides: { GROQ_MODEL: 'llama-3.1-8b-instant' },
    clientFactory: () => ({
      chat: {
        completions: {
          async create(params) {
            capturedCall = params;
            return {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      overview: 'Test Project delivers a confirmed corporate website.',
                      deliverables: '- Website',
                      deadline: 'Invented June 1', // Must be overridden to "To be confirmed" since deadline is missing
                      features: 'Invented Dark Mode', // Must be overridden to "To be confirmed" since only proposed
                      pending: '- Deadline\n- Live chat (proposed — needs approval)',
                      openQuestions: '- Target date?',
                    }),
                  },
                },
              ],
            };
          },
        },
      },
    }),
  });
  try {
    const client = createClient(srv.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/generate-brief', {
      project: {
        name: 'Test Project',
        requirements: [
          { id: 'R1', key: 'deliverable', name: 'Deliverable', value: 'Website', status: 'confirmed', scope: 'included', category: 'Deliverables' },
          { id: 'R2', key: 'deadline', name: 'Deadline', value: '', status: 'missing', scope: 'pending', category: 'Deadline', question: 'Target date?' },
          { id: 'R3', key: 'feature:Chat', name: 'Live chat', value: 'Live chat', status: 'proposed', scope: 'pending', category: 'Features' },
        ],
      },
    });
    assert.equal(status, 200);
    assert.equal(data.source, 'ai');
    assert.equal(data.provider, 'groq');
    assert.equal(data.model, 'llama-3.1-8b-instant');
    assert.equal(capturedCall.model, 'llama-3.1-8b-instant');
    assert.equal(capturedCall.response_format.type, 'json_object');
    assert.equal(capturedCall.messages[0].role, 'system');
    assert.equal(capturedCall.messages[1].role, 'user');
    assert.equal(data.fields.overview, 'Test Project delivers a confirmed corporate website.');
    assert.equal(data.fields.deliverables, '- Website');
    assert.equal(data.fields.deadline, 'To be confirmed');
    assert.equal(data.fields.features, 'To be confirmed');
    assert.match(data.fields.pending, /Live chat/);
  } finally {
    await srv.close();
  }
});

test('Groq SDK timeout returns 504 LLM_TIMEOUT without falling back to mock', async () => {
  const srv = await createTestHarness({
    configOverrides: { LLM_TIMEOUT_MS: '3000' },
    clientFactory: () => ({
      chat: {
        completions: {
          create(_params, options) {
            return new Promise((_resolve, reject) => {
              options.signal.addEventListener('abort', () => {
                const err = new Error('Aborted');
                err.name = 'AbortError';
                reject(err);
              });
            });
          },
        },
      },
    }),
  });
  try {
    const client = createClient(srv.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', {
      text: 'Build a modern website quickly with a contact form.',
    });
    assert.equal(status, 504);
    assert.equal(data.code, 'LLM_TIMEOUT');
  } finally {
    await srv.close();
  }
});

test('Groq json_validate_failed retries boundedly (with json_object then prompt-only fallback) and never loops indefinitely', async () => {
  const inputText = 'Build a portfolio website with 3 pages.';
  const callsRecover = [];
  const srvRecover = await createTestHarness({
    clientFactory: () => ({
      chat: {
        completions: {
          async create(params) {
            callsRecover.push(params);
            if (callsRecover.length <= 2) {
              const err = new Error('400 {"error":{"message":"Failed to validate JSON. Please adjust your prompt.","code":"json_validate_failed"}}');
              err.status = 400;
              err.error = { code: 'json_validate_failed', message: 'Failed to validate JSON. Please adjust your prompt.' };
              throw err;
            }
            return {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      requirements: [
                        {
                          id: 'R1',
                          key: 'deliverable',
                          name: 'Deliverable',
                          value: 'portfolio website',
                          status: 'confirmed',
                          scope: 'included',
                          category: 'Deliverables',
                          priority: 'high',
                          explanation: 'Explicitly requested.',
                          question: null,
                          evidence: [{ messageId: 'msg_1', quote: 'portfolio website', start: 8, end: 25 }],
                        },
                      ],
                    }),
                  },
                },
              ],
            };
          },
        },
      },
    }),
  });

  try {
    const client = createClient(srvRecover.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', {
      text: inputText,
      messageId: 'msg_1',
    });
    assert.equal(status, 200);
    assert.equal(data.source, 'ai');
    assert.equal(data.model, 'openai/gpt-oss-20b');
    assert.equal(callsRecover.length, 3);
    assert.equal(callsRecover[0].response_format?.type, 'json_object');
    assert.equal(callsRecover[0].reasoning_effort, 'low');
    assert.equal(callsRecover[1].response_format?.type, 'json_object');
    assert.equal(callsRecover[1].messages.length > callsRecover[0].messages.length, true);
    assert.equal(callsRecover[2].response_format, undefined);
    assert.equal(data.requirements[0].value, 'portfolio website');
  } finally {
    await srvRecover.close();
  }

  let exhaustedAttempts = 0;
  const srvExhaust = await createTestHarness({
    clientFactory: () => ({
      chat: {
        completions: {
          async create() {
            exhaustedAttempts += 1;
            const err = new Error('Failed to validate JSON. Please adjust your prompt.');
            err.status = 400;
            err.error = { code: 'json_validate_failed' };
            throw err;
          },
        },
      },
    }),
  });

  try {
    const client = createClient(srvExhaust.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', { text: inputText });
    assert.equal(status, 502);
    assert.equal(data.code, 'LLM_UPSTREAM_ERROR');
    assert.equal(exhaustedAttempts, 3);
  } finally {
    await srvExhaust.close();
  }

  let nonJson400Attempts = 0;
  const srvOther400 = await createTestHarness({
    clientFactory: () => ({
      chat: {
        completions: {
          async create() {
            nonJson400Attempts += 1;
            const err = new Error('Invalid parameter');
            err.status = 400;
            err.error = { code: 'invalid_request_error' };
            throw err;
          },
        },
      },
    }),
  });

  try {
    const client = createClient(srvOther400.baseUrl);
    await registerAndLogin(client);
    const { status, data } = await client.post('/api/analyze', { text: inputText });
    assert.equal(status, 502);
    assert.equal(data.code, 'LLM_UPSTREAM_ERROR');
    assert.equal(nonJson400Attempts, 1);
  } finally {
    await srvOther400.close();
  }
});

test('CORS rejects disallowed origin with 403', async () => {
  const srv = await createTestHarness({
    configOverrides: { CORS_ORIGIN: 'https://allowed.example.com' },
  });
  try {
    const res = await fetch(`${srv.baseUrl}/api/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(res.status, 403);
  } finally {
    await srv.close();
  }
});
