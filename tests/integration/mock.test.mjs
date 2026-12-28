import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scenarios, startMockOpenAI } from '../support/mock-openai.mjs';

test('model discovery does not consume a scripted assistant turn', async (t) => {
  const mock = await startMockOpenAI();
  t.after(mock.close);
  const response = await fetch(mock.url + '/models');
  assert.equal(response.status, 200);
  assert.deepEqual(
    (await response.json()).data.map((m) => m.id),
    ['fixture'],
  );
  assert.equal(mock.requests.length, 0);
});

for (const stream of [false, true]) {
  test(`OpenAI fixture: every scripted turn over ${stream ? 'SSE' : 'JSON'}`, async () => {
    for (const [scenario, turns] of Object.entries(scenarios)) {
      const mock = await startMockOpenAI({ scenario });
      try {
        const body = { stream, model: 'fixture', messages: [{ role: 'user', content: 'Hello' }] };
        for (const turn of turns) {
          const response = await fetch(mock.url + '/chat/completions', { method: 'POST', body: JSON.stringify(body) });
          assert.equal(response.status, turn.status ?? 200, scenario);
          if (!response.ok) {
            assert.equal((await response.json()).error.message, turn.text);
            continue;
          }
          if (stream) {
            const data = (await response.text()).trim().split('\n\n');
            assert.equal(data.pop(), 'data: [DONE]');
            const chunks = data.map((s) => JSON.parse(s.slice(6)).choices[0]);
            assert.equal(chunks.at(-1).finish_reason, 'stop');
            assert.equal(chunks.map((c) => c.delta.content).join(''), turn.text ?? turn, scenario);
          } else {
            assert.equal((await response.json()).choices[0].message.content, turn.text ?? turn, scenario);
          }
        }
        assert.deepEqual(
          mock.requests,
          turns.map(() => body),
        );
      } finally {
        await mock.close();
      }
    }
  });
}
