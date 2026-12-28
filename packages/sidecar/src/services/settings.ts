import type { OpenAIProviderConfig } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import type { DeepPartial, DesktopSettings } from '@pcd/protocol';
import { baseUrlOrigin, defaultDesktopSettings, normalizeBaseUrl, type SettingsStore } from '../stores/settings';

/** Keychain entry of the OpenAI-compatible API key, bound to the origin it was entered for. */
export function openAIKeySecret(baseUrl: string): string {
  return `pcd.openai.apiKey@${baseUrlOrigin(baseUrl)}`;
}

const TEST_TIMEOUT_MS = 10_000;

export async function readOpenAIKey(ctx: ServiceContext): Promise<string> {
  const { baseUrl, hasApiKey } = ctx.settings.get().openai;
  return hasApiKey ? (await ctx.secrets.get(openAIKeySecret(baseUrl))) || '' : '';
}

/** GET {baseUrl}/models. Only reaches the endpoint the user configured; never perplexity.ai. */
async function testOpenAI(ctx: ServiceContext): Promise<{ ok: boolean; detail: string; models: string[] }> {
  const { baseUrl } = ctx.settings.get().openai;
  const apiKey = await readOpenAIKey(ctx);
  const url = `${baseUrl.replace(/\/+$/, '')}/models`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {}, signal: controller.signal });
    if (!response.ok) {
      return { ok: false, detail: `${url} answered HTTP ${response.status} ${response.statusText}`.trim(), models: [] };
    }
    const body = (await response.json().catch(() => ({}))) as { data?: Array<{ id?: unknown }> };
    const models = Array.isArray(body.data) ? body.data.map((entry) => entry.id).filter((id): id is string => typeof id === 'string') : [];
    return { ok: true, detail: `${url} reachable, ${models.length} model(s).`, models };
  } catch (error) {
    const reason = controller.signal.aborted ? `no answer within ${TEST_TIMEOUT_MS / 1000} s` : (error as Error).message;
    return { ok: false, detail: `${url}: ${reason}`, models: [] };
  } finally {
    clearTimeout(timer);
  }
}

export function registerSettings(ctx: ServiceContext, store: SettingsStore): void {
  ctx.rpc.register('settings.get', () => store.get());
  /** A key never follows the endpoint: changing the origin (or a full reset) deletes it. */
  const dropKeyIfOriginChanged = async (before: DesktopSettings, after: DesktopSettings): Promise<DesktopSettings> => {
    if (!before.openai.hasApiKey || (baseUrlOrigin(before.openai.baseUrl) === baseUrlOrigin(after.openai.baseUrl) && after.openai.hasApiKey)) {
      return after;
    }
    await ctx.secrets.delete(openAIKeySecret(before.openai.baseUrl));
    const next = store.get();
    next.openai.hasApiKey = false;
    return store.replace(next);
  };

  ctx.rpc.register('settings.update', async (params) => {
    if (!params.patch || typeof params.patch !== 'object') throw new RpcFailure('bad_request', 'patch is required');
    const patch: DeepPartial<DesktopSettings> = params.patch;
    if (patch.openai?.baseUrl !== undefined && !normalizeBaseUrl(patch.openai.baseUrl)) {
      throw new RpcFailure('bad_request', 'The endpoint must be an http(s) URL without credentials, query or fragment.');
    }
    const before = store.get();
    return dropKeyIfOriginChanged(before, await store.update(patch));
  });
  ctx.rpc.register('settings.reset', async (params) => {
    const defaults = defaultDesktopSettings();
    const before = store.get();
    if (params.section) {
      const next = store.get();
      next[params.section] = defaults[params.section] as never;
      return store.replace(next);
    }
    return dropKeyIfOriginChanged(before, await store.replace(defaults));
  });
  ctx.rpc.register('settings.setOpenAIKey', async (params): Promise<OpenAIProviderConfig> => {
    if (typeof params.apiKey !== 'string') throw new RpcFailure('bad_request', 'apiKey must be a string');
    const apiKey = params.apiKey.trim();
    const next = store.get();
    const secret = openAIKeySecret(next.openai.baseUrl);
    if (apiKey) {
      await ctx.secrets.set(secret, apiKey);
    } else {
      await ctx.secrets.delete(secret);
    }
    next.openai.hasApiKey = Boolean(apiKey);
    return (await store.replace(next)).openai;
  });
  ctx.rpc.register('settings.testOpenAI', () => testOpenAI(ctx));
}
