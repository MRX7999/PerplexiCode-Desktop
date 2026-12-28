import { useEffect, useMemo, useState } from 'react';
import type {
  McpCatalogTemplate,
  McpPromptSummary,
  McpScope,
  McpServerSummary,
  McpTransportKind,
} from '@pcd/protocol';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { rpc, RpcCallError } from '../../lib/rpc';
import { MarkdownView } from '../../lib/markdown-view';
import { common } from '../../i18n/common';
import { toast, useUi } from '../../stores';
import {
  ActionButton,
  ConfirmDialog,
  ModalDialog,
  SectionCard,
  SectionHeader,
  SelectInput,
  StatusBadge,
  TextInput,
  ToggleSwitch,
} from '../settings/shared/ui';
import { shellOpenExternal } from '../settings/shared/shellBridge';
import { validateHttpUrl, validateSlug } from '../settings/shared/validation';
import { connectorsStrings } from './strings';

export interface ConnectorsViewProps {
  cwd?: string;
}

interface KeyValuePair {
  id: number;
  key: string;
  value: string;
}

export function ConnectorsView({ cwd }: ConnectorsViewProps) {
  const t = connectorsStrings.useT();
  const [servers, setServers] = useState<McpServerSummary[]>([]);
  const [catalog, setCatalog] = useState<McpCatalogTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [testingName, setTestingName] = useState<string | null>(null);
  const [removingServer, setRemovingServer] = useState<McpServerSummary | null>(null);

  // Prompt runner modal state
  const [activePrompt, setActivePrompt] = useState<{ server: McpServerSummary; prompt: McpPromptSummary } | null>(null);
  const [promptArgs, setPromptArgs] = useState<Record<string, string>>({});
  const [promptError, setPromptError] = useState<string | null>(null);
  const [runningPrompt, setRunningPrompt] = useState(false);

  // Add Connector Modal state
  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState<'catalog' | 'custom'>('catalog');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<'all' | 'general' | 'security'>('all');
  const [selectedTemplate, setSelectedTemplate] = useState<McpCatalogTemplate | null>(null);
  const [templateValues, setTemplateValues] = useState<Record<string, string>>({});
  const [templateScope, setTemplateScope] = useState<McpScope>('user');
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Custom Server form state
  const [customName, setCustomName] = useState('');
  const [customTransport, setCustomTransport] = useState<McpTransportKind>('stdio');
  const [customCommand, setCustomCommand] = useState('');
  const [customArgs, setCustomArgs] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customScope, setCustomScope] = useState<McpScope>('user');
  const [customEnv, setCustomEnv] = useState<KeyValuePair[]>([]);
  const [customHeaders, setCustomHeaders] = useState<KeyValuePair[]>([]);
  const [customError, setCustomError] = useState<string | null>(null);

  // Trust prompt when installing project-scoped stdio server in untrusted cwd
  const [pendingTrustAction, setPendingTrustAction] = useState<null | (() => Promise<void>)>(null);

  const handleError = (err: unknown) => {
    if (err instanceof RpcCallError && err.code === 'unsupported') {
      toast.warning(err.message || t('unsupported'));
      return;
    }
    toast.error(err, common.t('error'));
  };

  const loadServers = async () => {
    setLoading(true);
    try {
      const res = await rpc.call('mcp.list', { cwd });
      setServers(res.servers);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const loadCatalog = async () => {
    try {
      const res = await rpc.call('mcp.catalog', {});
      setCatalog(res.templates);
    } catch {
      // Catalog failure is surfaced when user opens Add Connector
    }
  };

  useEffect(() => {
    void loadServers();
    void loadCatalog();
    const offChanged = rpc.on('mcp.changed', (ev) => {
      if (!ev.cwd || !cwd || ev.cwd === cwd) {
        setServers(ev.servers);
      }
    });
    const offAuth = rpc.on('mcp.openAuthorization', ({ url }) => {
      void shellOpenExternal(url);
    });
    return () => {
      offChanged();
      offAuth();
    };
  }, [cwd]);

  const handleToggleEnabled = async (server: McpServerSummary, enabled: boolean) => {
    try {
      const res = await rpc.call('mcp.setEnabled', { name: server.name, enabled, cwd });
      setServers(res.servers);
    } catch (err) {
      handleError(err);
    }
  };

  const handleTestConnect = async (server: McpServerSummary) => {
    setTestingName(server.name);
    try {
      const updated = await rpc.call('mcp.connect', { name: server.name, cwd });
      setServers((prev) => prev.map((s) => (s.name === updated.name && s.scope === updated.scope ? updated : s)));
      if (updated.status === 'connected') {
        toast.success(t('connectedToast', { name: updated.name }));
      } else if (updated.error) {
        toast.error(updated.error, t('testReconnect'));
      }
    } catch (err) {
      handleError(err);
    } finally {
      setTestingName(null);
    }
  };

  const executePrompt = async (
    server: McpServerSummary,
    prompt: McpPromptSummary,
    args: Record<string, string>,
  ) => {
    setRunningPrompt(true);
    setPromptError(null);
    try {
      const res = await rpc.call('mcp.getPrompt', {
        name: server.name,
        prompt: prompt.name,
        args,
        cwd,
      });
      const ui = useUi.getState();
      ui.setDraft(ui.tab, res.text);
      ui.closePage();
      ui.focusComposer();
      setActivePrompt(null);
      toast.success(t('promptInsertedToast', { name: prompt.name }));
    } catch (err) {
      handleError(err);
    } finally {
      setRunningPrompt(false);
    }
  };

  const openPromptRunner = (server: McpServerSummary, prompt: McpPromptSummary) => {
    const argDefs = prompt.arguments ?? [];
    if (argDefs.length === 0) {
      void executePrompt(server, prompt, {});
      return;
    }
    const init: Record<string, string> = {};
    for (const a of argDefs) init[a.name] = '';
    setPromptArgs(init);
    setPromptError(null);
    setActivePrompt({ server, prompt });
  };

  const handleSubmitPromptModal = async () => {
    if (!activePrompt) return;
    const argDefs = activePrompt.prompt.arguments ?? [];
    for (const a of argDefs) {
      if (a.required && !(promptArgs[a.name] || '').trim()) {
        setPromptError(t('promptRequiredArg', { name: a.name }));
        return;
      }
    }
    await executePrompt(activePrompt.server, activePrompt.prompt, promptArgs);
  };

  const handleOAuthLogin = async (server: McpServerSummary) => {
    try {
      const updated = await rpc.call('mcp.oauthLogin', { name: server.name, cwd });
      setServers((prev) => prev.map((s) => (s.name === updated.name && s.scope === updated.scope ? updated : s)));
    } catch (err) {
      handleError(err);
    }
  };

  const handleOAuthLogout = async (server: McpServerSummary) => {
    try {
      const updated = await rpc.call('mcp.oauthLogout', { name: server.name, cwd });
      setServers((prev) => prev.map((s) => (s.name === updated.name && s.scope === updated.scope ? updated : s)));
    } catch (err) {
      handleError(err);
    }
  };

  const handleRemove = async (server: McpServerSummary) => {
    setRemovingServer(null);
    try {
      const res = await rpc.call('mcp.remove', { name: server.name, scope: server.scope, cwd });
      setServers(res.servers);
      toast.success(t('removedToast', { name: server.name }));
    } catch (err) {
      handleError(err);
    }
  };

  const handleTrustWorkspace = async () => {
    if (!cwd) return;
    try {
      await rpc.call('trust.set', { cwd, trusted: true });
      toast.success(t('trustedToast'));
      await loadServers();
    } catch (err) {
      handleError(err);
    }
  };

  const checkTrustBeforeAction = async (
    scope: McpScope,
    transport: McpTransportKind | undefined,
    action: () => Promise<void>,
  ) => {
    if (scope === 'project' && transport === 'stdio' && cwd) {
      try {
        const trust = await rpc.call('trust.get', { cwd });
        if (!trust.trusted) {
          setPendingTrustAction(() => action);
          return;
        }
      } catch {
        // Proceed if trust.get unavailable
      }
    }
    await action();
  };

  const openTemplateConfig = (tpl: McpCatalogTemplate) => {
    setSelectedTemplate(tpl);
    const defaults: Record<string, string> = {};
    for (const f of tpl.fields) {
      defaults[f.key] = f.secret ? '' : f.default || '';
    }
    setTemplateValues(defaults);
    setTemplateScope('user');
    setTemplateError(null);
  };

  const submitTemplateInstall = async () => {
    if (!selectedTemplate) return;
    for (const f of selectedTemplate.fields) {
      if (f.required && !(templateValues[f.key] || '').trim()) {
        setTemplateError(t('validationRequiredField', { label: f.label }));
        return;
      }
    }
    setTemplateError(null);

    const runInstall = async () => {
      setSubmitting(true);
      const valuesToSend = { ...templateValues };
      // Immediately scrub secret values from component state
      const scrubbed: Record<string, string> = {};
      for (const f of selectedTemplate.fields) {
        scrubbed[f.key] = '';
      }
      setTemplateValues(scrubbed);
      try {
        const res = await rpc.call('mcp.install', {
          templateId: selectedTemplate.id,
          values: valuesToSend,
          scope: templateScope,
          cwd,
        });
        setServers(res.servers);
        toast.success(t('installedToast', { name: selectedTemplate.name }));
        setSelectedTemplate(null);
        setAddOpen(false);
      } catch (err) {
        handleError(err);
      } finally {
        setSubmitting(false);
      }
    };

    await checkTrustBeforeAction(templateScope, selectedTemplate.transport, runInstall);
  };

  const submitCustomServer = async () => {
    const nameCheck = validateSlug(customName);
    if (!nameCheck.valid) {
      setCustomError(t('validationName'));
      return;
    }
    if (customTransport === 'stdio' && !customCommand.trim()) {
      setCustomError(t('validationCommand'));
      return;
    }
    if (customTransport !== 'stdio') {
      const urlCheck = validateHttpUrl(customUrl);
      if (!urlCheck.valid) {
        setCustomError(t('validationUrl'));
        return;
      }
    }
    setCustomError(null);

    const runAdd = async () => {
      setSubmitting(true);
      const envObj: Record<string, string> = {};
      for (const p of customEnv) {
        if (p.key.trim()) envObj[p.key.trim()] = p.value;
      }
      const headersObj: Record<string, string> = {};
      for (const p of customHeaders) {
        if (p.key.trim()) headersObj[p.key.trim()] = p.value;
      }
      const parsedArgs = customArgs
        .trim()
        .split(/\s+/)
        .filter(Boolean);

      // Clear secret values from UI state immediately
      setCustomEnv([]);
      setCustomHeaders([]);

      try {
        const res = await rpc.call('mcp.add', {
          name: customName.trim(),
          transport: customTransport,
          command: customTransport === 'stdio' ? customCommand.trim() : undefined,
          args: customTransport === 'stdio' && parsedArgs.length > 0 ? parsedArgs : undefined,
          url: customTransport !== 'stdio' ? customUrl.trim() : undefined,
          env: customTransport === 'stdio' && Object.keys(envObj).length > 0 ? envObj : undefined,
          headers: customTransport !== 'stdio' && Object.keys(headersObj).length > 0 ? headersObj : undefined,
          scope: customScope,
          cwd,
        });
        setServers(res.servers);
        toast.success(t('installedToast', { name: customName.trim() }));
        setCustomName('');
        setCustomCommand('');
        setCustomArgs('');
        setCustomUrl('');
        setAddOpen(false);
      } catch (err) {
        handleError(err);
      } finally {
        setSubmitting(false);
      }
    };

    await checkTrustBeforeAction(customScope, customTransport, runAdd);
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    return catalog.filter((tpl) => {
      if (catalogCategory !== 'all' && tpl.category !== catalogCategory) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.id.toLowerCase().includes(q)
      );
    });
  }, [catalog, catalogQuery, catalogCategory]);

  const statusMeta = (status: McpServerSummary['status']) => {
    switch (status) {
      case 'connected':
        return { tone: 'success' as const, label: t('statusConnected') };
      case 'error':
        return { tone: 'danger' as const, label: t('statusError') };
      case 'needs_auth':
        return { tone: 'warning' as const, label: t('statusNeedsAuth') };
      case 'untrusted':
        return { tone: 'warning' as const, label: t('statusUntrusted') };
      case 'disabled':
        return { tone: 'neutral' as const, label: t('statusDisabled') };
      default:
        return { tone: 'neutral' as const, label: t('statusDisconnected') };
    }
  };

  const scopeOptions: Array<{ value: McpScope; label: string; disabled?: boolean }> = [
    { value: 'user', label: t('scopeUser') },
    { value: 'project', label: t('scopeProject'), disabled: !cwd },
    { value: 'local', label: t('scopeLocal') },
  ];

  return (
    <div data-testid="connectors-view" className="h-full overflow-y-auto px-6 py-5">
      <div className="mx-auto max-w-4xl">
        <SectionHeader
          title={t('title')}
          description={t('desc')}
          actions={
            <>
              <ActionButton variant="secondary" size="sm" disabled={loading} onClick={() => void loadServers()}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{t('refresh')}</span>
              </ActionButton>
              <ActionButton
                variant="primary"
                size="sm"
                onClick={() => {
                  setAddOpen(true);
                  setSelectedTemplate(null);
                  setCustomError(null);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span data-testid="connectors-add-btn">{t('addConnector')}</span>
              </ActionButton>
            </>
          }
        />

        <SectionCard title={`${t('installedTitle')} (${servers.length})`}>
          {loading ? (
            <div className="py-8 text-center text-xs text-[var(--pc-text-muted)]">{common.t('loading')}</div>
          ) : servers.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--pc-text-muted)]">{t('noServers')}</div>
          ) : (
            servers.map((server) => {
              const key = `${server.scope}:${server.name}`;
              const isExpanded = Boolean(expanded[key]);
              const st = statusMeta(server.status);
              const isTesting = testingName === server.name;

              return (
                <div key={key} data-testid={`mcp-server-${server.name}`} className="py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={server.name}
                        onClick={() => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }))}
                        className="rounded p-0.5 text-[var(--pc-text-secondary)] hover:bg-[var(--pc-glass-pill-hover)]"
                      >
                        {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </button>
                      <Plug className="h-4 w-4 shrink-0 text-[var(--pc-accent)]" />
                      <span className="text-sm font-semibold text-[var(--pc-text-primary)]">
                        {server.name}
                      </span>
                      <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                      <StatusBadge tone="neutral">{server.transport}</StatusBadge>
                      <StatusBadge tone="neutral">
                        {server.scope === 'user'
                          ? t('scopeUserBadge')
                          : server.scope === 'project'
                            ? t('scopeProjectBadge')
                            : server.scope === 'local'
                              ? t('scopeLocalBadge')
                              : server.scope}
                      </StatusBadge>
                      {!server.editable && (
                        <StatusBadge tone="neutral">
                          <Lock className="h-3 w-3" />
                          <span>{t('readOnlyServer')}</span>
                        </StatusBadge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <ActionButton
                        variant="secondary"
                        size="xs"
                        disabled={isTesting}
                        onClick={() => void handleTestConnect(server)}
                      >
                        <RefreshCw className={`h-3 w-3 ${isTesting ? 'animate-spin' : ''}`} />
                        <span>{isTesting ? t('testing') : t('testReconnect')}</span>
                      </ActionButton>

                      {server.oauth?.supported &&
                        (server.oauth.loggedIn ? (
                          <ActionButton
                            variant="ghost"
                            size="xs"
                            onClick={() => void handleOAuthLogout(server)}
                          >
                            <LogOut className="h-3 w-3" />
                            <span>{t('oauthLogout')}</span>
                          </ActionButton>
                        ) : (
                          <ActionButton
                            variant="secondary"
                            size="xs"
                            onClick={() => void handleOAuthLogin(server)}
                          >
                            <LogIn className="h-3 w-3" />
                            <span>{t('oauthLogin')}</span>
                          </ActionButton>
                        ))}

                      <ToggleSwitch
                        checked={server.enabled}
                        ariaLabel={t('toggleEnabled', { name: server.name })}
                        onChange={(enabled) => void handleToggleEnabled(server, enabled)}
                      />

                      {server.editable && (
                        <ActionButton
                          variant="ghost"
                          size="xs"
                          ariaLabel={t('remove')}
                          onClick={() => setRemovingServer(server)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[var(--pc-danger)]" />
                        </ActionButton>
                      )}
                    </div>
                  </div>

                  {/* Summary line */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 pl-7 text-[11px] text-[var(--pc-text-secondary)]">
                    <span>
                      {t('targetLabel')}: <code className="font-mono text-[var(--pc-text-primary)]">{server.target}</code>
                    </span>
                    <span>
                      {t('sourceLabel')}: <code className="font-mono">{server.source}</code>
                    </span>
                    <span>{t('toolsCount', { count: server.tools.length })}</span>
                    <span>{t('resourcesCount', { count: server.resources.length })}</span>
                    <span>{t('promptsCount', { count: server.prompts.length })}</span>
                  </div>

                  {server.error && (
                    <div className="mt-2 ml-7 rounded-[var(--pc-radius-control)] bg-[var(--pc-danger-soft)] px-3 py-1.5 text-xs text-[var(--pc-danger)]">
                      {server.error}
                    </div>
                  )}

                  {server.status === 'untrusted' && cwd && (
                    <div className="mt-2 ml-7 flex flex-wrap items-center justify-between gap-2 rounded-[var(--pc-radius-control)] border border-[var(--pc-warning)]/30 bg-[var(--pc-warning-soft)] px-3 py-2 text-xs">
                      <span className="flex items-center gap-1.5 text-[var(--pc-text-primary)]">
                        <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--pc-warning)]" />
                        {t('trustRequiredBanner')}
                      </span>
                      <ActionButton variant="secondary" size="xs" onClick={() => void handleTrustWorkspace()}>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>{t('trustWorkspaceBtn')}</span>
                      </ActionButton>
                    </div>
                  )}

                  {/* Expanded details: tools, resources, prompts, env/header key names */}
                  {isExpanded && (
                    <div className="mt-3 ml-7 space-y-3 rounded-[var(--pc-radius-control)] border border-[var(--pc-matte-border)] bg-[var(--pc-matte-code)] p-3 text-xs">
                      {server.envKeys.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium text-[var(--pc-text-muted)]">
                            {t('envKeysLabel')}:
                          </span>
                          {server.envKeys.map((k) => (
                            <code
                              key={k}
                              className="rounded bg-[var(--pc-glass-pill)] px-1.5 py-0.5 font-mono text-[11px]"
                            >
                              {k}
                            </code>
                          ))}
                        </div>
                      )}
                      {server.headerKeys.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium text-[var(--pc-text-muted)]">
                            {t('headerKeysLabel')}:
                          </span>
                          {server.headerKeys.map((k) => (
                            <code
                              key={k}
                              className="rounded bg-[var(--pc-glass-pill)] px-1.5 py-0.5 font-mono text-[11px]"
                            >
                              {k}
                            </code>
                          ))}
                        </div>
                      )}

                      {server.tools.length === 0 && server.resources.length === 0 && server.prompts.length === 0 ? (
                        <div className="text-[var(--pc-text-muted)]">{t('noTools')}</div>
                      ) : (
                        <>
                          {server.tools.length > 0 && (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--pc-text-secondary)]">
                                <Wrench className="h-3 w-3" />
                                <span>{t('toolsCount', { count: server.tools.length })}</span>
                              </div>
                              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                                {server.tools.map((tool) => (
                                  <div
                                    key={tool.qualifiedName}
                                    className="rounded border border-[var(--pc-matte-border)] bg-[var(--pc-matte-card)] px-2.5 py-1.5"
                                  >
                                    <div className="font-mono text-[11px] font-medium text-[var(--pc-text-primary)]">
                                      {tool.name}
                                    </div>
                                    {tool.description && (
                                      <div className="mt-0.5 line-clamp-2 text-[11px] text-[var(--pc-text-secondary)]">
                                        {tool.description}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {server.resources.length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[11px] font-semibold text-[var(--pc-text-secondary)]">
                                {t('resourcesCount', { count: server.resources.length })}
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {server.resources.map((r) => (
                                  <StatusBadge key={r.name} tone="neutral">
                                    {r.name}
                                  </StatusBadge>
                                ))}
                              </div>
                            </div>
                          )}

                          {server.prompts.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-[var(--pc-text-secondary)]">
                                {t('promptsCount', { count: server.prompts.length })}
                              </div>
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                {server.prompts.map((p) => (
                                  <div
                                    key={p.name}
                                    className="flex items-start justify-between gap-2 rounded border border-[var(--pc-matte-border)] bg-[var(--pc-matte-card)] px-2.5 py-2"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-mono text-[11px] font-medium text-[var(--pc-text-primary)]">
                                        /{p.name}
                                      </div>
                                      {p.description && (
                                        <div className="mt-0.5 line-clamp-2 text-[11px] text-[var(--pc-text-secondary)]">
                                          {p.description}
                                        </div>
                                      )}
                                    </div>
                                    <ActionButton
                                      variant="secondary"
                                      size="xs"
                                      data-testid={`mcp-prompt-${server.name}-${p.name}`}
                                      disabled={runningPrompt}
                                      onClick={() => openPromptRunner(server, p)}
                                    >
                                      <Play className="h-3 w-3" />
                                      <span>{t('runPrompt')}</span>
                                    </ActionButton>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </SectionCard>
      </div>

      {/* Add Connector Modal */}
      <ModalDialog
        open={addOpen}
        title={t('addModalTitle')}
        maxWidth="max-w-2xl"
        onClose={() => {
          setAddOpen(false);
          setSelectedTemplate(null);
          setTemplateValues({});
          setCustomEnv([]);
          setCustomHeaders([]);
        }}
      >
        <div className="space-y-4">
          {/* Tabs */}
          <div className="inline-flex rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] p-0.5">
            <button
              type="button"
              data-testid="connectors-tab-catalog"
              aria-pressed={addTab === 'catalog'}
              onClick={() => {
                setAddTab('catalog');
                setSelectedTemplate(null);
              }}
              className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors ${
                addTab === 'catalog'
                  ? 'bg-[var(--pc-accent-soft)] text-[var(--pc-accent)]'
                  : 'text-[var(--pc-text-secondary)] hover:text-[var(--pc-text-primary)]'
              }`}
            >
              {t('tabCatalog')}
            </button>
            <button
              type="button"
              data-testid="connectors-tab-custom"
              aria-pressed={addTab === 'custom'}
              onClick={() => setAddTab('custom')}
              className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors ${
                addTab === 'custom'
                  ? 'bg-[var(--pc-accent-soft)] text-[var(--pc-accent)]'
                  : 'text-[var(--pc-text-secondary)] hover:text-[var(--pc-text-primary)]'
              }`}
            >
              {t('tabCustom')}
            </button>
          </div>

          {addTab === 'catalog' ? (
            selectedTemplate ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <ActionButton variant="ghost" size="xs" onClick={() => setSelectedTemplate(null)}>
                    ← {t('backToCatalog')}
                  </ActionButton>
                  {selectedTemplate.homepage && (
                    <ActionButton
                      variant="ghost"
                      size="xs"
                      onClick={() => void shellOpenExternal(selectedTemplate.homepage)}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{selectedTemplate.name}</span>
                    </ActionButton>
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-[var(--pc-text-primary)]">{selectedTemplate.name}</h4>
                    <StatusBadge
                      tone={
                        selectedTemplate.risk === 'active'
                          ? 'danger'
                          : selectedTemplate.risk === 'sensitive'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {selectedTemplate.risk === 'active'
                        ? t('riskActive')
                        : selectedTemplate.risk === 'sensitive'
                          ? t('riskSensitive')
                          : t('riskStandard')}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--pc-text-secondary)]">{selectedTemplate.description}</p>
                </div>

                {(selectedTemplate.requirements?.length ?? 0) > 0 && (
                  <div className="rounded-[var(--pc-radius-control)] bg-[var(--pc-matte-code)] p-3 text-xs">
                    <div className="font-medium text-[var(--pc-text-primary)]">{t('requirements')}</div>
                    <ul className="mt-1 list-disc pl-4 text-[var(--pc-text-secondary)]">
                      {(selectedTemplate.requirements ?? []).map((req) => (
                        <li key={req}>{req}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {selectedTemplate.installable && (
                  <div className="space-y-3">
                    {selectedTemplate.fields.map((field) => (
                      <div key={field.key} className="space-y-1">
                        <label
                          htmlFor={`tpl-field-${field.key}`}
                          className="flex items-center gap-1.5 text-xs font-medium text-[var(--pc-text-primary)]"
                        >
                          {field.secret && <KeyRound className="h-3 w-3 text-[var(--pc-accent)]" />}
                          <span>
                            {field.label}
                            {field.required ? ' *' : ''}
                          </span>
                        </label>
                        <TextInput
                          id={`tpl-field-${field.key}`}
                          type={field.secret ? 'password' : 'text'}
                          autoComplete="off"
                          value={templateValues[field.key] ?? ''}
                          placeholder={field.secret ? '••••••••' : field.default || ''}
                          onChange={(val) =>
                            setTemplateValues((prev) => ({
                              ...prev,
                              [field.key]: val,
                            }))
                          }
                        />
                        {field.secret && (
                          <p className="text-[11px] text-[var(--pc-text-muted)]">{t('secretFieldHint')}</p>
                        )}
                      </div>
                    ))}

                    <div className="space-y-1">
                      <label htmlFor="tpl-scope" className="block text-xs font-medium text-[var(--pc-text-primary)]">
                        {t('scopeLabel')}
                      </label>
                      <SelectInput
                        id="tpl-scope"
                        value={templateScope}
                        options={scopeOptions}
                        onChange={(v) => setTemplateScope(v as McpScope)}
                      />
                    </div>

                    {templateError && (
                      <p role="alert" className="text-xs text-[var(--pc-danger)]">
                        {templateError}
                      </p>
                    )}

                    <div className="flex justify-end">
                      <ActionButton
                        variant="primary"
                        size="sm"
                        disabled={submitting}
                        onClick={() => void submitTemplateInstall()}
                      >
                        {submitting ? t('installing') : t('installBtn')}
                      </ActionButton>
                    </div>
                  </div>
                )}

                {selectedTemplate.guide && (
                  <div className="rounded-[var(--pc-radius-control)] border border-[var(--pc-matte-border)] bg-[var(--pc-matte-code)] p-4">
                    <div className="mb-2 text-xs font-semibold text-[var(--pc-text-primary)]">{t('setupGuide')}</div>
                    <MarkdownView text={selectedTemplate.guide} className="text-xs" />
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
                    <TextInput
                      type="search"
                      value={catalogQuery}
                      placeholder={t('searchCatalog')}
                      onChange={setCatalogQuery}
                      className="pl-8"
                    />
                  </div>
                  <div className="inline-flex rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] p-0.5">
                    {(['all', 'general', 'security'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={catalogCategory === cat}
                        onClick={() => setCatalogCategory(cat)}
                        className={`cursor-pointer rounded-[7px] px-2.5 py-1 text-xs ${
                          catalogCategory === cat
                            ? 'bg-[var(--pc-accent-soft)] text-[var(--pc-accent)] font-medium'
                            : 'text-[var(--pc-text-secondary)]'
                        }`}
                      >
                        {cat === 'all' ? t('catAll') : cat === 'general' ? t('catGeneral') : t('catSecurity')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {filteredCatalog.map((tpl) => (
                    <div
                      key={tpl.id}
                      data-testid={`mcp-catalog-${tpl.id}`}
                      className="flex flex-col justify-between rounded-[var(--pc-radius-control)] border border-[var(--pc-matte-border)] bg-[var(--pc-matte-card)] p-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--pc-text-primary)]">{tpl.name}</span>
                          <StatusBadge
                            tone={tpl.category === 'security' ? 'warning' : 'neutral'}
                          >
                            {tpl.category === 'security' ? t('catSecurity') : t('catGeneral')}
                          </StatusBadge>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[var(--pc-text-secondary)]">
                          {tpl.description}
                        </p>
                      </div>
                      <div className="mt-3 flex items-center justify-between">
                        <span className="text-[11px] text-[var(--pc-text-muted)]">
                          {tpl.installable ? tpl.transport || 'stdio' : t('notInstallable')}
                        </span>
                        <ActionButton
                          variant="secondary"
                          size="xs"
                          onClick={() => openTemplateConfig(tpl)}
                        >
                          {t('configureTemplate')}
                        </ActionButton>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : (
            /* Custom Server Form */
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="custom-mcp-name" className="block text-xs font-medium text-[var(--pc-text-primary)]">
                    {t('customName')}
                  </label>
                  <TextInput
                    id="custom-mcp-name"
                    value={customName}
                    placeholder={t('customNamePlaceholder')}
                    onChange={setCustomName}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="custom-mcp-transport" className="block text-xs font-medium text-[var(--pc-text-primary)]">
                    {t('customTransport')}
                  </label>
                  <SelectInput
                    id="custom-mcp-transport"
                    value={customTransport}
                    options={[
                      { value: 'stdio', label: 'stdio' },
                      { value: 'http', label: 'HTTP' },
                      { value: 'sse', label: 'SSE' },
                    ]}
                    onChange={(v) => setCustomTransport(v as McpTransportKind)}
                    className="w-full"
                  />
                </div>
              </div>

              {customTransport === 'stdio' ? (
                <>
                  <div className="space-y-1">
                    <label htmlFor="custom-mcp-cmd" className="block text-xs font-medium text-[var(--pc-text-primary)]">
                      {t('customCommand')}
                    </label>
                    <TextInput
                      id="custom-mcp-cmd"
                      value={customCommand}
                      placeholder={t('customCommandPlaceholder')}
                      onChange={setCustomCommand}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="custom-mcp-args" className="block text-xs font-medium text-[var(--pc-text-primary)]">
                      {t('customArgs')}
                    </label>
                    <TextInput
                      id="custom-mcp-args"
                      value={customArgs}
                      placeholder={t('customArgsPlaceholder')}
                      onChange={setCustomArgs}
                      className="font-mono"
                    />
                    <p className="flex items-start gap-1 text-[11px] text-[var(--pc-warning)]">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{t('customPlaintextArgsHint')}</span>
                    </p>
                  </div>

                  {/* Env key-value pairs */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--pc-text-primary)]">{t('customEnv')}</span>
                      <ActionButton
                        variant="ghost"
                        size="xs"
                        onClick={() => setCustomEnv((prev) => [...prev, { id: Date.now() + prev.length, key: '', value: '' }])}
                      >
                        <Plus className="h-3 w-3" />
                        <span>{t('addPair')}</span>
                      </ActionButton>
                    </div>
                    {customEnv.map((pair) => (
                      <div key={pair.id} className="flex items-center gap-2">
                        <TextInput
                          value={pair.key}
                          placeholder={t('keyPlaceholder')}
                          ariaLabel={t('keyPlaceholder')}
                          onChange={(k) =>
                            setCustomEnv((prev) => prev.map((p) => (p.id === pair.id ? { ...p, key: k } : p)))
                          }
                          className="w-40 font-mono"
                        />
                        <TextInput
                          type="password"
                          autoComplete="off"
                          value={pair.value}
                          placeholder={t('valuePlaceholder')}
                          ariaLabel={t('valuePlaceholder')}
                          onChange={(v) =>
                            setCustomEnv((prev) => prev.map((p) => (p.id === pair.id ? { ...p, value: v } : p)))
                          }
                        />
                        <ActionButton
                          variant="ghost"
                          size="xs"
                          ariaLabel={t('remove')}
                          onClick={() => setCustomEnv((prev) => prev.filter((p) => p.id !== pair.id))}
                        >
                          <X className="h-3.5 w-3.5" />
                        </ActionButton>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1">
                    <label htmlFor="custom-mcp-url" className="block text-xs font-medium text-[var(--pc-text-primary)]">
                      {t('customUrl')}
                    </label>
                    <TextInput
                      id="custom-mcp-url"
                      type="url"
                      value={customUrl}
                      placeholder={t('customUrlPlaceholder')}
                      onChange={setCustomUrl}
                      className="font-mono"
                    />
                    <p className="flex items-start gap-1 text-[11px] text-[var(--pc-warning)]">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{t('customPlaintextUrlHint')}</span>
                    </p>
                  </div>

                  {/* HTTP headers */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--pc-text-primary)]">{t('customHeaders')}</span>
                      <ActionButton
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          setCustomHeaders((prev) => [...prev, { id: Date.now() + prev.length, key: '', value: '' }])
                        }
                      >
                        <Plus className="h-3 w-3" />
                        <span>{t('addPair')}</span>
                      </ActionButton>
                    </div>
                    {customHeaders.map((pair) => (
                      <div key={pair.id} className="flex items-center gap-2">
                        <TextInput
                          value={pair.key}
                          placeholder={t('keyPlaceholder')}
                          ariaLabel={t('keyPlaceholder')}
                          onChange={(k) =>
                            setCustomHeaders((prev) => prev.map((p) => (p.id === pair.id ? { ...p, key: k } : p)))
                          }
                          className="w-40 font-mono"
                        />
                        <TextInput
                          type="password"
                          autoComplete="off"
                          value={pair.value}
                          placeholder={t('valuePlaceholder')}
                          ariaLabel={t('valuePlaceholder')}
                          onChange={(v) =>
                            setCustomHeaders((prev) => prev.map((p) => (p.id === pair.id ? { ...p, value: v } : p)))
                          }
                        />
                        <ActionButton
                          variant="ghost"
                          size="xs"
                          ariaLabel={t('remove')}
                          onClick={() => setCustomHeaders((prev) => prev.filter((p) => p.id !== pair.id))}
                        >
                          <X className="h-3.5 w-3.5" />
                        </ActionButton>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="space-y-1">
                <label htmlFor="custom-mcp-scope" className="block text-xs font-medium text-[var(--pc-text-primary)]">
                  {t('scopeLabel')}
                </label>
                <SelectInput
                  id="custom-mcp-scope"
                  value={customScope}
                  options={scopeOptions}
                  onChange={(v) => setCustomScope(v as McpScope)}
                />
              </div>

              {customError && (
                <p role="alert" className="text-xs text-[var(--pc-danger)]">
                  {customError}
                </p>
              )}

              <div className="flex justify-end">
                <ActionButton
                  variant="primary"
                  size="sm"
                  disabled={submitting}
                  onClick={() => void submitCustomServer()}
                >
                  {t('addCustomBtn')}
                </ActionButton>
              </div>
            </div>
          )}
        </div>
      </ModalDialog>

      {/* Remove server confirm */}
      <ConfirmDialog
        open={Boolean(removingServer)}
        title={t('removeTitle')}
        message={t('removeBody', {
          name: removingServer?.name || '',
          scope: removingServer?.scope || '',
        })}
        confirmLabel={t('remove')}
        cancelLabel={common.t('cancel')}
        danger
        onCancel={() => setRemovingServer(null)}
        onConfirm={() => removingServer && void handleRemove(removingServer)}
      />

      {/* Project stdio trust prompt */}
      <ModalDialog
        open={Boolean(pendingTrustAction)}
        title={t('trustPromptTitle')}
        maxWidth="max-w-md"
        onClose={() => setPendingTrustAction(null)}
        footer={
          <>
            <ActionButton
              variant="ghost"
              onClick={() => {
                const fn = pendingTrustAction;
                setPendingTrustAction(null);
                if (fn) void fn();
              }}
            >
              {t('installWithoutTrust')}
            </ActionButton>
            <ActionButton
              variant="primary"
              onClick={() => {
                const fn = pendingTrustAction;
                setPendingTrustAction(null);
                if (cwd) {
                  void rpc
                    .call('trust.set', { cwd, trusted: true })
                    .then(() => fn?.())
                    .catch(handleError);
                }
              }}
            >
              {t('trustAndInstall')}
            </ActionButton>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-[var(--pc-text-secondary)]">
          {t('trustPromptBody', { cwd: cwd || '' })}
        </p>
      </ModalDialog>
      <ModalDialog
        open={Boolean(activePrompt)}
        title={t('promptModalTitle', { name: activePrompt?.prompt.name || '' })}
        onClose={() => setActivePrompt(null)}
        footer={
          <>
            <ActionButton variant="ghost" onClick={() => setActivePrompt(null)}>
              {common.t('cancel')}
            </ActionButton>
            <ActionButton
              variant="primary"
              data-testid="mcp-prompt-submit"
              disabled={runningPrompt}
              onClick={() => void handleSubmitPromptModal()}
            >
              {runningPrompt ? t('promptRunning') : t('promptInsertBtn')}
            </ActionButton>
          </>
        }
      >
        {activePrompt && (
          <div className="space-y-3">
            {activePrompt.prompt.description && (
              <p className="text-xs leading-relaxed text-[var(--pc-text-secondary)]">
                {activePrompt.prompt.description}
              </p>
            )}
            {(activePrompt.prompt.arguments ?? []).length === 0 ? (
              <p className="text-xs text-[var(--pc-text-muted)]">{t('promptNoArgs')}</p>
            ) : (
              (activePrompt.prompt.arguments ?? []).map((arg) => (
                <div key={arg.name} className="space-y-1">
                  <label
                    htmlFor={`mcp-prompt-arg-${arg.name}`}
                    className="block text-xs font-medium text-[var(--pc-text-primary)]"
                  >
                    {arg.name}
                    {arg.required && <span className="ml-0.5 text-[var(--pc-danger)]">*</span>}
                  </label>
                  {arg.description && (
                    <p className="text-[11px] text-[var(--pc-text-muted)]">{arg.description}</p>
                  )}
                  <TextInput
                    id={`mcp-prompt-arg-${arg.name}`}
                    value={promptArgs[arg.name] ?? ''}
                    onChange={(v) => setPromptArgs((prev) => ({ ...prev, [arg.name]: v }))}
                  />
                </div>
              ))
            )}
            {promptError && (
              <p role="alert" className="text-xs text-[var(--pc-danger)]">
                {promptError}
              </p>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
