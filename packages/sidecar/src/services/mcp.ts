import * as path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { loadMcpServers, McpRegistry, saveMcpServerConfig, sanitizeMcpSegment } from '@core/core/mcp';
import type { McpToolProvider } from '@core/agent/task';
import type { McpServerConfig, McpServerState } from '@core/core/mcp';
import { buildMcpCatalogConfig, MCP_CATALOG, type McpCatalogConfig } from '@core/core/mcpCatalog';
import { McpCredentialCache, readMcpCredentialSpec } from '@core/core/mcpCredentials';
import { createMcpOAuthRuntimeProvider, discoverMcpOAuthEndpoints, performMcpOAuthLogin, SecretStorageMcpOAuthStore } from '@core/core/mcpOAuth';
import { scrubSecretsFromText } from '@core/core/diagnostics';
import type { McpScope, McpServerSummary, RpcParams } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import { folder, guardPath, object, parseUrl, readJson, writeJson } from './lib-files';
import { isTrusted } from './permissions';

function variables(spec: unknown): string[] {
  return [...new Set(Array.from((JSON.stringify(spec) || '').matchAll(/\$\{([A-Za-z_]\w*)\}/g), (m) => m[1]))];
}

function connectorEnv(spec: unknown): NodeJS.ProcessEnv {
  const allowed: NodeJS.ProcessEnv = {};
  const names = [...variables(spec)];
  if (process.platform === 'win32') {
    names.push('USERPROFILE', ...Array.from((JSON.stringify(spec) || '').matchAll(/%([A-Za-z_]\w*)%/g), (m) => m[1]));
  }
  for (const name of names) {
    if (!/^(PCD_|PERPLEXICODE_)/i.test(name) && Object.hasOwn(process.env, name)) allowed[name] = process.env[name];
  }
  return allowed;
}

const explicitAuth = (config: McpServerConfig) => Object.keys(config.headers || {}).some((key) => key.toLowerCase() === 'authorization');

function cleanText(config: McpServerConfig, tokens: string[] = []) {
  const secrets = [...Object.values(config.env || {}), ...Object.values(config.headers || {}), ...tokens]
    .flatMap((value) => [value, value.replace(/^(Bearer|Basic)\s+/i, '')])
    .filter(Boolean);
  return (value: string) =>
    scrubSecretsFromText(
      secrets.reduce((s, v) => s.replaceAll(v, '[redacted]'), value || ''),
      '',
    );
}

function custom(p: RpcParams<'mcp.add'>) {
  const secrets: Record<string, string> = {};
  function bind(values?: Record<string, string>) {
    if (!values) return undefined;
    const refs: Record<string, string> = {};
    for (const [key, value] of Object.entries(values)) {
      if (!/^[\w.-]+$/.test(key) || key in Object.prototype || typeof value !== 'string' || !value || /[\0\r\n]/.test(value)) {
        throw new RpcFailure('bad_request', 'Invalid credential name or value.');
      }
      const variable = 'PCD_MCP_' + randomUUID().replaceAll('-', '');
      secrets[variable] = value;
      refs[key] = '${' + variable + '}';
    }
    return refs;
  }
  const spec: McpCatalogConfig = { type: p.transport };
  if (p.transport === 'stdio') {
    if (!p.command?.trim() || /[\0\r\n]/.test(p.command) || (p.args && (!Array.isArray(p.args) || !p.args.every((a) => typeof a === 'string')))) {
      throw new RpcFailure('bad_request', 'Supply an executable and a list of arguments.');
    }
    spec.command = p.command.trim();
    spec.args = p.args;
    if (
      [spec.command, ...(spec.args || [])].some(
        (arg) => scrubSecretsFromText(arg, '') !== arg || /^(?:--?(?:password|token|api[-_]?key|client[-_]?secret)(?:=|$)|https?:\/\/[^/]*@)/i.test(arg),
      )
    ) {
      throw new RpcFailure('bad_request', 'Command arguments are public. Use secure environment or header fields for credentials.');
    }
    spec.env = bind(p.env);
  } else {
    const url = parseUrl(p.url || '');
    if (
      !['http', 'sse'].includes(p.transport) ||
      !url ||
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new RpcFailure('bad_request', 'Supply an HTTP(S) URL without credentials, query or fragment.');
    }
    spec.url = url.href;
    spec.headers = bind(p.headers);
  }
  return { spec, secrets };
}

function template(p: RpcParams<'mcp.install'>, root: string) {
  const entry = MCP_CATALOG.find((e) => e.id === p.templateId);
  if (!entry?.config || entry.category === 'pentest') throw new RpcFailure('bad_request', 'Not an installable template.');
  const secrets: Record<string, string> = {};
  const values = { ...p.values };
  for (const field of entry.inputs) {
    if (!field.secret) {
      if (field.default === '{cwd}' && (!values[field.key] || values[field.key] === '{cwd}')) {
        values[field.key] = folder(p.cwd);
      }
      continue;
    }
    const value = values[field.key];
    if (field.required && !value?.trim()) throw new RpcFailure('bad_request', 'Missing a required credential.');
    if (value) secrets[field.key] = value;
    delete values[field.key];
  }
  return { spec: buildMcpCatalogConfig(entry.id, values, root), secrets };
}

/** Registries are shared by sessions in the same folder, but never across trust boundaries. */
export function registerMcp(ctx: ServiceContext): void {
  const store = {
    get: (key: string) => ctx.secrets.get(key),
    store: (key: string, value: string) => ctx.secrets.set(key, value),
    delete: (key: string) => ctx.secrets.delete(key),
  };
  const cache = new McpCredentialCache(store);
  const oauth = new SecretStorageMcpOAuthStore(store);
  const pool = new Map<string, { registry: McpRegistry; fingerprint: string; clean: (text: string) => string }>();
  const rootFor = (cwd?: string) => (cwd ? folder(cwd) : ctx.desktopDir);
  function target(root: string, scope: McpScope) {
    if (scope === 'user') return path.join(ctx.userHome, '.perplexicode', 'mcp.json');
    if (root === rootFor()) throw new RpcFailure('bad_request', 'Select a project first.');
    if (scope === 'local') return path.join(root, '.perplexicode', 'settings.local.json');
    if (scope === 'project') return path.join(root, '.mcp.json');
    throw new RpcFailure('bad_request', 'Invalid scope.');
  }
  const editable = (root: string, config: McpServerConfig) =>
    config.scope !== 'cli' && config.sourceFile === target(root, config.scope) && object(readMcpCredentialSpec(config.sourceFile, config.name));

  async function refresh(root: string, force = false) {
    const trusted = isTrusted(ctx, root);
    const options = { cwd: root, trustProject: trusted, home: ctx.userHome, env: {} };
    const servers = loadMcpServers(root, options);
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([trusted, servers, servers.map((s) => readMcpCredentialSpec(s.sourceFile, s.name))]))
      .digest('hex');
    const current = pool.get(root);
    if (!force && current?.fingerprint === fingerprint) return current.registry;
    if (current) {
      current.registry.setTrustProject(false);
      current.registry.reloadConfigs();
      await current.registry.closeAll();
    }
    for (const server of servers) {
      const { sourceFile, name } = server;
      const keys = variables(readMcpCredentialSpec(sourceFile, name));
      if (keys.length) await cache.restore(sourceFile, name, keys);
    }
    const registry = new McpRegistry({
      ...options,
      serverEnv: (name, scope, file, spec) => ({
        ...(scope === 'user' || isTrusted(ctx, root) ? connectorEnv(spec) : {}),
        ...cache.env(file, name, spec),
      }),
      oauthProvider: createMcpOAuthRuntimeProvider(oauth),
    });
    const filters = await Promise.all(registry.getStates().map((s) => redactor(s.config)));
    pool.set(root, { registry, fingerprint, clean: (text) => filters.reduce((s, filter) => filter.clean(s), text) });
    return registry;
  }
  async function guarded<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof RpcFailure) throw e;
      throw new RpcFailure('internal', 'MCP operation failed. Check connector settings and credentials.');
    }
  }
  let queue = Promise.resolve();
  function serial<T>(fn: () => Promise<T>) {
    const result = queue.then(() => guarded(fn));
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  // CoreSession.close() duck-types closeAll(). A session must never dispose a sibling's registry.
  ctx.providers.mcpFor = async (cwd): Promise<McpToolProvider> => {
    const root = rootFor(cwd);
    await serial(async () => {
      const previous = pool.get(root)?.registry;
      const next = await refresh(root);
      if (previous && previous !== next) await list(cwd, true);
    });
    const current = () => pool.get(root)!;
    async function use<T>(run: (registry: McpRegistry) => Promise<T>): Promise<T> {
      const registry = await serial(() => refresh(root));
      try {
        const value = await guarded(() => run(registry));
        if (registry !== current().registry) throw new RpcFailure('denied', 'MCP configuration changed during the request.');
        return value;
      } finally {
        if (registry !== current().registry) await registry.closeAll();
      }
    }
    return {
      hasServers: () => current().registry.hasServers(),
      ensureConnected: () =>
        use(async (registry) => {
          const pending = registry.getStates().some((s) => s.status === 'disconnected');
          await registry.ensureConnected();
          if (pending) {
            const filters = await Promise.all(registry.getStates().map((s) => redactor(s.config)));
            if (registry === current().registry) current().clean = (text) => filters.reduce((s, f) => f.clean(s), text);
            await list(cwd, true);
          }
        }),
      formatSystemPromptSection: () => current().clean(current().registry.formatSystemPromptSection()),
      callTool: (server, tool, args) =>
        use(async (registry) => {
          const { content, isError } = await registry.callTool(server, tool, args);
          return { content: current().clean(content), isError };
        }),
      readResource: (server, uri) => use(async (registry) => current().clean(await registry.readResource(server, uri))),
      listResources: (server) =>
        use(async (registry) =>
          (await registry.listResources(server)).map((resource) => ({
            server: current().clean(resource.server),
            uri: current().clean(resource.uri),
            name: current().clean(resource.name),
            description: current().clean(resource.description || ''),
            mimeType: current().clean(resource.mimeType || ''),
          })),
        ),
    };
  };
  ctx.onShutdown(async () => {
    await Promise.all([...pool.values()].map(({ registry }) => registry.closeAll()));
  });

  async function redactor(config: McpServerConfig) {
    const tokens = config.url ? await oauth.get(config.name, config.url).catch(() => undefined) : undefined;
    return {
      clean: cleanText(config, [tokens?.accessToken || '', tokens?.refreshToken || '']),
      loggedIn: !!tokens,
    };
  }
  async function summary(root: string, state: McpServerState): Promise<McpServerSummary> {
    const c = state.config;
    const { clean, loggedIn } = await redactor(c);
    const auth = !!c.url && /401|unauthorized|authentication required/i.test(state.error || '');
    const connected = state.status === 'connected';
    return {
      name: c.name,
      transport: c.type,
      scope: c.scope === 'cli' ? 'local' : c.scope,
      source: c.sourceFile,
      enabled: !c.disabled,
      status: auth ? 'needs_auth' : state.status,
      error: state.status === 'error' ? (auth ? 'Authentication required.' : 'Connection failed.') : undefined,
      target: clean(c.url ? parseUrl(c.url)?.origin || '' : path.basename(c.command || '')),
      editable: editable(root, c),
      envKeys: Object.keys(c.env || {}),
      headerKeys: Object.keys(c.headers || {}),
      tools: connected ? state.tools.map((t) => ({ name: clean(t.name), qualifiedName: clean(t.qualifiedName), description: clean(t.description || '') })) : [],
      resources: connected
        ? state.resources.map((r) => ({ name: clean(r.name), description: clean(r.description || ''), mimeType: clean(r.mimeType || '') }))
        : [],
      prompts: connected
        ? state.prompts.map((p) => ({
            name: clean(p.name),
            description: clean(p.description || ''),
            arguments: p.arguments?.map((a) => ({ name: clean(a.name), required: a.required === true, description: clean(a.description || '') })),
          }))
        : [],
      oauth: c.url ? { supported: !explicitAuth(c), loggedIn } : undefined,
    };
  }
  async function list(cwd?: string, emit = false) {
    const root = rootFor(cwd);
    const registry = await refresh(root);
    const servers = await Promise.all(registry.getStates().map((s) => summary(root, s)));
    if (emit) ctx.rpc.emit('mcp.changed', { cwd, servers });
    return { servers };
  }
  async function changed(cwd?: string, scope?: McpScope) {
    for (const root of pool.keys()) {
      if (scope === 'user' || root === rootFor(cwd)) await refresh(root, true);
    }
    return list(cwd, true);
  }
  async function lookup(cwd: string | undefined, name: string) {
    const root = rootFor(cwd);
    const registry = await refresh(root);
    const state = registry.getStates().find((s) => s.config.name === name);
    if (!state) throw new RpcFailure('not_found', 'Unknown MCP server.');
    return { root, registry, state, config: state.config };
  }
  async function add(p: RpcParams<'mcp.add'> | RpcParams<'mcp.install'>) {
    const root = rootFor(p.cwd);
    const file = target(root, p.scope);
    guardPath(p.scope === 'user' ? ctx.userHome : root, file);
    const name = 'templateId' in p ? p.templateId : p.name;
    if (!/^[a-zA-Z0-9_.-]+$/.test(name) || name in Object.prototype) throw new RpcFailure('bad_request', 'Invalid connector name.');
    const before = readJson(file);
    if (
      (await refresh(root)).getStates().some((s) => sanitizeMcpSegment(s.config.name) === sanitizeMcpSegment(name)) ||
      (before.mcpServers !== undefined && (!object(before.mcpServers) || name in before.mcpServers)) ||
      (p.scope !== 'local' && !before.mcpServers && Object.keys(before).length)
    ) {
      throw new RpcFailure('bad_request', 'A server or incompatible configuration already exists.');
    }
    const { spec, secrets } = 'templateId' in p ? template(p, root) : custom(p);
    saveMcpServerConfig(root, name, spec, p.scope, ctx.userHome);
    if (Object.keys(secrets).length) {
      const saved = readMcpCredentialSpec(file, name);
      try {
        await cache.save(file, name, secrets);
      } catch (e) {
        const latest = readJson(file);
        if (object(latest.mcpServers) && JSON.stringify(latest.mcpServers[name]) === JSON.stringify(saved)) {
          delete latest.mcpServers[name];
          writeJson(file, latest);
        }
        throw e;
      }
    }
    return changed(p.cwd, p.scope);
  }
  async function edit(p: RpcParams<'mcp.remove'> | RpcParams<'mcp.setEnabled'>) {
    const { root, config } = await lookup(p.cwd, p.name);
    if (!editable(root, config) || config.scope === 'cli' || ('scope' in p && p.scope !== config.scope)) {
      throw new RpcFailure('denied', 'Manage this connector in its source configuration.');
    }
    const file = config.sourceFile;
    guardPath(config.scope === 'user' ? ctx.userHome : root, file);
    const raw = readJson(file);
    const servers = raw.mcpServers;
    const spec = object(servers) && servers[p.name];
    if (!object(servers) || !object(spec)) throw new RpcFailure('not_found', 'Missing server configuration.');
    const original = JSON.stringify(spec);
    const secrets = cache.env(file, p.name, spec) as Record<string, string>;
    if ('enabled' in p) {
      if (typeof p.enabled !== 'boolean') throw new RpcFailure('bad_request', 'Expected an enable decision.');
      delete spec.enabled;
      if (p.enabled) delete spec.disabled;
      else spec.disabled = true;
    } else {
      if (variables(spec).length) await cache.remove(file, p.name, variables(spec));
      if (config.url) await oauth.remove(p.name, config.url);
      delete servers[p.name];
    }
    const latest = readJson(file);
    if (!object(latest.mcpServers) || JSON.stringify(latest.mcpServers[p.name]) !== original) {
      throw new RpcFailure('busy', 'Configuration changed. Refresh and retry.');
    }
    if ('enabled' in p) latest.mcpServers[p.name] = spec;
    else delete latest.mcpServers[p.name];
    writeJson(file, latest);
    if ('enabled' in p && Object.keys(secrets).length) {
      try {
        await cache.save(file, p.name, secrets);
      } catch (e) {
        latest.mcpServers[p.name] = JSON.parse(original);
        writeJson(file, latest);
        throw e;
      }
    }
    return changed(p.cwd, config.scope);
  }
  ctx.rpc.register('mcp.catalog', () => ({
    templates: MCP_CATALOG.map((e) => ({
      id: e.id,
      name: e.title,
      description: e.description,
      risk: e.risk,
      homepage: e.docsUrl,
      category: e.category === 'security' || e.category === 'pentest' ? ('security' as const) : ('general' as const),
      installable: !!e.config && e.category !== 'pentest',
      transport: e.config?.type,
      requirements: e.category === 'pentest' ? [] : e.requirements,
      guide: e.category === 'pentest' ? 'Reference only.' : e.notes,
      fields: e.inputs.map((f) => ({ ...f, label: f.secret ? f.label.replace(/ environment variable$/i, '') : f.label })),
    })),
  }));
  ctx.rpc.register('mcp.list', (p) => serial(() => list(p.cwd)));
  ctx.rpc.register('mcp.add', (p) => serial(() => add(p)));
  ctx.rpc.register('mcp.install', (p) => serial(() => add(p)));
  ctx.rpc.register('mcp.remove', (p) => serial(() => edit(p)));
  ctx.rpc.register('mcp.setEnabled', (p) => serial(() => edit(p)));
  ctx.rpc.register('mcp.connect', (p) =>
    guarded(async () => {
      const { root, registry } = await serial(() => lookup(p.cwd, p.name));
      try {
        const state = await registry.connectServer(p.name);
        await list(p.cwd, true);
        if (registry !== pool.get(root)?.registry) throw new RpcFailure('denied', 'MCP configuration changed during connection.');
        return summary(root, state);
      } finally {
        if (registry !== pool.get(root)?.registry) await registry.closeAll();
      }
    }),
  );
  ctx.rpc.register('mcp.getPrompt', (p) =>
    guarded(async () => {
      const { registry, config, state } = await serial(() => lookup(p.cwd, p.name));
      if (state.status !== 'connected' || !state.prompts.some((prompt) => prompt.name === p.prompt)) {
        throw new RpcFailure('not_found', 'Prompt not available.');
      }
      const text = await registry.getPrompt(p.name, p.prompt, p.args);
      return { text: (await redactor(config)).clean(text) };
    }),
  );
  async function authorize({ name, cwd }: RpcParams<'mcp.oauthLogin'>, login: boolean) {
    const { config } = await serial(() => lookup(cwd, name));
    const secure = (value: string) => {
      const u = parseUrl(value);
      return u && !u.username && !u.password && (u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === '127.0.0.1'));
    };
    if (!config.url || !secure(config.url)) throw new RpcFailure('bad_request', 'OAuth requires HTTPS or loopback.');
    if (login) {
      if (explicitAuth(config)) throw new RpcFailure('bad_request', 'This connector already uses an Authorization header.');
      const endpoints = await discoverMcpOAuthEndpoints(config.url, config.oauth);
      if (!secure(endpoints.authorizationUrl) || !secure(endpoints.tokenUrl) || (endpoints.registrationUrl && !secure(endpoints.registrationUrl))) {
        throw new RpcFailure('denied', 'Invalid OAuth endpoints.');
      }
      await performMcpOAuthLogin({
        serverName: name,
        serverUrl: config.url,
        store: oauth,
        oauthConfig: { ...config.oauth, ...endpoints, scopes: config.oauth?.scopes || endpoints.scopesSupported },
        openAuthorizationUrl: (url) => {
          const u = new URL(url);
          if (!secure(url) || [...u.searchParams.keys()].some((k) => /token|secret|password/i.test(k))) {
            throw new RpcFailure('denied', 'Invalid authorization URL.');
          }
          ctx.rpc.emit('mcp.openAuthorization', { url });
        },
      });
    } else await oauth.remove(name, config.url);
    return serial(async () => {
      await changed(cwd, 'user');
      const { registry, root, state } = await lookup(cwd, name);
      const result = login ? await registry.connectServer(name) : state;
      await list(cwd, true);
      return summary(root, result);
    });
  }
  ctx.rpc.register('mcp.oauthLogin', (p) => guarded(() => authorize(p, true)));
  ctx.rpc.register('mcp.oauthLogout', (p) => guarded(() => authorize(p, false)));
}
