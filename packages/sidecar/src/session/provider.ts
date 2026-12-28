import type { CompletionProvider } from '@core/agent/task';
import type { CompletionRequest, CompletionResult } from '@core/agent/transport';
import { OpenAICompatibleProvider } from '@core/core/openaiProvider';
import type { ServiceContext } from '../context';
import type { AccountsBackend } from '../services/accounts';
import { readOpenAIKey } from '../services/settings';

/**
 * The provider every session uses. It picks the backend per request from the current settings, so
 * switching Perplexity <-> OpenAI-compatible (or editing the endpoint) applies to running sessions
 * from their next request on.
 */
export class DesktopProvider implements CompletionProvider {
  constructor(
    private readonly ctx: ServiceContext,
    private readonly accounts: AccountsBackend,
  ) {}

  /** Perplexity threads can take setup messages; a plain chat/completions endpoint cannot. */
  get supportsSetup(): boolean {
    return this.ctx.settings.get().provider === 'perplexity';
  }

  async complete(request: CompletionRequest): Promise<CompletionResult> {
    const settings = this.ctx.settings.get();
    if (settings.provider === 'openai') {
      const provider = new OpenAICompatibleProvider({
        baseUrl: settings.openai.baseUrl,
        apiKey: (await readOpenAIKey(this.ctx)) || undefined,
        model: settings.openai.model,
      });
      return provider.complete(request);
    }
    return (await this.accounts.transport()).complete(request);
  }
}
