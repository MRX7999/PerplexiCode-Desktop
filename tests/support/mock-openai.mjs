import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

export const finish = (text = 'Fixture complete.') =>
  `<attempt_completion><result>${text}</result></attempt_completion>`;

const answer = 'Hello from the offline fixture.';
const markdown = [
  '<thinking>Inspect the example before summarizing it.</thinking>',
  '## Streaming example',
  '',
  '**Offline** Markdown with Unicode: Привет, мир!',
  '',
  '```typescript',
  'const square = (x: number) => x * x;',
  '```',
  '',
  ...Array.from({ length: 32 }, (_, i) => `${i + 1}. The square of ${i} is \`${i * i}\`.`),
  '',
  'End of stream.',
].join('\n');

export const scenarios = {
  plain: [answer, finish(answer)],
  read_file: ['<read_file><path>example.txt</path></read_file>', finish()],
  write_to_file: [
    '<write_to_file><path>example.txt</path><content>after</content><line_count>1</line_count></write_to_file>',
    finish(),
  ],
  execute_command: ['<execute_command><command>echo fixture-output</command></execute_command>', finish()],
  ask_followup_question: [
    '<ask_followup_question><question>Which color?</question><follow_up><suggest>Blue</suggest><suggest>Green</suggest></follow_up></ask_followup_question>',
    finish(),
  ],
  update_todo_list: [
    '<update_todo_list><todos>[x] Plan\n[-] Test\n[ ] Report</todos></update_todo_list>',
    finish(),
  ],
  new_task: [
    '<new_task><mode>ask</mode><message>Summarize the fixture.</message></new_task>',
    finish('Child finished.'),
    finish('Parent finished.'),
  ],
  apply_diff: [
    '<read_file><path>example.txt</path></read_file>',
    '<apply_diff><path>example.txt</path><diff>\n<<<<<<< SEARCH\nbefore\n=======\nafter\n>>>>>>> REPLACE\n</diff></apply_diff>',
    finish(),
  ],
  retry: [{ status: 503, text: 'Temporary fixture failure' }, finish('Recovered.')],
  long: [{ text: markdown, delayMs: 30, chunkSize: 16 }, finish()],
  html: ['Here is the preview.\n\n```html\n<h1>Offline preview</h1>\n```'],
  svg: ['Here is the graphic.\n\n```svg\n<svg xmlns="http://www.w3.org/2000/svg"><text x="5" y="20">Offline preview</text></svg>\n```'],
};

/**
 * @typedef {{text: string, status?: number, delayMs?: number, chunkSize?: number, stream?: boolean}} Turn
 * @typedef {{messages: {role: string, content: string}[], stream?: boolean, model: string}} RequestBody
 * @param {{scenario?: string | Array<string | Turn> | ((body: RequestBody, index: number) =>
 * string | Turn | Promise<string | Turn>)}} options
 */
export async function startMockOpenAI({ scenario = 'plain' } = {}) {
  const script = typeof scenario === 'string' ? scenarios[scenario] : scenario;
  if (!Array.isArray(script) && typeof script !== 'function') throw new Error('Unknown mock scenario');
  const requests = [];
  const server = createServer(async (req, res) => {
    const json = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'GET' && req.url === '/v1/models') {
      return json(200, { object: 'list', data: [{ id: 'fixture', object: 'model', created: 1, owned_by: 'local-tests' }] });
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      return json(404, { error: { message: 'Expected POST /v1/chat/completions' } });
    }
    try {
      let source = '';
      req.setEncoding('utf8');
      for await (const part of req) source += part;
      const body = JSON.parse(source);
      if (!Array.isArray(body.messages)) return json(400, { error: { message: 'Missing messages' } });
      const index = requests.push(body) - 1;
      const reply = typeof script === 'function' ? await script(body, index) : script[index];
      if (reply === undefined) return json(409, { error: { message: 'Mock script exhausted' } });
      const turn = typeof reply === 'string' ? { text: reply } : reply;
      if (turn.status >= 400) return json(turn.status, { error: { message: turn.text } });
      const base = { id: `chatcmpl-${index}`, created: Math.floor(Date.now() / 1000), model: body.model };
      if (!(turn.stream ?? body.stream)) {
        const message = { role: 'assistant', content: turn.text };
        return json(200, { ...base, object: 'chat.completion', choices: [{ index: 0, message, finish_reason: 'stop' }] });
      }
      const abort = new AbortController();
      res.once('close', () => abort.abort());
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      const send = (delta, finish_reason = null) => {
        const choices = [{ index: 0, delta, finish_reason }];
        res.write('data: ' + JSON.stringify({ ...base, object: 'chat.completion.chunk', choices }) + '\n\n');
      };
      send({ role: 'assistant' });
      const chars = Array.from(turn.text);
      const width = Math.max(1, Math.floor(turn.chunkSize ?? 20));
      for (let i = 0; i < chars.length && !res.destroyed; i += width) {
        if (i && turn.delayMs) await sleep(turn.delayMs, undefined, { signal: abort.signal });
        send({ content: chars.slice(i, i + width).join('') });
      }
      if (res.destroyed) return;
      send({}, 'stop');
      res.end('data: [DONE]\n\n');
    } catch {
      if (res.headersSent) res.destroy();
      else json(500, { error: { message: 'Invalid fixture request or script' } });
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${server.address().port}/v1`,
    requests,
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}
