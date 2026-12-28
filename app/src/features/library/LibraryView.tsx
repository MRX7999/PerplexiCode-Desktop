import { useEffect, useMemo, useState } from 'react';
import type {
  LibraryItem,
  LibraryKind,
  LibraryScope,
  SkillScanReport,
  SkillSearchResult,
} from '@pcd/protocol';
import {
  Bot,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldBan,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { rpc, RpcCallError } from '../../lib/rpc';
import { common } from '../../i18n/common';
import { toast } from '../../stores';
import {
  ActionButton,
  ConfirmDialog,
  ModalDialog,
  SectionCard,
  SectionHeader,
  SelectInput,
  StatusBadge,
  TextInput,
} from '../settings/shared/ui';
import { shellOpenExternal } from '../settings/shared/shellBridge';
import { validateSlug } from '../settings/shared/validation';
import { libraryStrings } from './strings';

export interface LibraryViewProps {
  cwd?: string;
  section?: string;
}

interface PendingSkillScan {
  skill: SkillSearchResult;
  scope: 'user' | 'project';
  scan: SkillScanReport;
  hash: string;
}

function toInitialKind(section?: string): LibraryKind {
  if (section === 'agent' || section === 'agents') return 'agent';
  if (section === 'skill' || section === 'skills') return 'skill';
  if (section === 'preset' || section === 'presets') return 'preset';
  return 'agent';
}

export function LibraryView({ cwd, section }: LibraryViewProps) {
  const t = libraryStrings.useT();
  const [activeKind, setActiveKind] = useState<LibraryKind>(() => toInitialKind(section));
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | LibraryScope>('all');

  // View definition modal
  const [viewingItem, setViewingItem] = useState<LibraryItem | null>(null);
  const [viewingContent, setViewingContent] = useState('');
  const [loadingContent, setLoadingContent] = useState(false);

  // Remove confirm
  const [removingItem, setRemovingItem] = useState<LibraryItem | null>(null);

  // Create new modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createKind, setCreateKind] = useState<LibraryKind>('agent');
  const [createName, setCreateName] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createScope, setCreateScope] = useState<'user' | 'project'>('user');
  const [createBody, setCreateBody] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Skill registry search
  const [regQuery, setRegQuery] = useState('');
  const [regSearching, setRegSearching] = useState(false);
  const [regResults, setRegResults] = useState<SkillSearchResult[] | null>(null);
  const [regErrors, setRegErrors] = useState<Array<{ registry: string; message: string }>>([]);
  const [installingSkillId, setInstallingSkillId] = useState<string | null>(null);
  const [pendingScan, setPendingScan] = useState<PendingSkillScan | null>(null);

  useEffect(() => {
    if (section) setActiveKind(toInitialKind(section));
  }, [section]);

  const handleError = (err: unknown) => {
    if (err instanceof RpcCallError && err.code === 'unsupported') {
      toast.warning(err.message || t('unsupported'));
      return;
    }
    toast.error(err, common.t('error'));
  };

  const loadLibrary = async () => {
    setLoading(true);
    try {
      const res = await rpc.call('library.list', { cwd });
      setItems(res.items);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLibrary();
    const off = rpc.on('library.changed', (ev) => {
      if (!ev.cwd || !cwd || ev.cwd === cwd) {
        setItems(ev.items);
      }
    });
    return off;
  }, [cwd]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (item.kind !== activeKind) return false;
      if (scopeFilter !== 'all' && item.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.details.title || '').toLowerCase().includes(q)
      );
    });
  }, [items, activeKind, scopeFilter, query]);

  const handleViewDefinition = async (item: LibraryItem) => {
    setViewingItem(item);
    setViewingContent('');
    setLoadingContent(true);
    try {
      const res = await rpc.call('library.read', {
        kind: item.kind,
        name: item.name,
        scope: item.scope,
        cwd,
      });
      setViewingContent(res.content);
    } catch (err) {
      handleError(err);
      setViewingItem(null);
    } finally {
      setLoadingContent(false);
    }
  };

  const handleInstallBuiltin = async (item: LibraryItem, scope: 'user' | 'project') => {
    try {
      const res = await rpc.call('library.install', {
        kind: item.kind,
        name: item.name,
        scope,
        cwd,
      });
      setItems(res.items);
      toast.success(t('installedToast', { name: item.name }));
    } catch (err) {
      handleError(err);
    }
  };

  const handleRemove = async (item: LibraryItem) => {
    setRemovingItem(null);
    if (item.scope === 'builtin') return;
    try {
      const res = await rpc.call('library.remove', {
        kind: item.kind,
        name: item.name,
        scope: item.scope,
        cwd,
      });
      setItems(res.items);
      toast.success(t('removedToast', { name: item.name }));
    } catch (err) {
      handleError(err);
    }
  };

  const handleCreate = async () => {
    const nameCheck = validateSlug(createName);
    if (!nameCheck.valid) {
      setCreateError(t('validationName'));
      return;
    }
    if (!createDesc.trim()) {
      setCreateError(t('validationDesc'));
      return;
    }
    if (!createBody.trim()) {
      setCreateError(t('validationBody'));
      return;
    }
    setCreateError(null);
    setCreating(true);
    try {
      const created = await rpc.call('library.create', {
        kind: createKind,
        name: createName.trim(),
        description: createDesc.trim(),
        body: createBody,
        scope: createScope,
        cwd,
      });
      setItems((prev) => [...prev.filter((i) => !(i.kind === created.kind && i.name === created.name && i.scope === created.scope)), created]);
      toast.success(t('createdToast', { name: created.name }));
      setCreateOpen(false);
      setCreateName('');
      setCreateDesc('');
      setCreateBody('');
      setActiveKind(createKind);
    } catch (err) {
      handleError(err);
    } finally {
      setCreating(false);
    }
  };

  const handleSearchSkills = async () => {
    const q = regQuery.trim();
    if (!q) return;
    setRegSearching(true);
    setRegErrors([]);
    try {
      const res = await rpc.call('skills.search', { query: q });
      setRegResults(res.results);
      setRegErrors(res.errors);
    } catch (err) {
      handleError(err);
    } finally {
      setRegSearching(false);
    }
  };

  const handleInstallRegistrySkill = async (
    skill: SkillSearchResult,
    scope: 'user' | 'project',
    allowRisky?: boolean,
    hash?: string,
  ) => {
    setInstallingSkillId(skill.id);
    try {
      const res = await rpc.call('skills.install', {
        source: skill.source,
        as: skill.name,
        scope,
        cwd,
        allowRisky,
        hash,
      });

      if (res.scan.verdict === 'blocked') {
        setPendingScan({ skill, scope, scan: res.scan, hash: res.hash });
        return;
      }

      if (res.scan.verdict === 'review' && !res.item) {
        setPendingScan({ skill, scope, scan: res.scan, hash: res.hash });
        return;
      }

      // Clean or confirmed review install succeeded
      setPendingScan(null);
      if (res.item) {
        setItems((prev) => [
          ...prev.filter((i) => !(i.kind === res.item!.kind && i.name === res.item!.name && i.scope === res.item!.scope)),
          res.item!,
        ]);
      } else {
        await loadLibrary();
      }
      toast.success(
        res.scan.verdict === 'clean'
          ? t('scanCleanToast', { name: skill.name })
          : t('installedToast', { name: skill.name }),
      );
    } catch (err) {
      handleError(err);
    } finally {
      setInstallingSkillId(null);
    }
  };

  const tabs: Array<{ id: LibraryKind; label: string; icon: typeof Bot }> = [
    { id: 'agent', label: t('tabAgent'), icon: Bot },
    { id: 'skill', label: t('tabSkill'), icon: Sparkles },
    { id: 'preset', label: t('tabPreset'), icon: FileCode2 },
  ];

  return (
    <div data-testid="library-view" className="h-full overflow-y-auto px-6 py-5">
      <div className="mx-auto max-w-4xl">
        <SectionHeader
          title={t('title')}
          description={t('desc')}
          actions={
            <>
              <ActionButton variant="secondary" size="sm" disabled={loading} onClick={() => void loadLibrary()}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{t('refresh')}</span>
              </ActionButton>
              <ActionButton
                variant="primary"
                size="sm"
                onClick={() => {
                  setCreateKind(activeKind);
                  setCreateError(null);
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('createNew')}</span>
              </ActionButton>
            </>
          }
        />

        {/* Kind tabs + filter toolbar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] p-0.5">
            {tabs.map(({ id, label, icon: Icon }) => {
              const active = activeKind === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`library-tab-${id}`}
                  aria-pressed={active}
                  onClick={() => setActiveKind(id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[var(--pc-accent-soft)] text-[var(--pc-accent)]'
                      : 'text-[var(--pc-text-secondary)] hover:text-[var(--pc-text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <div className="relative min-w-[180px] max-w-xs flex-1">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
              <TextInput
                type="search"
                value={query}
                placeholder={t('searchPlaceholder')}
                onChange={setQuery}
                className="pl-8"
              />
            </div>
            <SelectInput
              ariaLabel={t('scopeAll')}
              value={scopeFilter}
              options={[
                { value: 'all', label: t('scopeAll') },
                { value: 'builtin', label: t('scopeBuiltin') },
                { value: 'user', label: t('scopeUser') },
                { value: 'project', label: t('scopeProject') },
              ]}
              onChange={(v) => setScopeFilter(v as 'all' | LibraryScope)}
            />
          </div>
        </div>

        {/* Installed & built-in items */}
        <SectionCard>
          {loading ? (
            <div className="py-8 text-center text-xs text-[var(--pc-text-muted)]">{common.t('loading')}</div>
          ) : filteredItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--pc-text-muted)]">{t('emptyItems')}</div>
          ) : (
            filteredItems.map((item) => (
              <div
                key={`${item.kind}:${item.scope}:${item.name}`}
                data-testid={`library-item-${item.name}`}
                className="flex flex-wrap items-start justify-between gap-3 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-[var(--pc-text-primary)]">
                      {item.details.title || item.name}
                    </span>
                    <code className="font-mono text-[11px] text-[var(--pc-text-muted)]">{item.name}</code>
                    <StatusBadge tone="neutral">
                      {item.scope === 'builtin'
                        ? t('scopeBuiltin')
                        : item.scope === 'user'
                          ? t('scopeUser')
                          : item.scope === 'project'
                            ? t('scopeProject')
                            : item.scope}
                    </StatusBadge>
                    {item.installed && <StatusBadge tone="success">{t('installedBadge')}</StatusBadge>}
                    {item.details.mode && (
                      <StatusBadge tone="accent">
                        {item.details.mode === 'code'
                          ? t('mode.code')
                          : item.details.mode === 'review'
                            ? t('mode.review')
                            : item.details.mode === 'debug'
                              ? t('mode.debug')
                              : item.details.mode === 'plan'
                                ? t('mode.plan')
                                : item.details.mode === 'ask'
                                  ? t('mode.ask')
                                  : item.details.mode === 'chat'
                                    ? t('mode.chat')
                                    : item.details.mode === 'cowork'
                                      ? t('mode.cowork')
                                      : item.details.mode}
                      </StatusBadge>
                    )}
                    {item.details.agent && <StatusBadge tone="info">@{item.details.agent}</StatusBadge>}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--pc-text-secondary)]">{item.description}</p>
                  {item.details.tools && item.details.tools.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {item.details.tools.map((tool) => (
                        <span
                          key={tool}
                          className="rounded bg-[var(--pc-matte-code)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--pc-text-secondary)]"
                        >
                          {tool}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <ActionButton variant="ghost" size="xs" onClick={() => void handleViewDefinition(item)}>
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t('viewDefinition')}</span>
                  </ActionButton>
                  {item.scope === 'builtin' && !item.installed && (
                    <>
                      <ActionButton
                        variant="secondary"
                        size="xs"
                        onClick={() => void handleInstallBuiltin(item, 'user')}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{t('installUser')}</span>
                      </ActionButton>
                      {cwd && (
                        <ActionButton
                          variant="secondary"
                          size="xs"
                          onClick={() => void handleInstallBuiltin(item, 'project')}
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{t('installProject')}</span>
                        </ActionButton>
                      )}
                    </>
                  )}
                  {item.scope !== 'builtin' && (
                    <ActionButton
                      variant="ghost"
                      size="xs"
                      ariaLabel={t('remove')}
                      onClick={() => setRemovingItem(item)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[var(--pc-danger)]" />
                    </ActionButton>
                  )}
                </div>
              </div>
            ))
          )}
        </SectionCard>

        {/* Skill Registry Search (shown in Skills tab) */}
        {activeKind === 'skill' && (
          <SectionCard title={t('registryTitle')} description={t('registryDesc')}>
            <div className="space-y-3 py-3.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
                  <TextInput
                    type="search"
                    value={regQuery}
                    placeholder={t('registryPlaceholder')}
                    ariaLabel={t('registryPlaceholder')}
                    onChange={setRegQuery}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSearchSkills();
                    }}
                    className="pl-8"
                  />
                </div>
                <ActionButton
                  variant="primary"
                  size="sm"
                  disabled={regSearching || !regQuery.trim()}
                  onClick={() => void handleSearchSkills()}
                >
                  {regSearching ? t('registrySearching') : t('registrySearchBtn')}
                </ActionButton>
              </div>

              {regErrors.length > 0 && (
                <div className="space-y-1">
                  {regErrors.map((e, i) => (
                    <div
                      key={`${e.registry}-${i}`}
                      className="rounded-[var(--pc-radius-control)] bg-[var(--pc-warning-soft)] px-3 py-1.5 text-xs text-[var(--pc-warning)]"
                    >
                      {e.registry}: {e.message}
                    </div>
                  ))}
                </div>
              )}

              {regResults !== null && (
                <div className="divide-y divide-[var(--pc-matte-border)]">
                  {regResults.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[var(--pc-text-muted)]">
                      {t('registryNoResults')}
                    </div>
                  ) : (
                    regResults.map((skill) => {
                      const busy = installingSkillId === skill.id;
                      return (
                        <div
                          key={skill.id}
                          data-testid={`skill-result-${skill.id}`}
                          className="flex flex-wrap items-start justify-between gap-3 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-[var(--pc-text-primary)]">{skill.name}</span>
                              <StatusBadge tone="accent">{skill.registry}</StatusBadge>
                              {skill.suspicious && (
                                <StatusBadge tone="danger">{t('registrySuspicious')}</StatusBadge>
                              )}
                              {typeof skill.installs === 'number' && (
                                <span className="text-[11px] text-[var(--pc-text-muted)]">
                                  {t('registryInstalls', { count: skill.installs })}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[var(--pc-text-secondary)]">{skill.description}</p>
                            <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--pc-text-muted)]">
                              {skill.owner && <span>@{skill.owner}</span>}
                              {skill.url && (
                                <button
                                  type="button"
                                  onClick={() => void shellOpenExternal(skill.url)}
                                  className="inline-flex cursor-pointer items-center gap-0.5 text-[var(--pc-link)] hover:underline"
                                >
                                  <span>{skill.source}</span>
                                  <ExternalLink className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <ActionButton
                              variant="secondary"
                              size="xs"
                              disabled={busy}
                              onClick={() => void handleInstallRegistrySkill(skill, 'user')}
                            >
                              <Download className="h-3 w-3" />
                              <span>{t('registryInstallUser')}</span>
                            </ActionButton>
                            {cwd && (
                              <ActionButton
                                variant="secondary"
                                size="xs"
                                disabled={busy}
                                onClick={() => void handleInstallRegistrySkill(skill, 'project')}
                              >
                                <Download className="h-3 w-3" />
                                <span>{t('registryInstallProject')}</span>
                              </ActionButton>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </SectionCard>
        )}
      </div>

      {/* View Definition Modal */}
      <ModalDialog
        open={Boolean(viewingItem)}
        title={t('definitionTitle', { name: viewingItem?.name || '' })}
        maxWidth="max-w-2xl"
        onClose={() => setViewingItem(null)}
      >
        {loadingContent ? (
          <div className="py-8 text-center text-xs text-[var(--pc-text-muted)]">{common.t('loading')}</div>
        ) : (
          <pre className="max-h-[60vh] overflow-auto rounded-[var(--pc-radius-control)] bg-[var(--pc-matte-code)] p-3.5 font-mono text-xs leading-relaxed text-[var(--pc-text-primary)] whitespace-pre-wrap">
            {viewingContent}
          </pre>
        )}
      </ModalDialog>

      {/* Create New Modal */}
      <ModalDialog
        open={createOpen}
        title={t('createTitle')}
        maxWidth="max-w-xl"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <ActionButton variant="ghost" onClick={() => setCreateOpen(false)}>
              {common.t('cancel')}
            </ActionButton>
            <ActionButton variant="primary" disabled={creating} onClick={() => void handleCreate()}>
              {t('createSubmit')}
            </ActionButton>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="lib-create-kind" className="block text-xs font-medium text-[var(--pc-text-primary)]">
                {t('kindLabel')}
              </label>
              <SelectInput
                id="lib-create-kind"
                value={createKind}
                options={[
                  { value: 'agent', label: t('tabAgent') },
                  { value: 'skill', label: t('tabSkill') },
                  { value: 'preset', label: t('tabPreset') },
                ]}
                onChange={(v) => setCreateKind(v as LibraryKind)}
                className="w-full"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="lib-create-scope" className="block text-xs font-medium text-[var(--pc-text-primary)]">
                {t('scopeLabel')}
              </label>
              <SelectInput
                id="lib-create-scope"
                value={createScope}
                options={[
                  { value: 'user', label: t('scopeUser') },
                  { value: 'project', label: t('scopeProject'), disabled: !cwd },
                ]}
                onChange={(v) => setCreateScope(v as 'user' | 'project')}
                className="w-full"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="lib-create-name" className="block text-xs font-medium text-[var(--pc-text-primary)]">
              {t('nameLabel')}
            </label>
            <TextInput
              id="lib-create-name"
              value={createName}
              placeholder={t('namePlaceholder')}
              onChange={setCreateName}
              className="font-mono"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="lib-create-desc" className="block text-xs font-medium text-[var(--pc-text-primary)]">
              {t('descLabel')}
            </label>
            <TextInput
              id="lib-create-desc"
              value={createDesc}
              placeholder={t('descPlaceholder')}
              onChange={setCreateDesc}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="lib-create-body" className="block text-xs font-medium text-[var(--pc-text-primary)]">
              {t('bodyLabel')}
            </label>
            <textarea
              id="lib-create-body"
              rows={7}
              value={createBody}
              placeholder={t('bodyPlaceholder')}
              onChange={(e) => setCreateBody(e.target.value)}
              className="w-full rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] p-3 font-mono text-xs text-[var(--pc-text-primary)] placeholder:text-[var(--pc-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--pc-focus)]"
            />
          </div>

          {createError && (
            <p role="alert" className="text-xs text-[var(--pc-danger)]">
              {createError}
            </p>
          )}
        </div>
      </ModalDialog>

      {/* Remove Confirm */}
      <ConfirmDialog
        open={Boolean(removingItem)}
        title={t('removeTitle')}
        message={t('removeBody', {
          name: removingItem?.name || '',
          scope: removingItem?.scope || '',
        })}
        confirmLabel={t('remove')}
        cancelLabel={common.t('cancel')}
        danger
        onCancel={() => setRemovingItem(null)}
        onConfirm={() => removingItem && void handleRemove(removingItem)}
      />

      {/* Safety Scan Verdict Modal (review vs blocked) */}
      <ModalDialog
        open={Boolean(pendingScan)}
        title={
          pendingScan?.scan.verdict === 'blocked' ? t('scanBlockedTitle') : t('scanReviewTitle')
        }
        maxWidth="max-w-xl"
        onClose={() => setPendingScan(null)}
        footer={
          pendingScan?.scan.verdict === 'blocked' ? (
            <ActionButton variant="secondary" onClick={() => setPendingScan(null)}>
              {common.t('close')}
            </ActionButton>
          ) : (
            <>
              <ActionButton variant="ghost" onClick={() => setPendingScan(null)}>
                {common.t('cancel')}
              </ActionButton>
              <ActionButton
                variant="danger"
                data-testid="skill-scan-confirm-risky"
                disabled={installingSkillId === pendingScan?.skill.id}
                onClick={() =>
                  pendingScan &&
                  void handleInstallRegistrySkill(
                    pendingScan.skill,
                    pendingScan.scope,
                    true,
                    pendingScan.hash,
                  )
                }
              >
                {t('scanReviewConfirm')}
              </ActionButton>
            </>
          )
        }
      >
        {pendingScan && (
          <div className="space-y-3">
            <div
              className={`flex items-start gap-2.5 rounded-[var(--pc-radius-control)] p-3 text-xs ${
                pendingScan.scan.verdict === 'blocked'
                  ? 'border border-[var(--pc-danger)]/30 bg-[var(--pc-danger-soft)] text-[var(--pc-text-primary)]'
                  : 'border border-[var(--pc-warning)]/30 bg-[var(--pc-warning-soft)] text-[var(--pc-text-primary)]'
              }`}
            >
              {pendingScan.scan.verdict === 'blocked' ? (
                <ShieldBan className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pc-danger)]" />
              ) : (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pc-warning)]" />
              )}
              <div>
                <div className="font-semibold">{pendingScan.skill.name}</div>
                <p className="mt-0.5 text-[var(--pc-text-secondary)]">
                  {pendingScan.scan.verdict === 'blocked' ? t('scanBlockedBody') : t('scanReviewBody')}
                </p>
              </div>
            </div>

            {pendingScan.scan.findings.length > 0 && (
              <div className="overflow-x-auto rounded-[var(--pc-radius-control)] border border-[var(--pc-matte-border)] bg-[var(--pc-matte-code)]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--pc-matte-border)] text-[11px] text-[var(--pc-text-muted)]">
                      <th className="px-3 py-2 font-medium">{t('scanFindingSeverity')}</th>
                      <th className="px-3 py-2 font-medium">{t('scanFindingRule')}</th>
                      <th className="px-3 py-2 font-medium">{t('scanFindingFile')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pc-matte-border)]">
                    {pendingScan.scan.findings.map((f, idx) => (
                      <tr key={`${f.rule}-${idx}`}>
                        <td className="px-3 py-2">
                          <StatusBadge
                            tone={
                              f.severity === 'high'
                                ? 'danger'
                                : f.severity === 'medium'
                                  ? 'warning'
                                  : 'info'
                            }
                          >
                            {f.severity === 'high'
                              ? t('severity.high')
                              : f.severity === 'medium'
                                ? t('severity.medium')
                                : f.severity === 'info'
                                  ? t('severity.info')
                                  : t('severity.low')}
                          </StatusBadge>
                        </td>
                        <td className="px-3 py-2 font-mono text-[var(--pc-text-primary)]">{f.rule}</td>
                        <td className="px-3 py-2 font-mono text-[var(--pc-text-secondary)]">
                          {f.file}
                          {f.line ? `:${f.line}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
