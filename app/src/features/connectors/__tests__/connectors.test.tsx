import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { McpCatalogTemplate, McpServerSummary } from '@pcd/protocol';
import { rpc } from '../../../lib/rpc';
import { useToasts, useUi } from '../../../stores';
import { ConnectorsView } from '../ConnectorsView';

const SAMPLE_TEMPLATE: McpCatalogTemplate = {
  id: 'github',
  name: 'GitHub',
  description: 'Interact with GitHub repos and pull requests.',
  category: 'general',
  transport: 'stdio',
  installable: true,
  risk: 'standard',
  homepage: 'https://github.com/modelcontextprotocol/servers',
  guide: 'Generate a GitHub PAT with repo scope.',
  requirements: [],
  fields: [
    {
      key: 'GITHUB_TOKEN',
      label: 'Personal Access Token',
      secret: true,
      required: true,
    },
  ],
};

const SAMPLE_SERVER_WITH_PROMPT: McpServerSummary = {
  name: 'docs',
  transport: 'http',
  scope: 'user',
  source: '~/.claude.json',
  enabled: true,
  status: 'connected',
  target: 'https://docs.example.com',
  envKeys: [],
  headerKeys: ['Authorization'],
  editable: true,
  tools: [{ name: 'search_docs', qualifiedName: 'docs__search_docs', description: 'Search docs' }],
  resources: [{ name: 'api-spec' }],
  prompts: [
    {
      name: 'summarize',
      description: 'Summarize a documentation topic',
      arguments: [{ name: 'topic', description: 'Topic name', required: true }],
    },
  ],
};

describe('ConnectorsView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useToasts.setState({ toasts: [] });
    useUi.setState({ tab: 'chat', page: { name: 'connectors' }, draft: undefined, focusComposerTick: 0 });
  });

  afterEach(() => {
    cleanup();
  });

  it('installs a catalog connector with a secret field and never renders the secret value back', async () => {
    const SECRET_TOKEN = 'ghp_SUPER_SECRET_NEVER_ECHO_12345';
    let servers: McpServerSummary[] = [];

    const callSpy = vi.spyOn(rpc, 'call').mockImplementation((async (method: string, params: unknown) => {
      if (method === 'mcp.list') return { servers };
      if (method === 'mcp.catalog') return { templates: [SAMPLE_TEMPLATE] };
      if (method === 'mcp.install') {
        const p = params as { templateId: string; values: Record<string, string>; scope: 'user' };
        servers = [
          {
            name: p.templateId,
            transport: 'stdio',
            scope: p.scope,
            source: '~/.claude.json',
            enabled: true,
            status: 'connected',
            target: 'npx',
            envKeys: Object.keys(p.values),
            headerKeys: [],
            editable: true,
            tools: [],
            resources: [],
            prompts: [],
          },
        ];
        return { servers };
      }
      return {};
    }) as typeof rpc.call);

    const { container } = render(<ConnectorsView />);

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith('mcp.catalog', {});
    });

    // Open Add Connector modal
    fireEvent.click(screen.getByTestId('connectors-add-btn'));

    // Click Configure on GitHub template
    const configureBtn = await screen.findByRole('button', { name: /configure/i });
    fireEvent.click(configureBtn);

    // Secret field must be type="password"
    const secretInput = (await screen.findByLabelText(/personal access token/i)) as HTMLInputElement;
    expect(secretInput.type).toBe('password');

    fireEvent.change(secretInput, { target: { value: SECRET_TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: /install connector/i }));

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith('mcp.install', {
        templateId: 'github',
        values: { GITHUB_TOKEN: SECRET_TOKEN },
        scope: 'user',
        cwd: undefined,
      });
    });

    // Installed server appears, and the secret value NEVER appears anywhere in the DOM
    expect(await screen.findByTestId('mcp-server-github')).toBeTruthy();
    expect(container.innerHTML).not.toContain(SECRET_TOKEN);
  });

  it('runs an MCP prompt with arguments via mcp.getPrompt and inserts text into composer draft', async () => {
    const callSpy = vi.spyOn(rpc, 'call').mockImplementation((async (method: string) => {
      if (method === 'mcp.list') return { servers: [SAMPLE_SERVER_WITH_PROMPT] };
      if (method === 'mcp.catalog') return { templates: [] };
      if (method === 'mcp.getPrompt') {
        return { text: 'Please summarize the authentication guide.' };
      }
      return {};
    }) as typeof rpc.call);

    render(<ConnectorsView />);

    // Expand server details
    const serverRow = await screen.findByTestId('mcp-server-docs');
    const expandBtn = serverRow.querySelector('button')!;
    fireEvent.click(expandBtn);

    // Click Run prompt
    const runBtn = await screen.findByTestId('mcp-prompt-docs-summarize');
    fireEvent.click(runBtn);

    // Required argument validation
    fireEvent.click(screen.getByTestId('mcp-prompt-submit'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(callSpy).not.toHaveBeenCalledWith('mcp.getPrompt', expect.anything());

    // Fill required argument and submit
    const topicInput = screen.getByLabelText(/topic/i);
    fireEvent.change(topicInput, { target: { value: 'authentication' } });
    fireEvent.click(screen.getByTestId('mcp-prompt-submit'));

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith('mcp.getPrompt', {
        name: 'docs',
        prompt: 'summarize',
        args: { topic: 'authentication' },
        cwd: undefined,
      });
    });

    // Draft inserted into active tab composer and page closed
    const ui = useUi.getState();
    expect(ui.draft?.text).toBe('Please summarize the authentication guide.');
    expect(ui.page.name).toBe('workspace');
    expect(ui.focusComposerTick).toBeGreaterThan(0);
  });
});
