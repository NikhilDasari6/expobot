'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const {
  GeminiExplainer,
  AVAILABLE_MODELS,
  EXPLAINER_STYLES,
  MAX_IMAGE_BYTES,
  normalizeImagePayload,
  safeFetch,
  buildSystemInstruction,
  isLikelyGeminiApiKey,
  testGeminiConnection,
  detectOllamaModels,
} = require('../src/main/gemini');

function startMockServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((res) => {
            if (typeof server.closeAllConnections === 'function') {
              server.closeAllConnections();
            }
            server.close(() => res());
          }),
      });
    });
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

test('exports AVAILABLE_MODELS, EXPLAINER_STYLES, and safeFetch cleanly', () => {
  assert.equal(typeof safeFetch, 'function');
  assert.equal(typeof GeminiExplainer, 'function');

  const modelIds = AVAILABLE_MODELS.map((m) => m.id);
  assert.deepEqual(modelIds, [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-4-neon',
  ]);
  for (const id of modelIds) {
    assert.ok(!/gemini-(1\.5|2\.0|2\.5)/i.test(id), `deprecated model found: ${id}`);
  }

  assert.deepEqual(EXPLAINER_STYLES, [
    { id: 'concise', label: 'Concise' },
    { id: 'detailed', label: 'Detailed' },
    { id: 'eli5', label: 'Simple (ELI5)' },
    { id: 'code', label: 'Code & Technical' },
  ]);

  const concise = buildSystemInstruction('concise');
  const detailed = buildSystemInstruction('detailed');
  const eli5 = buildSystemInstruction('eli5');
  const code = buildSystemInstruction('code');
  assert.notEqual(concise, detailed);
  assert.notEqual(concise, eli5);
  assert.notEqual(concise, code);
  assert.equal(buildSystemInstruction('unknown-style'), concise);
});

test('Gemini provider: streams SSE explanation, saves interaction id, and handles follow-up', async () => {
  const requests = [];
  const mock = await startMockServer(async (req, res) => {
    const body = await readJsonBody(req);
    requests.push({ url: req.url, method: req.method, body });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    if (requests.length === 1) {
      res.write(`data: ${JSON.stringify({ event_type: 'interaction.start', interaction: { id: 'inter_123' } })}\n\n`);
      res.write(`data: ${JSON.stringify({ event_type: 'content.delta', delta: { type: 'text', text: 'Hello ' } })}\n\n`);
      res.write(`data: ${JSON.stringify({ event_type: 'content.delta', delta: { type: 'text', text: 'world!' } })}\n\n`);
      res.write(`data: ${JSON.stringify({ event_type: 'interaction.complete', interaction: { id: 'inter_123' } })}\n\n`);
    } else {
      res.write(`data: ${JSON.stringify({ event_type: 'content.delta', delta: { type: 'text', text: 'Follow-up answer.' } })}\n\n`);
      res.write(`data: ${JSON.stringify({ event_type: 'interaction.complete', interaction: { id: 'inter_456' } })}\n\n`);
    }
    res.end();
  });

  try {
    const explainer = new GeminiExplainer({
      provider: 'gemini',
      apiKey: 'test-key-123',
      model: 'gemini-4-hydrogen',
      style: 'eli5',
      geminiBaseUrl: mock.baseUrl,
    });

    const chunks = [];
    let doneText = null;
    let errorMsg = null;

    const result = await explainer.startExplanation('quantum entanglement', {
      onChunk: (delta, full) => chunks.push({ delta, full }),
      onDone: (full) => { doneText = full; },
      onError: (msg) => { errorMsg = msg; },
    });

    assert.equal(errorMsg, null);
    assert.equal(result, 'Hello world!');
    assert.equal(doneText, 'Hello world!');
    assert.deepEqual(chunks, [
      { delta: 'Hello ', full: 'Hello ' },
      { delta: 'world!', full: 'Hello world!' },
    ]);
    assert.equal(explainer.previousInteractionId, 'inter_123');
    assert.equal(requests[0].body.model, 'gemini-4-hydrogen');
    assert.match(requests[0].body.system_instruction, /analogy/i);

    let followUpDone = null;
    await explainer.askFollowUp('Give an example', {
      onDone: (full) => { followUpDone = full; },
    });

    assert.equal(followUpDone, 'Follow-up answer.');
    assert.equal(requests[1].body.previous_interaction_id, 'inter_123');
    assert.equal(requests[1].body.input, 'Give an example');
    assert.equal(explainer.previousInteractionId, 'inter_456');
  } finally {
    await mock.close();
  }
});

test('Gemini provider: automatically falls back to gemini-3.5-flash-lite on 503', async () => {
  const modelsSeen = [];
  const mock = await startMockServer(async (req, res) => {
    const body = await readJsonBody(req);
    modelsSeen.push(body.model);

    if (body.model === 'gemini-4-hydrogen') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 503, message: 'Service overloaded', status: 'UNAVAILABLE' } }));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ event_type: 'content.delta', delta: { type: 'text', text: 'Recovered!' } })}\n\n`);
    res.end();
  });

  try {
    const explainer = new GeminiExplainer({
      provider: 'gemini',
      apiKey: 'test-key-123',
      model: 'gemini-4-hydrogen',
      geminiBaseUrl: mock.baseUrl,
    });

    let doneText = null;
    let errorMsg = null;
    await explainer.startExplanation('test text', {
      onDone: (full) => { doneText = full; },
      onError: (msg) => { errorMsg = msg; },
    });

    assert.equal(errorMsg, null);
    assert.equal(doneText, 'Recovered!');
    assert.equal(modelsSeen[0], 'gemini-4-hydrogen');
    assert.equal(modelsSeen[modelsSeen.length - 1], 'gemini-3.5-flash-lite');
  } finally {
    await mock.close();
  }
});

test('Gemini provider: truncates inputs over 4000 characters', async () => {
  let receivedInput = '';
  const mock = await startMockServer(async (req, res) => {
    const body = await readJsonBody(req);
    receivedInput = body.input;
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ event_type: 'content.delta', delta: { type: 'text', text: 'OK' } })}\n\n`);
    res.end();
  });

  try {
    const explainer = new GeminiExplainer({
      provider: 'gemini',
      apiKey: 'test-key-123',
      geminiBaseUrl: mock.baseUrl,
    });

    const longText = 'A'.repeat(4500);
    await explainer.startExplanation(longText);

    assert.match(receivedInput, /truncated to the first 4000 characters/i);
    assert.equal(explainer.lastSelectedText.length, 4000);
  } finally {
    await mock.close();
  }
});

test('Gemini provider: abort cancels in-flight stream cleanly without calling onError', async () => {
  const mock = await startMockServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ event_type: 'content.delta', delta: { type: 'text', text: 'Part 1' } })}\n\n`);
    const timer = setTimeout(() => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ event_type: 'content.delta', delta: { type: 'text', text: 'Part 2' } })}\n\n`);
        res.end();
      }
    }, 300);
    req.on('close', () => clearTimeout(timer));
  });

  try {
    const explainer = new GeminiExplainer({
      provider: 'gemini',
      apiKey: 'test-key-123',
      geminiBaseUrl: mock.baseUrl,
    });

    const chunks = [];
    let doneCalled = false;
    let errorCalled = false;

    await explainer.startExplanation('abort test', {
      onChunk: (delta) => {
        chunks.push(delta);
        explainer.abort();
      },
      onDone: () => { doneCalled = true; },
      onError: () => { errorCalled = true; },
    });

    assert.deepEqual(chunks, ['Part 1']);
    assert.equal(doneCalled, false);
    assert.equal(errorCalled, false);
  } finally {
    await mock.close();
  }
});

test('Ollama provider: streams /chat/completions SSE, supports optional auth, and preserves follow-up context', async () => {
  const requests = [];
  const mock = await startMockServer(async (req, res) => {
    const body = await readJsonBody(req);
    requests.push({
      url: req.url,
      method: req.method,
      auth: req.headers.authorization,
      body,
    });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
    });

    if (requests.length === 1) {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Local ' } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Ollama!' } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
    } else {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'More detail.' } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
    }
    res.end();
  });

  try {
    const explainer = new GeminiExplainer({
      provider: 'ollama',
      ollamaBaseUrl: `${mock.baseUrl}/v1/`,
      ollamaModel: 'llama3.2',
      style: 'code',
    });

    const chunks = [];
    let doneText = null;
    let errorMsg = null;

    await explainer.startExplanation('const x = arr.reduce((a, b) => a + b, 0);', {
      onChunk: (delta, full) => chunks.push({ delta, full }),
      onDone: (full) => { doneText = full; },
      onError: (msg) => { errorMsg = msg; },
    });

    assert.equal(errorMsg, null);
    assert.equal(doneText, 'Local Ollama!');
    assert.deepEqual(chunks, [
      { delta: 'Local ', full: 'Local ' },
      { delta: 'Ollama!', full: 'Local Ollama!' },
    ]);
    assert.equal(requests[0].url, '/v1/chat/completions');
    assert.equal(requests[0].auth, undefined, 'should not require Authorization header when apiKey is empty');
    assert.equal(requests[0].body.model, 'llama3.2');
    assert.equal(requests[0].body.stream, true);
    assert.equal(requests[0].body.messages.length, 2);
    assert.equal(requests[0].body.messages[0].role, 'system');
    assert.match(requests[0].body.messages[0].content, /syntax|edge cases/i);

    // Update config with API key and style, then ask a follow-up.
    explainer.updateConfig({ apiKey: 'opt-token', style: 'detailed' });
    let followUpText = null;
    await explainer.askFollowUp('What if arr is empty?', {
      onDone: (full) => { followUpText = full; },
    });

    assert.equal(followUpText, 'More detail.');
    assert.equal(requests[1].auth, 'Bearer opt-token');
    assert.equal(requests[1].body.messages.length, 4);
    assert.equal(requests[1].body.messages[2].role, 'assistant');
    assert.equal(requests[1].body.messages[2].content, 'Local Ollama!');
    assert.equal(requests[1].body.messages[3].role, 'user');
    assert.equal(requests[1].body.messages[3].content, 'What if arr is empty?');
  } finally {
    await mock.close();
  }
});

test('Ollama provider: abort cancels in-flight SSE stream cleanly', async () => {
  const mock = await startMockServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Chunk 1' } }] })}\n\n`);
    const timer = setTimeout(() => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Chunk 2' } }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    }, 300);
    req.on('close', () => clearTimeout(timer));
  });

  try {
    const explainer = new GeminiExplainer({
      provider: 'ollama',
      ollamaBaseUrl: `${mock.baseUrl}/v1`,
      ollamaModel: 'llama3.2',
    });

    const chunks = [];
    let doneCalled = false;
    let errorCalled = false;

    await explainer.startExplanation('test abort ollama', {
      onChunk: (delta) => {
        chunks.push(delta);
        explainer.abort();
      },
      onDone: () => { doneCalled = true; },
      onError: () => { errorCalled = true; },
    });

    assert.deepEqual(chunks, ['Chunk 1']);
    assert.equal(doneCalled, false);
    assert.equal(errorCalled, false);
  } finally {
    await mock.close();
  }
});

test('Ollama provider: returns helpful error when localhost connection is refused', async () => {
  // Bind and immediately close a server to get a guaranteed unused localhost port.
  const tmp = await startMockServer((_req, res) => res.end());
  const deadUrl = `${tmp.baseUrl}/v1`;
  await tmp.close();

  const explainer = new GeminiExplainer({
    provider: 'ollama',
    ollamaBaseUrl: deadUrl,
    ollamaModel: 'llama3.2',
  });

  let errorMsg = null;
  await explainer.startExplanation('hello', {
    onError: (msg) => { errorMsg = msg; },
  });

  assert.ok(errorMsg, 'expected an error message');
  assert.match(errorMsg, /ollama serve/i);
});

test('isLikelyGeminiApiKey validates Gemini key format safely', () => {
  assert.equal(isLikelyGeminiApiKey('AIzaSyD1234567890abcdefghijklmnop_qrstu'), true);
  assert.equal(isLikelyGeminiApiKey('not-a-key'), false);
  assert.equal(isLikelyGeminiApiKey('AIzaShort'), false);
  assert.equal(isLikelyGeminiApiKey(''), false);
});

test('testGeminiConnection validates keys against models endpoint', async () => {
  const mock = await startMockServer((req, res) => {
    const key = req.headers['x-goog-api-key'];
    if (key === 'AIzaValidTestKey123456789012345678901234') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'models/gemini-4-hydrogen' }] }));
      return;
    }
    res.writeHead(400, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'API_KEY_INVALID' } }));
  });

  try {
    const okRes = await testGeminiConnection('AIzaValidTestKey123456789012345678901234', {
      baseUrl: mock.baseUrl,
    });
    assert.equal(okRes.ok, true);

    const badRes = await testGeminiConnection('AIzaInvalidKey1234567890123456789012345', {
      baseUrl: mock.baseUrl,
    });
    assert.equal(badRes.ok, false);
    assert.match(badRes.error, /rejected/i);
  } finally {
    await mock.close();
  }
});

test('detectOllamaModels discovers local models from /api/tags and handles offline hosts', async () => {
  const mock = await startMockServer((req, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'llama3.2:latest' }, { name: 'qwen2.5:3b' }] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    const found = await detectOllamaModels(`${mock.baseUrl}/v1`);
    assert.equal(found.available, true);
    assert.deepEqual(found.models, ['llama3.2:latest', 'qwen2.5:3b']);
  } finally {
    await mock.close();
  }

  // Server is closed now -> should report unavailable cleanly
  const offline = await detectOllamaModels(`${mock.baseUrl}/v1`, { timeoutMs: 500 });
  assert.equal(offline.available, false);
  assert.deepEqual(offline.models, []);
});

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2m0AAAAASUVORK5CYII=';

test('normalizeImagePayload validates data URLs, mime types, and size limits', () => {
  const fromDataUrl = normalizeImagePayload({
    dataUrl: `data:image/png;base64,${TINY_PNG_BASE64}`,
    name: 'error.png',
  });
  assert.equal(fromDataUrl.ok, true);
  assert.equal(fromDataUrl.image.mimeType, 'image/png');
  assert.equal(fromDataUrl.image.base64, TINY_PNG_BASE64);
  assert.equal(fromDataUrl.image.name, 'error.png');

  const jpgAlias = normalizeImagePayload({
    base64: TINY_PNG_BASE64,
    mimeType: 'image/jpg',
  });
  assert.equal(jpgAlias.ok, true);
  assert.equal(jpgAlias.image.mimeType, 'image/jpeg');
  assert.equal(jpgAlias.image.name, 'Screenshot');

  const badMime = normalizeImagePayload({
    dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
  });
  assert.equal(badMime.ok, false);

  const oversized = normalizeImagePayload({
    base64: Buffer.alloc(MAX_IMAGE_BYTES + 16).toString('base64'),
    mimeType: 'image/png',
  });
  assert.equal(oversized.ok, false);
  assert.match(oversized.error, /10 MB/i);
});

test('Gemini provider: explains uploaded screenshots and supports follow-ups with attached image', async () => {
  const requests = [];
  const mock = await startMockServer(async (req, res) => {
    const body = await readJsonBody(req);
    requests.push(body);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });

    if (requests.length === 1) {
      res.write(`data: ${JSON.stringify({ event_type: 'interaction.start', interaction: { id: 'img_1' } })}\n\n`);
      res.write(`data: ${JSON.stringify({ event_type: 'content.delta', delta: { type: 'text', text: 'This screenshot shows a 403 error.' } })}\n\n`);
    } else {
      res.write(`data: ${JSON.stringify({ event_type: 'content.delta', delta: { type: 'text', text: 'Updated diagram explained.' } })}\n\n`);
      res.write(`data: ${JSON.stringify({ event_type: 'interaction.complete', interaction: { id: 'img_2' } })}\n\n`);
    }
    res.end();
  });

  try {
    const explainer = new GeminiExplainer({
      provider: 'gemini',
      apiKey: 'test-key-123',
      model: 'gemini-4-hydrogen',
      geminiBaseUrl: mock.baseUrl,
    });

    let doneText = '';
    await explainer.startImageExplanation(
      { dataUrl: `data:image/png;base64,${TINY_PNG_BASE64}`, name: 'shot.png' },
      'Why is this failing?',
      { onDone: (full) => { doneText = full; } }
    );

    assert.equal(doneText, 'This screenshot shows a 403 error.');
    assert.equal(Array.isArray(requests[0].input), true);
    assert.equal(requests[0].input[0].type, 'text');
    assert.match(requests[0].input[0].text, /Why is this failing\?/);
    assert.deepEqual(requests[0].input[1], {
      type: 'image',
      data: TINY_PNG_BASE64,
      mime_type: 'image/png',
    });

    let followText = '';
    await explainer.askFollowUp(
      'Now compare with this one',
      { onDone: (full) => { followText = full; } },
      { image: { dataUrl: `data:image/png;base64,${TINY_PNG_BASE64}`, name: 'shot2.png' } }
    );
    assert.equal(followText, 'Updated diagram explained.');
    assert.equal(requests[1].previous_interaction_id, 'img_1');
    assert.equal(Array.isArray(requests[1].input), true);
    assert.equal(requests[1].input[1].type, 'image');
  } finally {
    await mock.close();
  }
});

test('Ollama provider: sends OpenAI vision image_url payload and handles non-vision model errors cleanly', async () => {
  const requests = [];
  let mode = 'ok';
  const mock = await startMockServer(async (req, res) => {
    const body = await readJsonBody(req);
    requests.push(body);
    if (mode === 'no-vision') {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'model does not support images' } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Chart shows steady growth.' } }] })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  });

  try {
    const explainer = new GeminiExplainer({
      provider: 'ollama',
      ollamaBaseUrl: `${mock.baseUrl}/v1`,
      ollamaModel: 'llama3.2-vision',
    });

    let doneText = '';
    await explainer.startImageExplanation(
      { dataUrl: `data:image/png;base64,${TINY_PNG_BASE64}`, name: 'chart.png' },
      '',
      { onDone: (full) => { doneText = full; } }
    );

    assert.equal(doneText, 'Chart shows steady growth.');
    const userContent = requests[0].messages[1].content;
    assert.equal(Array.isArray(userContent), true);
    assert.equal(userContent[0].type, 'text');
    assert.deepEqual(userContent[1], {
      type: 'image_url',
      image_url: { url: `data:image/png;base64,${TINY_PNG_BASE64}` },
    });

    mode = 'no-vision';
    let errMsg = '';
    await explainer.startImageExplanation(
      { dataUrl: `data:image/png;base64,${TINY_PNG_BASE64}`, name: 'chart.png' },
      '',
      { onError: (msg) => { errMsg = msg; } }
    );
    assert.match(errMsg, /does not support images/i);
    assert.match(errMsg, /vision model/i);
  } finally {
    await mock.close();
  }
});
