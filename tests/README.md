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
  await client.waitForEvent('session.message', (e) => e.sessionId === summary.id && e.message.type === 'text' && !e.message.partial);
} finally {
  await Promise.all([client.close(), mock.close()]);
}
```

The server listens on an ephemeral IPv4 loopback port. Its URL includes /v1. GET /v1/models advertises one model, `fixture`. It records parsed chat POST bodies in `mock.requests`, never headers. The core sends the full conversation as one user message. Each chat request consumes one turn in arrival order. Named scripts:

- `plain`, `long` (slow Markdown, code, Unicode, synthetic thinking), `retry` (503 then completion).
- `html`, `svg`: fenced artifact previews. Disable `ui.autoTitle` for single-response scripts to avoid an additional title request.
- `read_file`, `write_to_file`, `apply_diff`: use example.txt in a temporary workspace. For the diff, seed the file with a single line "before". The write and diff produce "after".
- `execute_command` (echo), `ask_followup_question`, `update_todo_list`, `new_task` (use Orchestrator).

Alternatively pass an array of strings or turn objects, or a function `(body, zeroBasedIndex) => turn`. A turn is assistant XML/text or `{ text, status?, stream?, delayMs?, chunkSize? }`. Delay is between chunks, size is in code points. Streaming defaults to the request flag; force `stream: false` to test the core's JSON fallback. Exhaustion returns HTTP 409. The exported `finish(text)` formats attempt_completion.

The stdio client uses a disposable HOME, USERPROFILE and PERPLEXICODE_HOME, and answers shell calls with an in-memory keychain. Always register `t.after(client.close)` or use finally. Pass `{ home, keychain }` to reuse a caller-managed temporary home and Map across restarts. The caller must remove that home. `client.frames` records only UI-facing RPC results and events. Event waits include history so that events delivered before a method returns are not lost. To ignore old events, save `const since = client.frames.length` immediately before an action and use `waitForEvent(event, predicate, { since, ms: 5000 })`.

## Browser checks

Build the sidecar first, then run these commands from `app/`. The configuration starts Vite on 127.0.0.1:1440 and a clean dev WebSocket sidecar on 127.0.0.1:47840 for each test. Do not run multiple suites against those ports concurrently.

- `npx playwright install chromium webkit` once, if the browsers are not installed.
- `npx tsc -p e2e` to typecheck E2E code separately from the shipped UI.
- `npx playwright test` for Chromium journeys and WebKit smoke checks.
- `PCD_VISUAL=1 npx playwright test --project=chromium --output=test-results/visual` for the screen matrix and axe checks. In PowerShell set `$env:PCD_VISUAL='1'` before the command. Screenshots and any violation details are stored below the output directory.

The development socket uses the real RPC server. Test processes set `PCD_OFFLINE=1` and configure only the loopback OpenAI fixture. The optional screenshot matrix uses the UI store to navigate directly, unlike the user-flow checks. It covers dark/light, English/Russian and 1440×900/1024×700. Axe runs at 1440×900; both sizes check document width. Inspect individual screenshots too, since a panel can clip its own content without affecting document width.
