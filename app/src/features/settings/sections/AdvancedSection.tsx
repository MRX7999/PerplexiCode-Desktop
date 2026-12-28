import { useRef, useState } from 'react';
import type { AppInfo, DeepPartial, DesktopSettings } from '@pcd/protocol';
import {
  CheckCircle2,
  Copy,
  Download,
  FolderOpen,
  Stethoscope,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { rpc, RpcCallError } from '../../../lib/rpc';
import type { LogEntry } from '../types';
import type { TranslateFn } from '../shared/i18n';
import {
  ActionButton,
  ConfirmDialog,
  SectionCard,
  SectionHeader,
  SelectInput,
  SettingRow,
  StatusBadge,
} from '../shared/ui';
import { shellRevealInFolder, shellSaveFile } from '../shared/shellBridge';

export interface AdvancedSectionProps {
  settings: DesktopSettings;
  info?: AppInfo;
  logs: LogEntry[];
  onClearLogs: () => void;
  t: TranslateFn;
  onPatch: (patch: DeepPartial<DesktopSettings>) => Promise<void>;
  onNotify: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

interface DoctorCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export function AdvancedSection({
  settings,
  info,
  logs,
  onClearLogs,
  t,
  onPatch,
  onNotify,
}: AdvancedSectionProps) {
  const [checks, setChecks] = useState<DoctorCheck[] | null>(null);
  const [runningDoctor, setRunningDoctor] = useState(false);
  const [logLevel, setLogLevel] = useState<'all' | LogEntry['level']>('all');
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleError = (err: unknown) => {
    if (err instanceof RpcCallError && err.code === 'unsupported') {
      onNotify('warning', err.message || t('settings.unsupported'));
      return;
    }
    onNotify('error', err instanceof Error ? err.message : String(err));
  };

  const handleReveal = async () => {
    if (!info?.dataDir) return;
    const res = await shellRevealInFolder(info.dataDir);
    if (res.unsupported) {
      onNotify('warning', t('settings.unsupported'));
    }
  };

  const handleRunDoctor = async () => {
    setRunningDoctor(true);
    try {
      const res = await rpc.call('app.doctor', {});
      setChecks(res.checks);
    } catch (err) {
      handleError(err);
    } finally {
      setRunningDoctor(false);
    }
  };

  const visibleLogs = logLevel === 'all' ? logs : logs.filter((l) => l.level === logLevel);

  const handleCopyLogs = async () => {
    const text = visibleLogs
      .map((l) => `[${new Date(l.ts).toISOString()}] [${l.level.toUpperCase()}] ${l.line}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onNotify('success', t('advanced.copiedLogs'));
    } catch {
      onNotify('error', t('settings.unsupported'));
    }
  };

  const handleExportSettings = async () => {
    // Strip write-only / secret-indicator fields if desired; DesktopSettings never contains secrets.
    const json = JSON.stringify(settings, null, 2);
    const saved = await shellSaveFile('perplexicode-settings.json', json);
    if (saved) onNotify('success', t('advanced.exportedToast'));
  };

  const handleImportFile = async (file: File) => {
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        onNotify('error', t('advanced.importInvalid'));
        return;
      }
      const patch: DeepPartial<DesktopSettings> = {};
      const rec = parsed as Record<string, unknown>;
      if (rec.ui && typeof rec.ui === 'object') patch.ui = rec.ui as DeepPartial<DesktopSettings['ui']>;
      if (rec.agent && typeof rec.agent === 'object') patch.agent = rec.agent as DeepPartial<DesktopSettings['agent']>;
      if (rec.defaults && typeof rec.defaults === 'object') patch.defaults = rec.defaults as DeepPartial<DesktopSettings['defaults']>;
      if (rec.provider === 'perplexity' || rec.provider === 'openai') patch.provider = rec.provider;
      if (rec.rotation && typeof rec.rotation === 'object') patch.rotation = rec.rotation as DeepPartial<DesktopSettings['rotation']>;
      await onPatch(patch);
      onNotify('success', t('advanced.importedToast'));
    } catch {
      onNotify('error', t('advanced.importInvalid'));
    }
  };

  const handleClearHistory = async () => {
    setClearHistoryOpen(false);
    try {
      const res = await rpc.call('sessions.clearAll', {});
      onNotify('success', t('advanced.historyCleared', { count: res.deleted }));
    } catch (err) {
      handleError(err);
    }
  };

  return (
    <div>
      <SectionHeader title={t('advanced.title')} description={t('advanced.desc')} />

      {/* Data Directory */}
      <SectionCard title={t('advanced.dataCard')}>
        <SettingRow
          label={t('advanced.dataDir')}
          description={t('advanced.dataDirDesc')}
          control={
            <div className="flex items-center gap-2">
              <code className="max-w-xs truncate rounded-[var(--pc-radius-chip)] bg-[var(--pc-matte-code)] px-2.5 py-1 font-mono text-xs text-[var(--pc-text-primary)]">
                {info?.dataDir || '~/.perplexicode'}
              </code>
              <ActionButton variant="secondary" size="xs" onClick={() => void handleReveal()}>
                <FolderOpen className="h-3.5 w-3.5" />
                <span>{t('advanced.reveal')}</span>
              </ActionButton>
            </div>
          }
        />
      </SectionCard>

      {/* Doctor Checks */}
      <SectionCard
        title={t('advanced.doctorCard')}
        description={t('advanced.doctorDesc')}
        actions={
          <ActionButton variant="secondary" size="xs" disabled={runningDoctor} onClick={() => void handleRunDoctor()}>
            <Stethoscope className="h-3.5 w-3.5" />
            <span>{t('advanced.runDoctor')}</span>
          </ActionButton>
        }
      >
        {checks === null ? (
          <div className="py-6 text-center text-xs text-[var(--pc-text-muted)]">{t('advanced.doctorEmpty')}</div>
        ) : (
          checks.map((c) => (
            <div key={c.id} className="flex items-start justify-between gap-3 py-3 text-xs">
              <div className="flex items-start gap-2">
                {c.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pc-success)]" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pc-danger)]" />
                )}
                <div>
                  <div className="font-medium text-[var(--pc-text-primary)]">{c.label}</div>
                  <div className="mt-0.5 text-[var(--pc-text-secondary)]">{c.detail}</div>
                </div>
              </div>
              <StatusBadge tone={c.ok ? 'success' : 'danger'}>
                {c.ok ? t('advanced.statusOk') : t('advanced.statusFail')}
              </StatusBadge>
            </div>
          ))
        )}
      </SectionCard>

      {/* Sidecar Log Viewer */}
      <SectionCard
        title={`${t('advanced.logsCard')} (${visibleLogs.length})`}
        description={t('advanced.logsDesc')}
        actions={
          <>
            <SelectInput
              ariaLabel={t('advanced.logLevel')}
              value={logLevel}
              options={[
                { value: 'all', label: t('advanced.logLevel.all') },
                { value: 'error', label: t('advanced.logLevel.error') },
                { value: 'warn', label: t('advanced.logLevel.warn') },
                { value: 'info', label: t('advanced.logLevel.info') },
                { value: 'debug', label: t('advanced.logLevel.debug') },
              ]}
              onChange={(v) => setLogLevel(v as 'all' | LogEntry['level'])}
            />
            <ActionButton variant="secondary" size="xs" disabled={visibleLogs.length === 0} onClick={() => void handleCopyLogs()}>
              <Copy className="h-3.5 w-3.5" />
              <span>{t('advanced.copyLogs')}</span>
            </ActionButton>
            <ActionButton variant="ghost" size="xs" disabled={logs.length === 0} onClick={onClearLogs}>
              {t('advanced.clearLogs')}
            </ActionButton>
          </>
        }
      >
        <div className="py-3">
          {visibleLogs.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--pc-text-muted)]">{t('advanced.noLogs')}</div>
          ) : (
            <div className="max-h-60 overflow-y-auto rounded-[var(--pc-radius-control)] bg-[var(--pc-matte-code)] p-3 font-mono text-[11px] leading-relaxed">
              {visibleLogs.map((entry) => (
                <div key={entry.id} className="flex gap-2">
                  <span className="shrink-0 text-[var(--pc-text-muted)]">
                    {new Date(entry.ts).toLocaleTimeString()}
                  </span>
                  <span
                    className={`w-11 shrink-0 uppercase ${
                      entry.level === 'error'
                        ? 'text-[var(--pc-danger)]'
                        : entry.level === 'warn'
                          ? 'text-[var(--pc-warning)]'
                          : entry.level === 'info'
                            ? 'text-[var(--pc-info)]'
                            : 'text-[var(--pc-text-muted)]'
                    }`}
                  >
                    {entry.level}
                  </span>
                  <span className="break-all text-[var(--pc-text-primary)]">{entry.line}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </SectionCard>

      {/* Export / Import */}
      <SectionCard title={t('advanced.backupCard')}>
        <div className="flex flex-wrap items-center gap-2 py-3.5">
          <ActionButton variant="secondary" size="sm" onClick={() => void handleExportSettings()}>
            <Download className="h-3.5 w-3.5" />
            <span>{t('advanced.exportJson')}</span>
          </ActionButton>
          <ActionButton variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" />
            <span>{t('advanced.importJson')}</span>
          </ActionButton>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
              e.target.value = '';
            }}
          />
        </div>
      </SectionCard>

      {/* Clear History */}
      <SectionCard title={t('advanced.dangerCard')}>
        <SettingRow
          label={t('advanced.clearHistory')}
          description={t('advanced.clearHistoryDesc')}
          control={
            <ActionButton variant="danger" size="sm" onClick={() => setClearHistoryOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('advanced.clearHistoryBtn')}</span>
            </ActionButton>
          }
        />
      </SectionCard>

      <ConfirmDialog
        open={clearHistoryOpen}
        title={t('advanced.clearHistoryTitle')}
        message={t('advanced.clearHistoryBody')}
        confirmLabel={t('advanced.clearHistoryBtn')}
        cancelLabel={t('settings.cancel')}
        danger
        onCancel={() => setClearHistoryOpen(false)}
        onConfirm={() => void handleClearHistory()}
      />
    </div>
  );
}
