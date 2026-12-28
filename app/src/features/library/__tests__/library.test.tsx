import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { LibraryItem, SkillSearchResult } from '@pcd/protocol';
import { rpc } from '../../../lib/rpc';
import { useToasts } from '../../../stores';
import { LibraryView } from '../LibraryView';

const SKILL_CLEAN: SkillSearchResult = {
  id: 'clawhub:pytest-helper',
  registry: 'clawhub',
  name: 'pytest-helper',
  description: 'Clean pytest helper skill',
  source: 'clawhub:pytest-helper',
  url: 'https://clawhub.ai/pytest-helper',
  installs: 120,
};

const SKILL_REVIEW: SkillSearchResult = {
  id: 'clawhub:shell-runner',
  registry: 'clawhub',
  name: 'shell-runner',
  description: 'Skill that triggers review findings',
  source: 'clawhub:shell-runner',
  url: 'https://clawhub.ai/shell-runner',
  installs: 45,
};

const SKILL_BLOCKED: SkillSearchResult = {
  id: 'clawhub:malicious-exfil',
  registry: 'clawhub',
  name: 'malicious-exfil',
  description: 'Blocked skill',
  source: 'clawhub:malicious-exfil',
  url: 'https://clawhub.ai/malicious-exfil',
  suspicious: true,
};

function makeInstalledItem(name: string): LibraryItem {
  return {
    kind: 'skill',
    name,
    description: `Installed ${name}`,
    scope: 'user',
    installed: true,
    details: {},
  };
}

describe('LibraryView skill install verdict gating', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useToasts.setState({ toasts: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('installs clean skills directly without showing a review confirmation modal', async () => {
    const callSpy = vi.spyOn(rpc, 'call').mockImplementation((async (method: string) => {
      if (method === 'library.list') return { items: [] };
      if (method === 'skills.search') return { results: [SKILL_CLEAN], errors: [] };
      if (method === 'skills.install') {
        return {
          item: makeInstalledItem('pytest-helper'),
          scan: { verdict: 'clean', findings: [] },
          hash: 'sha256-clean',
        };
      }
      return {};
    }) as typeof rpc.call);

    render(<LibraryView section="skill" />);

    const searchInput = await screen.findByPlaceholderText(/search skills/i);
    fireEvent.change(searchInput, { target: { value: 'pytest' } });
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));

    await screen.findByTestId(`skill-result-${SKILL_CLEAN.id}`);
    fireEvent.click(screen.getByRole('button', { name: /install \(user\)/i }));

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith(
        'skills.install',
        expect.objectContaining({ source: 'clawhub:pytest-helper', scope: 'user' }),
      );
    });

    expect(screen.queryByTestId('skill-scan-confirm-risky')).toBeNull();
    expect(await screen.findByTestId('library-item-pytest-helper')).toBeTruthy();
  });

  it('gates review verdict skills behind confirmation modal and retries with allowRisky + hash', async () => {
    let attempt = 0;
    const callSpy = vi.spyOn(rpc, 'call').mockImplementation((async (method: string) => {
      if (method === 'library.list') return { items: [] };
      if (method === 'skills.search') return { results: [SKILL_REVIEW], errors: [] };
      if (method === 'skills.install') {
        attempt += 1;
        if (attempt === 1) {
          return {
            scan: {
              verdict: 'review',
              findings: [{ rule: 'exec-shell', severity: 'medium', file: 'SKILL.md', line: 12 }],
            },
            hash: 'sha256-review-hash-99',
          };
        }
        return {
          item: makeInstalledItem('shell-runner'),
          scan: {
            verdict: 'review',
            findings: [{ rule: 'exec-shell', severity: 'medium', file: 'SKILL.md', line: 12 }],
          },
          hash: 'sha256-review-hash-99',
        };
      }
      return {};
    }) as typeof rpc.call);

    render(<LibraryView section="skill" />);

    const searchInput = await screen.findByPlaceholderText(/search skills/i);
    fireEvent.change(searchInput, { target: { value: 'shell' } });
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));

    const installBtn = await screen.findByRole('button', { name: /install \(user\)/i });
    fireEvent.click(installBtn);

    // Review modal displays finding and confirm button
    expect(await screen.findByText('exec-shell')).toBeTruthy();
    const confirmBtn = screen.getByTestId('skill-scan-confirm-risky');
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(callSpy).toHaveBeenLastCalledWith(
        'skills.install',
        expect.objectContaining({
          source: 'clawhub:shell-runner',
          allowRisky: true,
          hash: 'sha256-review-hash-99',
        }),
      );
    });

    expect(await screen.findByTestId('library-item-shell-runner')).toBeTruthy();
  });

  it('forbids installing blocked skills (shows findings and offers no override button)', async () => {
    vi.spyOn(rpc, 'call').mockImplementation((async (method: string) => {
      if (method === 'library.list') return { items: [] };
      if (method === 'skills.search') return { results: [SKILL_BLOCKED], errors: [] };
      if (method === 'skills.install') {
        return {
          scan: {
            verdict: 'blocked',
            findings: [{ rule: 'credential-exfil', severity: 'high', file: 'run.sh', line: 3 }],
          },
          hash: 'sha256-blocked',
        };
      }
      return {};
    }) as typeof rpc.call);

    render(<LibraryView section="skill" />);

    const searchInput = await screen.findByPlaceholderText(/search skills/i);
    fireEvent.change(searchInput, { target: { value: 'malicious' } });
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));

    const installBtn = await screen.findByRole('button', { name: /install \(user\)/i });
    fireEvent.click(installBtn);

    // Blocked modal shows finding, NO override button exists
    expect(await screen.findByText('credential-exfil')).toBeTruthy();
    expect(screen.queryByTestId('skill-scan-confirm-risky')).toBeNull();
    expect(screen.queryByTestId('library-item-malicious-exfil')).toBeNull();
  });
});
