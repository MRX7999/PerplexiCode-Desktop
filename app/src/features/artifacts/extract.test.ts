import type { UiMessage } from '@pcd/protocol';
import { describe, expect, it } from 'vitest';
import { extractArtifacts } from './extract';

describe('extractArtifacts', () => {
  it('extracts previewable fenced blocks and ignores plain JS/TS/Python blocks', () => {
    const messages: UiMessage[] = [
      {
        id: 'm1',
        ts: 1000,
        type: 'text',
        text: [
          'Here is a script:',
          '```javascript',
          'alert("should not be an artifact");',
          '```',
          'And an HTML card:',
          '```html title="Status Card"',
          '<div class="card">OK</div>',
          '```',
          'And a diagram:',
          '```mermaid',
          'graph TD; A-->B;',
          '```',
        ].join('\n'),
      },
    ];

    const artifacts = extractArtifacts(messages);
    expect(artifacts).toHaveLength(2);
    expect(artifacts[0]).toMatchObject({
      title: 'Status Card',
      kind: 'html',
      language: 'html',
    });
    expect(artifacts[0]!.versions).toHaveLength(1);
    expect(artifacts[1]).toMatchObject({
      title: 'Mermaid Diagram',
      kind: 'mermaid',
      language: 'mermaid',
    });
  });

  it('versions subsequent fenced blocks with the same title', () => {
    const messages: UiMessage[] = [
      {
        id: 'm1',
        ts: 1000,
        type: 'text',
        text: '```html title="Dashboard"\n<h1>V1</h1>\n```',
      },
      {
        id: 'm2',
        ts: 2000,
        type: 'text',
        text: '```html title="Dashboard"\n<h1>V2</h1>\n```',
      },
      {
        id: 'm3',
        ts: 3000,
        type: 'text',
        partial: true,
        text: '```html title="Dashboard"\n<h1>Streaming V3</h1>\n```',
      },
    ];

    const artifacts = extractArtifacts(messages);
    expect(artifacts).toHaveLength(1);
    const dash = artifacts[0]!;
    expect(dash.versions).toHaveLength(2);
    expect(dash.versions[0]).toMatchObject({ version: 1, content: '<h1>V1</h1>', messageId: 'm1' });
    expect(dash.versions[1]).toMatchObject({ version: 2, content: '<h1>V2</h1>', messageId: 'm2' });
    expect(dash.updatedAt).toBe(2000);
  });

  it('extracts file-backed artifacts from write_to_file and apply_diff tool messages with versioning', () => {
    const messages: UiMessage[] = [
      {
        id: 't1',
        ts: 100,
        type: 'tool',
        tool: {
          name: 'write_to_file',
          path: 'docs/report.md',
          title: 'Write docs/report.md',
          content: '# Report v1\nHello',
        },
      },
      {
        id: 't2',
        ts: 200,
        type: 'tool',
        tool: {
          name: 'write_to_file',
          path: 'src/index.ts',
          title: 'Write src/index.ts',
          content: 'export const x = 1;',
        },
      },
      {
        id: 't3',
        ts: 300,
        type: 'tool',
        tool: {
          name: 'apply_diff',
          path: './docs/report.md',
          title: 'Edit docs/report.md',
        },
      },
      {
        id: 't4',
        ts: 400,
        type: 'tool',
        tool: {
          name: 'write_to_file',
          path: 'data/metrics.csv',
          title: 'Write data/metrics.csv',
          content: 'name,value\na,1\nb,2',
        },
      },
    ];

    const artifacts = extractArtifacts(messages);
    expect(artifacts).toHaveLength(2);

    const report = artifacts[0]!;
    expect(report.sourcePath).toBe('docs/report.md');
    expect(report.kind).toBe('markdown');
    expect(report.versions).toHaveLength(2);
    expect(report.versions[0]!.needsDiskRead).toBe(false);
    expect(report.versions[1]!.needsDiskRead).toBe(true);

    const csv = artifacts[1]!;
    expect(csv.kind).toBe('csv');
    expect(csv.sourcePath).toBe('data/metrics.csv');
  });

  it('extracts JSON, SVG, and Markdown title heuristics', () => {
    const messages: UiMessage[] = [
      {
        id: 'm1',
        ts: 500,
        type: 'completion',
        text: [
          '```json data.json',
          '{"ok": true}',
          '```',
          '```svg',
          '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
          '```',
          '```markdown',
          '# Architecture Spec',
          'Details here.',
          '```',
        ].join('\n'),
      },
    ];

    const artifacts = extractArtifacts(messages);
    expect(artifacts.map((a) => [a.kind, a.title])).toEqual([
      ['json', 'data.json'],
      ['svg', 'SVG Graphic'],
      ['markdown', 'Architecture Spec'],
    ]);
  });

  it('extracts an EOF-terminated fenced block on finalized non-partial messages', () => {
    const messages: UiMessage[] = [
      {
        id: 'm-eof',
        ts: 600,
        type: 'text',
        partial: false,
        text: 'Here is the preview.\n\n```html\n<h1>Offline preview</h1>',
      },
      {
        id: 'm-partial',
        ts: 601,
        type: 'text',
        partial: true,
        text: 'Streaming...\n\n```html\n<h1>Still streaming</h1>',
      },
    ];
    const artifacts = extractArtifacts(messages);
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]!.kind).toBe('html');
    expect(artifacts[0]!.versions[0]!.content).toBe('<h1>Offline preview</h1>');
  });
});
