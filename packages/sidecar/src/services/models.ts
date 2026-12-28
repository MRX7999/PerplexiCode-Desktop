import type { ComputeModeOption, ModeInfo, ModelInfo, ModelRoutingConfig, RoutingPreset, RoutingRoleInfo, SessionKind } from '@pcd/protocol';
import { getEffectivePlan, planSatisfiesRequirement } from '@core/api/capabilityFetcher';
import { COMPUTE_MODES, compareModels, getModelCatalog, getModelLabel } from '@core/api/modelCatalog';
import type { AccountPlan, AccountSession } from '@core/api/types';
import { MODES } from '@core/agent/modes';
import { applyModelRoutingPreset, defaultModelRouting, MODEL_ACTION_ROLES, MODEL_ROUTING_PRESETS, normalizeModelRouting } from '@core/core/modelRouting';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import type { SettingsStore } from '../stores/settings';
import type { AccountsBackend } from './accounts';

/** Which workspace offers which mode in its picker. */
const MODE_KINDS: Record<string, SessionKind[]> = {
  code: ['code', 'cowork'],
  architect: ['code', 'cowork', 'chat'],
  ask: ['code', 'cowork', 'chat'],
  debug: ['code', 'cowork'],
  orchestrator: ['code', 'cowork'],
  review: ['code'],
};

export function listModes(): ModeInfo[] {
  return MODES.map((mode) => ({
    slug: mode.slug,
    name: mode.name,
    icon: mode.icon,
    description: mode.description,
    whenToUse: mode.whenToUse,
    kinds: MODE_KINDS[mode.slug] || ['code'],
  }));
}

function usable(accounts: AccountSession[]): AccountSession[] {
  return accounts.filter((account) => account.status !== 'disabled' && account.status !== 'expired');
}

function planAvailable(accounts: AccountSession[], required: AccountPlan): boolean {
  return accounts.some((account) => planSatisfiesRequirement(getEffectivePlan(account.capabilities?.plan), required));
}

export class ModelsService {
  constructor(
    private readonly ctx: ServiceContext,
    private readonly accounts: AccountsBackend,
  ) {}

  async catalog(): Promise<{ models: ModelInfo[]; computeModes: ComputeModeOption[]; modes: ModeInfo[]; defaultModelId: string }> {
    const settings = this.ctx.settings.get();
    if (settings.provider === 'openai') {
      const model = settings.openai.model;
      return {
        models: [
          {
            id: model,
            label: model,
            category: 'OpenAI-compatible',
            description: settings.openai.baseUrl,
            requiredPlan: 'free',
            supportsThinking: false,
            provider: 'openai',
            available: true,
          },
        ],
        computeModes: [],
        modes: listModes(),
        defaultModelId: model,
      };
    }
    const accounts = usable((await this.accounts.manager()).getAccounts());
    const catalog = getModelCatalog();
    const thinkingVariants = new Set(catalog.map((model) => model.thinkingModelId).filter((id): id is string => Boolean(id)));
    const models: ModelInfo[] = catalog
      .filter((model) => model.selectable !== false && model.surfaced !== false && !thinkingVariants.has(model.id))
      .sort(compareModels)
      .map((model) => ({
        id: model.id,
        label: model.label,
        category: model.category,
        description: model.description,
        requiredPlan: model.requiredPlan,
        supportsThinking: model.supportsThinking,
        provider: model.provider,
        isNew: model.isNew,
        available: planAvailable(accounts, model.requiredPlan) && accounts.some((account) => !account.capabilities?.blockedModelIds?.includes(model.id)),
      }));
    const computeModes: ComputeModeOption[] = COMPUTE_MODES.map((mode) => ({
      id: mode.id,
      label: mode.label,
      shortLabel: mode.shortLabel,
      description: mode.description,
      requiredPlan: mode.requiredPlan,
      available: planAvailable(accounts, mode.requiredPlan),
    }));
    const preferred = settings.defaults.selection.baseModelId;
    const defaultModelId = models.some((model) => model.id === preferred) ? preferred : models.find((model) => model.available)?.id || 'turbo';
    return { models, computeModes, modes: listModes(), defaultModelId };
  }

  label(modelId: string, thinking: boolean): string {
    return this.ctx.settings.get().provider === 'openai' ? this.ctx.settings.get().openai.model : getModelLabel(modelId, thinking);
  }
}

export function routingPresets(): RoutingPreset[] {
  return MODEL_ROUTING_PRESETS.map((preset) => ({
    id: preset.id,
    label: preset.name,
    description: preset.description,
    requiredPlan: preset.requiredPlan,
    roles: structuredClone(preset.roles),
  }));
}

export function routingRoles(): RoutingRoleInfo[] {
  return MODEL_ACTION_ROLES.map((role) => ({
    role: role.id,
    label: role.label,
    shortLabel: role.shortLabel,
    description: role.description,
    category: role.category,
  }));
}

export function registerModels(ctx: ServiceContext, models: ModelsService, accounts: AccountsBackend, store: SettingsStore): void {
  ctx.rpc.register('models.list', async (params) => {
    if (params.refresh) await accounts.refresh();
    const result = await models.catalog();
    if (params.refresh) ctx.rpc.emit('models.changed', { models: result.models });
    return result;
  });

  const current = (): ModelRoutingConfig => normalizeModelRouting(ctx.settings.get().agent.modelRouting);
  const save = async (config: ModelRoutingConfig): Promise<ModelRoutingConfig> => {
    // Roles are a record: replace it as a whole instead of deep-merging stale roles back in.
    const next = structuredClone(store.get());
    next.agent.modelRouting = normalizeModelRouting(config);
    return normalizeModelRouting((await store.replace(next)).agent.modelRouting);
  };

  ctx.rpc.register('routing.get', () => ({ config: current(), presets: routingPresets(), roles: routingRoles() }));
  ctx.rpc.register('routing.set', (params) => {
    if (!params.config || typeof params.config !== 'object') throw new RpcFailure('bad_request', 'config is required');
    return save(params.config);
  });
  ctx.rpc.register('routing.applyPreset', (params) => {
    const config = applyModelRoutingPreset(params.presetId);
    if (!config) throw new RpcFailure('not_found', `Unknown routing preset '${params.presetId}'.`);
    return save(config);
  });
  ctx.rpc.register('routing.reset', () => save(defaultModelRouting()));
}
