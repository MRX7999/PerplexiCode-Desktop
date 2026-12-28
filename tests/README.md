# Offline desktop tests

From the repository root, run `npm run build:sidecar` before integration or smoke tests. No provider account, API key, keychain or Tauri process is needed.

- `node tests/smoke/sidecar-smoke.mjs` checks app.hello and app.bootstrap over stdio. Pass two positional arguments to exercise a packaged runtime: the path to its Node executable and the path to its sidecar.cjs.
- `node --test "tests/integration/*.test.mjs"` runs the integration suite on Node 22+.

## Fixtures

```js
import { startMockOpenAI } from './tests/support/mock-openai.mjs';
import { startSidecar } from './tests/support/sidecar-client.mjs';

const mock = await startMockOpenAI({ scenario: 'plain' });
const client = await startSidecar();
try {
  await client.call('settings.update', {
    patch: { provider: 'openai', openai: { baseUrl: mock.url, model: 'fixture' } },
  });
  const { summary } = await client.call('sessions.create', { kind: 'chat' });
  await client.call('sessions.send', { sessionId: summary.id, text: 'Hello' });
  await client.waitForEvent('session.message', (e) => e.sessionId === summary.id && !!e.message.text);
} finally {
  await Promise.all([client.close(), mock.close()]);
}
```

The server listens on an ephemeral IPv4 loopback port. Its URL includes /v1. It records parsed POST bodies in `mock.requests`, never headers. The core sends the full conversation as one user message. Each request consumes one turn in arrival order. Named scripts:

- `plain`, `long` (slow Markdown, code, Unicode, synthetic thinking), `retry` (503 then completion).
- `read_file`, `write_to_file`, `apply_diff`: use example.txt in a temporary workspace. For the diff, seed the file with a single line "before". The write and diff produce "after".
- `execute_command` (echo), `ask_followup_question`, `update_todo_list`, `new_task` (use Orchestrator).

Alternatively pass an array of strings or turn objects, or a function `(body, zeroBasedIndex) => turn`. A turn is assistant XML/text or `{ text, status?, stream?, delayMs?, chunkSize? }`. Delay is between chunks, size is in code points. Streaming defaults to the request flag; force `stream: false` to test the core's JSON fallback. Exhaustion returns HTTP 409. The exported `finish(text)` formats attempt_completion.

The stdio client uses a disposable HOME, USERPROFILE and PERPLEXICODE_HOME, and answers shell calls with an in-memory keychain. Always register `t.after(client.close)` or use finally. Pass `{ home, keychain }` to reuse a caller-managed temporary home and Map across restarts. The caller must remove that home. `client.frames` records only UI-facing RPC results and events. Event waits include history so that events delivered before a method returns are not lost. To ignore old events, save `const since = client.frames.length` immediately before an action and use `waitForEvent(event, predicate, { since, ms: 5000 })`.
