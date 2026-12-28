import type { AccountSummary, ComputeModeOption, ModeInfo, ModelInfo, SessionKind } from '@pcd/protocol';
import { create } from 'zustand';
import { rpc } from '@/lib/rpc';

/** Accounts, models, compute modes and agent modes: the "what can I use" catalog. */
interface CatalogState {
  accounts: AccountSummary[];
  models: ModelInfo[];
  computeModes: ComputeModeOption[];
  modes: ModeInfo[];
  defaultModelId?: string;
  setAccounts(accounts: AccountSummary[]): void;
  setModels(models: ModelInfo[]): void;
  receive(patch: Partial<Pick<CatalogState, 'accounts' | 'models' | 'computeModes' | 'modes' | 'defaultModelId'>>): void;
  refreshModels(refresh?: boolean): Promise<void>;
  refreshAccounts(): Promise<void>;
}

export const useCatalog = create<CatalogState>((set) => ({
  accounts: [],
  models: [],
  computeModes: [],
  modes: [],
  setAccounts: (accounts) => set({ accounts }),
  setModels: (models) => set({ models }),
  receive: (patch) => set(patch),
  async refreshModels(refresh) {
    const result = await rpc.call('models.list', { refresh });
    set({ models: result.models, computeModes: result.computeModes, modes: result.modes, defaultModelId: result.defaultModelId });
  },
  async refreshAccounts() {
    set({ accounts: await rpc.call('accounts.list', {}) });
  },
}));

export function modesForKind(modes: ModeInfo[], kind: SessionKind): ModeInfo[] {
  return modes.filter((mode) => mode.kinds.includes(kind));
}

export function modelLabel(models: ModelInfo[], id: string | undefined): string {
  if (!id) return '';
  return models.find((model) => model.id === id)?.label ?? id;
}

/** true when the app can talk to a model: an enabled Perplexity account, or the OpenAI provider configured. */
export function hasUsableProvider(accounts: AccountSummary[], provider: 'perplexity' | 'openai' | undefined, openaiModel: string | undefined): boolean {
  if (provider === 'openai') return Boolean(openaiModel);
  return accounts.some((account) => account.enabled);
}
