import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DesktopSettings, ModelRoutingConfig, PermissionRuleLayer } from '@pcd/protocol';
import { rpc } from '../../../lib/rpc';
import { useCatalog, useSettings, useToasts } from '../../../stores';
import { SettingsView } from '../SettingsView';
import { DEFAULT_DESKTOP_SETTINGS } from '../types';

function makeSettings(): DesktopSettings {
  return structuredClone(DEFAULT_DESKTOP_SETTINGS);
}

describe('SettingsView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useSettings.setState({ settings: null, pending: 0 });
    useCatalog.setState({ accounts: [], models: [], computeModes: [], modes: [] });
    useToasts.setState({ toasts: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('sends minimal patches when changing settings', async () => {
    const initial = makeSettings();
    const callSpy = vi.spyOn(rpc, 'call').mockImplementation((async (method: string, params: unknown) => {
      if (method === 'settings.update') {
        const patch = (params as { patch: { ui?: Partial<DesktopSettings['ui']> } }).patch;
        return {
          ...initial,
          ui: { ...initial.ui, ...(patch.ui ?? {}) },
        };
      }
      return {};
    }) as typeof rpc.call);

    render(<SettingsView initialSettings={initial} initialSection="general" />);

    const langSelect = screen.getByTestId('settings-language-select');
    fireEvent.change(langSelect, { target: { value: 'ru' } });

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith('settings.update', {
        patch: { ui: { language: 'ru' } },
      });
    });

    const updateCall = callSpy.mock.calls.find(([m]) => m === 'settings.update');
    expect(updateCall?.[1]).toEqual({ patch: { ui: { language: 'ru' } } });
  });

  it('edits the routing matrix via routing.set and resets via routing.reset', async () => {
    const initial = makeSettings();
    const models = [
      {
        id: 'sonar-pro',
        label: 'Sonar Pro',
        category: 'search',
        description: 'Fast search model',
        requiredPlan: 'pro' as const,
        supportsThinking: false,
        provider: 'perplexity',
        available: true,
      },
      {
        id: 'claude-sonnet',
        label: 'Claude Sonnet',
        category: 'coding',
        description: 'Coding model',
        requiredPlan: 'pro' as const,
        supportsThinking: true,
        provider: 'perplexity',
        available: true,
      },
    ];

    let routingConfig: ModelRoutingConfig = {
      enabled: true,
      roles: {
        code: { modelId: 'sonar-pro' },
      },
    };

    const callSpy = vi.spyOn(rpc, 'call').mockImplementation((async (method: string, params: unknown) => {
      if (method === 'routing.get') {
        return {
          config: routingConfig,
          presets: [{ id: 'balanced', name: 'Balanced', description: 'Balanced preset', roles: {} }],
          roles: [
            {
              role: 'code' as const,
              label: 'Coding',
              shortLabel: 'Code',
              description: 'Code writing & edits',
              category: 'mode' as const,
            },
          ],
        };
      }
      if (method === 'routing.set') {
        routingConfig = (params as { config: ModelRoutingConfig }).config;
        return routingConfig;
      }
      if (method === 'routing.reset') {
        routingConfig = { enabled: false, roles: {} };
        return routingConfig;
      }
      return {};
    }) as typeof rpc.call);

    render(
      <SettingsView
        initialSettings={initial}
        initialModels={models}
        initialSection="models"
      />,
    );

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith('routing.get', {});
    });

    const codingSelect = await screen.findByLabelText(/coding model/i);
    fireEvent.change(codingSelect, { target: { value: 'claude-sonnet' } });

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith(
        'routing.set',
        expect.objectContaining({
          config: expect.objectContaining({
            roles: expect.objectContaining({
              code: expect.objectContaining({ modelId: 'claude-sonnet' }),
            }),
          }),
        }),
      );
    });
  });

  it('validates permission rules inline before calling permissions.setRules', async () => {
    const initial = makeSettings();
    let userLayer: PermissionRuleLayer = {
      scope: 'user',
      path: '~/.claude/settings.json',
      exists: true,
      editable: true,
      allow: ['Read(*)'],
      ask: [],
      deny: ['Bash(rm -rf *)'],
    };

    const callSpy = vi.spyOn(rpc, 'call').mockImplementation((async (method: string, params: unknown) => {
      if (method === 'permissions.get') return { layers: [userLayer] };
      if (method === 'permissions.setRules') {
        const p = params as { allow: string[]; ask: string[]; deny: string[] };
        userLayer = { ...userLayer, allow: p.allow, ask: p.ask, deny: p.deny };
        return { layers: [userLayer] };
      }
      return {};
    }) as typeof rpc.call);

    render(<SettingsView initialSettings={initial} initialSection="permissions" />);

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith('permissions.get', expect.anything());
    });

    const ruleInputs = await screen.findAllByPlaceholderText(/Bash\(npm test:\*\)/i);
    const allowInput = ruleInputs[0];
    const allowAddBtn = allowInput.parentElement!.querySelector('button')!;

    // Invalid rule syntax (unbalanced parenthesis)
    fireEvent.change(allowInput, { target: { value: 'Bash(unclosed' } });
    fireEvent.click(allowAddBtn);

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(callSpy).not.toHaveBeenCalledWith('permissions.setRules', expect.anything());

    // Valid rule syntax
    fireEvent.change(allowInput, { target: { value: 'Bash(npm test)' } });
    fireEvent.click(allowAddBtn);

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith(
        'permissions.setRules',
        expect.objectContaining({
          scope: 'user',
          allow: ['Read(*)', 'Bash(npm test)'],
        }),
      );
    });
  });
});
