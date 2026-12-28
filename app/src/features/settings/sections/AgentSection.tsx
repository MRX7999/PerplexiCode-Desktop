import { useState } from 'react';
import type { AppInfo, DeepPartial, DesktopSettings, ModeInfo } from '@pcd/protocol';
import type { TranslateFn } from '../shared/i18n';
import {
  ConfirmDialog,
  NumberInput,
  ResetSectionButton,
  SectionCard,
  SectionHeader,
  SelectInput,
  SettingRow,
  TextInput,
  ToggleSwitch,
} from '../shared/ui';

export interface AgentSectionProps {
  settings: DesktopSettings;
  info?: AppInfo;
  modes: ModeInfo[];
  t: TranslateFn;
  onPatch: (patch: DeepPartial<DesktopSettings>) => Promise<void>;
  onResetAgent: () => Promise<void>;
}

const REGISTRIES: Array<{ id: 'clawhub' | 'skills-sh'; label: string }> = [
  { id: 'clawhub', label: 'ClawHub (clawhub.ai)' },
  { id: 'skills-sh', label: 'skills.sh' },
];

export function AgentSection({ settings, info, modes, t, onPatch, onResetAgent }: AgentSectionProps) {
  const a = settings.agent;
  const [langDraft, setLangDraft] = useState(a.language);
  const [customInstrDraft, setCustomInstrDraft] = useState(a.customInstructions);
  const [modeDrafts, setModeDrafts] = useState<Record<string, string>>(a.modeInstructions || {});
  const [resetOpen, setResetOpen] = useState(false);

  const isWindows = info?.platform === 'win32';
  const activeRegistries = a.skillRegistries ?? ['clawhub', 'skills-sh'];

  const toggleRegistry = (reg: 'clawhub' | 'skills-sh') => {
    const next = activeRegistries.includes(reg)
      ? activeRegistries.filter((r) => r !== reg)
      : [...activeRegistries, reg];
    void onPatch({ agent: { skillRegistries: next } });
  };

  const modeList =
    modes.length > 0
      ? modes
      : [
          { slug: 'code', name: 'Code', icon: '', description: '', whenToUse: '', kinds: ['code' as const] },
          { slug: 'architect', name: 'Architect', icon: '', description: '', whenToUse: '', kinds: ['code' as const] },
          { slug: 'ask', name: 'Ask', icon: '', description: '', whenToUse: '', kinds: ['chat' as const] },
          { slug: 'debug', name: 'Debug', icon: '', description: '', whenToUse: '', kinds: ['code' as const] },
          { slug: 'orchestrator', name: 'Orchestrator', icon: '', description: '', whenToUse: '', kinds: ['cowork' as const] },
          { slug: 'review', name: 'Review', icon: '', description: '', whenToUse: '', kinds: ['code' as const] },
        ];

  return (
    <div>
      <SectionHeader
        title={t('agent.title')}
        description={t('agent.desc')}
        actions={<ResetSectionButton label={t('settings.resetSection')} onClick={() => setResetOpen(true)} />}
      />

      {/* Limits & Timeouts */}
      <SectionCard title={t('agent.limitsCard')}>
        <SettingRow
          label={t('agent.maxRequests')}
          description={t('agent.maxRequestsDesc')}
          htmlFor="agent-max-requests"
          control={
            <NumberInput
              id="agent-max-requests"
              ariaLabel={t('agent.maxRequests')}
              value={a.maxRequests}
              min={1}
              max={500}
              onCommit={(maxRequests) => void onPatch({ agent: { maxRequests } })}
            />
          }
        />
        <SettingRow
          label={t('agent.maxReadLines')}
          description={t('agent.maxReadLinesDesc')}
          htmlFor="agent-max-read-lines"
          control={
            <NumberInput
              id="agent-max-read-lines"
              ariaLabel={t('agent.maxReadLines')}
              value={a.maxReadLines}
              min={50}
              max={20000}
              onCommit={(maxReadLines) => void onPatch({ agent: { maxReadLines } })}
            />
          }
        />
        <SettingRow
          label={t('agent.commandTimeoutSec')}
          description={t('agent.commandTimeoutSecDesc')}
          htmlFor="agent-cmd-timeout"
          control={
            <NumberInput
              id="agent-cmd-timeout"
              ariaLabel={t('agent.commandTimeoutSec')}
              value={a.commandTimeoutSec}
              min={0}
              max={3600}
              onCommit={(commandTimeoutSec) => void onPatch({ agent: { commandTimeoutSec } })}
            />
          }
        />
        <SettingRow
          label={t('agent.terminalOutputLines')}
          description={t('agent.terminalOutputLinesDesc')}
          htmlFor="agent-term-lines"
          control={
            <NumberInput
              id="agent-term-lines"
              ariaLabel={t('agent.terminalOutputLines')}
              value={a.terminalOutputLines}
              min={20}
              max={5000}
              onCommit={(terminalOutputLines) => void onPatch({ agent: { terminalOutputLines } })}
            />
          }
        />
      </SectionCard>

      {/* Context & Thread Budgets */}
      <SectionCard title={t('agent.contextCard')}>
        <SettingRow
          label={t('agent.contextStrategy')}
          description={t('agent.contextStrategyDesc')}
          htmlFor="agent-context-strategy"
          control={
            <SelectInput
              id="agent-context-strategy"
              ariaLabel={t('agent.contextStrategy')}
              value={a.contextStrategy}
              options={[
                { value: 'auto', label: t('agent.contextStrategy.auto') },
                { value: 'full', label: t('agent.contextStrategy.full') },
                { value: 'thread', label: t('agent.contextStrategy.thread') },
              ]}
              onChange={(val) =>
                void onPatch({ agent: { contextStrategy: val as DesktopSettings['agent']['contextStrategy'] } })
              }
            />
          }
        />
        <SettingRow
          label={t('agent.contextLayers')}
          description={t('agent.contextLayersDesc')}
          htmlFor="agent-context-layers"
          control={
            <SelectInput
              id="agent-context-layers"
              ariaLabel={t('agent.contextLayers')}
              value={a.contextLayers ?? 'auto'}
              options={[
                { value: 'auto', label: t('agent.contextLayers.auto') },
                { value: 'always', label: t('agent.contextLayers.always') },
                { value: 'off', label: t('agent.contextLayers.off') },
              ]}
              onChange={(val) =>
                void onPatch({ agent: { contextLayers: val as DesktopSettings['agent']['contextLayers'] } })
              }
            />
          }
        />
        <SettingRow
          label={t('agent.maxPromptChars')}
          description={t('agent.maxPromptCharsDesc')}
          htmlFor="agent-max-prompt-chars"
          control={
            <NumberInput
              id="agent-max-prompt-chars"
              ariaLabel={t('agent.maxPromptChars')}
              value={a.maxPromptChars}
              min={8000}
              max={400000}
              step={500}
              onCommit={(maxPromptChars) => void onPatch({ agent: { maxPromptChars } })}
            />
          }
        />
        <SettingRow
          label={t('agent.messageCharLimit')}
          description={t('agent.messageCharLimitDesc')}
          htmlFor="agent-msg-char-limit"
          control={
            <NumberInput
              id="agent-msg-char-limit"
              ariaLabel={t('agent.messageCharLimit')}
              value={a.messageCharLimit ?? 40000}
              min={8000}
              max={400000}
              step={1000}
              onCommit={(messageCharLimit) => void onPatch({ agent: { messageCharLimit } })}
            />
          }
        />
        <SettingRow
          label={t('agent.toolResultMaxChars')}
          description={t('agent.toolResultMaxCharsDesc')}
          htmlFor="agent-tool-result-max"
          control={
            <NumberInput
              id="agent-tool-result-max"
              ariaLabel={t('agent.toolResultMaxChars')}
              value={a.toolResultMaxChars ?? 8000}
              min={2000}
              max={100000}
              step={500}
              onCommit={(toolResultMaxChars) => void onPatch({ agent: { toolResultMaxChars } })}
            />
          }
        />
        <SettingRow
          label={t('agent.threadToolResultMaxChars')}
          description={t('agent.threadToolResultMaxCharsDesc')}
          htmlFor="agent-thread-tool-result-max"
          control={
            <NumberInput
              id="agent-thread-tool-result-max"
              ariaLabel={t('agent.threadToolResultMaxChars')}
              value={a.threadToolResultMaxChars ?? 16000}
              min={2000}
              max={100000}
              step={500}
              onCommit={(threadToolResultMaxChars) => void onPatch({ agent: { threadToolResultMaxChars } })}
            />
          }
        />
        <SettingRow
          label={t('agent.rulesInlineMaxChars')}
          description={t('agent.rulesInlineMaxCharsDesc')}
          htmlFor="agent-rules-inline-max"
          control={
            <NumberInput
              id="agent-rules-inline-max"
              ariaLabel={t('agent.rulesInlineMaxChars')}
              value={a.rulesInlineMaxChars ?? 6000}
              min={1000}
              max={60000}
              step={500}
              onCommit={(rulesInlineMaxChars) => void onPatch({ agent: { rulesInlineMaxChars } })}
            />
          }
        />
        <SettingRow
          label={t('agent.threadContextChars')}
          description={t('agent.threadContextCharsDesc')}
          htmlFor="agent-thread-ctx-chars"
          control={
            <NumberInput
              id="agent-thread-ctx-chars"
              ariaLabel={t('agent.threadContextChars')}
              value={a.threadContextChars ?? 200000}
              min={40000}
              max={2000000}
              step={10000}
              onCommit={(threadContextChars) => void onPatch({ agent: { threadContextChars } })}
            />
          }
        />
        <SettingRow
          label={t('agent.threadMaxMessages')}
          description={t('agent.threadMaxMessagesDesc')}
          htmlFor="agent-thread-max-msgs"
          control={
            <NumberInput
              id="agent-thread-max-msgs"
              ariaLabel={t('agent.threadMaxMessages')}
              value={a.threadMaxMessages ?? 100}
              min={2}
              max={1000}
              onCommit={(threadMaxMessages) => void onPatch({ agent: { threadMaxMessages } })}
            />
          }
        />
      </SectionCard>

      {/* Compaction, Repo Map & Execution */}
      <SectionCard title={t('agent.compactionCard')}>
        <SettingRow
          label={t('agent.autoCompactThreshold')}
          description={t('agent.autoCompactThresholdDesc')}
          htmlFor="agent-compact-threshold"
          control={
            <NumberInput
              id="agent-compact-threshold"
              ariaLabel={t('agent.autoCompactThreshold')}
              value={a.autoCompactThreshold ?? 0.8}
              min={0}
              max={0.98}
              step={0.05}
              onCommit={(autoCompactThreshold) => void onPatch({ agent: { autoCompactThreshold } })}
            />
          }
        />
        <SettingRow
          label={t('agent.autoCompactKeepSteps')}
          description={t('agent.autoCompactKeepStepsDesc')}
          htmlFor="agent-compact-keep"
          control={
            <NumberInput
              id="agent-compact-keep"
              ariaLabel={t('agent.autoCompactKeepSteps')}
              value={a.autoCompactKeepSteps ?? 4}
              min={1}
              max={20}
              onCommit={(autoCompactKeepSteps) => void onPatch({ agent: { autoCompactKeepSteps } })}
            />
          }
        />
        <SettingRow
          label={t('agent.repoMapEnabled')}
          description={t('agent.repoMapEnabledDesc')}
          control={
            <ToggleSwitch
              checked={a.repoMapEnabled !== false}
              ariaLabel={t('agent.repoMapEnabled')}
              onChange={(repoMapEnabled) => void onPatch({ agent: { repoMapEnabled } })}
            />
          }
        />
        <SettingRow
          label={t('agent.repoMapMaxChars')}
          description={t('agent.repoMapMaxCharsDesc')}
          htmlFor="agent-repomap-chars"
          control={
            <NumberInput
              id="agent-repomap-chars"
              ariaLabel={t('agent.repoMapMaxChars')}
              value={a.repoMapMaxChars ?? 6000}
              min={500}
              max={60000}
              step={500}
              disabled={a.repoMapEnabled === false}
              onCommit={(repoMapMaxChars) => void onPatch({ agent: { repoMapMaxChars } })}
            />
          }
        />
        <SettingRow
          label={t('agent.diffEnabled')}
          description={t('agent.diffEnabledDesc')}
          control={
            <ToggleSwitch
              checked={a.diffEnabled}
              ariaLabel={t('agent.diffEnabled')}
              onChange={(diffEnabled) => void onPatch({ agent: { diffEnabled } })}
            />
          }
        />
        <SettingRow
          label={t('agent.includeFileListOnStart')}
          description={t('agent.includeFileListOnStartDesc')}
          control={
            <ToggleSwitch
              checked={a.includeFileListOnStart}
              ariaLabel={t('agent.includeFileListOnStart')}
              onChange={(includeFileListOnStart) => void onPatch({ agent: { includeFileListOnStart } })}
            />
          }
        />
        <SettingRow
          label={t('agent.worktreeEnabled')}
          description={t('agent.worktreeEnabledDesc')}
          control={
            <ToggleSwitch
              checked={Boolean(a.worktreeEnabled)}
              ariaLabel={t('agent.worktreeEnabled')}
              onChange={(worktreeEnabled) => void onPatch({ agent: { worktreeEnabled } })}
            />
          }
        />
        <SettingRow
          label={t('agent.maxParallelSubtasks')}
          description={t('agent.maxParallelSubtasksDesc')}
          htmlFor="agent-max-subtasks"
          control={
            <NumberInput
              id="agent-max-subtasks"
              ariaLabel={t('agent.maxParallelSubtasks')}
              value={a.maxParallelSubtasks ?? 3}
              min={1}
              max={16}
              onCommit={(maxParallelSubtasks) => void onPatch({ agent: { maxParallelSubtasks } })}
            />
          }
        />
        <SettingRow
          label={t('agent.webSearch')}
          description={t('agent.webSearchDesc')}
          htmlFor="agent-web-search"
          control={
            <SelectInput
              id="agent-web-search"
              ariaLabel={t('agent.webSearch')}
              value={a.webSearch}
              options={[
                { value: 'auto', label: t('agent.webSearch.auto') },
                { value: 'always', label: t('agent.webSearch.always') },
                { value: 'never', label: t('agent.webSearch.never') },
              ]}
              onChange={(val) => void onPatch({ agent: { webSearch: val as DesktopSettings['agent']['webSearch'] } })}
            />
          }
        />
        {isWindows && (
          <SettingRow
            label={t('agent.windowsCompat')}
            description={t('agent.windowsCompatDesc')}
            control={
              <ToggleSwitch
                checked={a.windowsCompat !== false}
                ariaLabel={t('agent.windowsCompat')}
                onChange={(windowsCompat) => void onPatch({ agent: { windowsCompat } })}
              />
            }
          />
        )}
      </SectionCard>

      {/* Auto Skill & Registries */}
      <SectionCard title={t('agent.skillsCard')}>
        <SettingRow
          label={t('agent.autoSkills')}
          description={t('agent.autoSkillsDesc')}
          control={
            <ToggleSwitch
              checked={a.autoSkills !== false}
              ariaLabel={t('agent.autoSkills')}
              onChange={(autoSkills) => void onPatch({ agent: { autoSkills } })}
            />
          }
        />
        <SettingRow
          label={t('agent.skillRegistries')}
          description={t('agent.skillRegistriesDesc')}
          control={
            <div className="flex flex-wrap gap-3">
              {REGISTRIES.map((reg) => (
                <label
                  key={reg.id}
                  className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--pc-text-primary)]"
                >
                  <input
                    type="checkbox"
                    checked={activeRegistries.includes(reg.id)}
                    onChange={() => toggleRegistry(reg.id)}
                    className="h-3.5 w-3.5 accent-[var(--pc-accent)]"
                  />
                  <span>{reg.label}</span>
                </label>
              ))}
            </div>
          }
        />
      </SectionCard>

      {/* Language & Custom Instructions */}
      <SectionCard title={t('agent.instructionsCard')}>
        <SettingRow
          label={t('agent.responseLanguage')}
          description={t('agent.responseLanguageDesc')}
          htmlFor="agent-response-lang"
          control={
            <TextInput
              id="agent-response-lang"
              value={langDraft}
              onChange={setLangDraft}
              onBlur={() => {
                if (langDraft.trim() !== a.language) {
                  void onPatch({ agent: { language: langDraft.trim() || 'auto' } });
                }
              }}
              className="w-36"
            />
          }
        />
        <SettingRow
          label={t('agent.customInstructions')}
          description={t('agent.customInstructionsDesc')}
          htmlFor="agent-custom-instructions"
          vertical
          control={
            <textarea
              id="agent-custom-instructions"
              rows={4}
              value={customInstrDraft}
              placeholder={t('agent.customInstructionsPlaceholder')}
              onChange={(e) => setCustomInstrDraft(e.target.value)}
              onBlur={() => {
                if (customInstrDraft !== a.customInstructions) {
                  void onPatch({ agent: { customInstructions: customInstrDraft } });
                }
              }}
              className="w-full rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] p-3 text-xs text-[var(--pc-text-primary)] placeholder:text-[var(--pc-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--pc-focus)]"
            />
          }
        />
        <div className="space-y-3 py-3.5">
          <div>
            <div className="text-sm font-medium text-[var(--pc-text-primary)]">{t('agent.modeInstructions')}</div>
            <p className="mt-0.5 text-xs text-[var(--pc-text-secondary)]">{t('agent.modeInstructionsDesc')}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {modeList.map((mode) => (
              <div key={mode.slug} className="space-y-1">
                <label
                  htmlFor={`mode-instr-${mode.slug}`}
                  className="block text-xs font-medium text-[var(--pc-text-secondary)]"
                >
                  {mode.name}
                </label>
                <textarea
                  id={`mode-instr-${mode.slug}`}
                  rows={2}
                  value={modeDrafts[mode.slug] ?? a.modeInstructions[mode.slug] ?? ''}
                  onChange={(e) => setModeDrafts((prev) => ({ ...prev, [mode.slug]: e.target.value }))}
                  onBlur={() => {
                    const val = modeDrafts[mode.slug] ?? '';
                    if (val !== (a.modeInstructions[mode.slug] ?? '')) {
                      void onPatch({
                        agent: {
                          modeInstructions: { ...a.modeInstructions, [mode.slug]: val },
                        },
                      });
                    }
                  }}
                  className="w-full rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] p-2 text-xs text-[var(--pc-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--pc-focus)]"
                />
              </div>
            ))}
          </div>
        </div>
      </SectionCard>

      <ConfirmDialog
        open={resetOpen}
        title={t('settings.resetConfirmTitle')}
        message={t('settings.resetConfirmBody')}
        confirmLabel={t('settings.confirm')}
        cancelLabel={t('settings.cancel')}
        danger={false}
        onCancel={() => setResetOpen(false)}
        onConfirm={() => {
          setResetOpen(false);
          void onResetAgent();
        }}
      />
    </div>
  );
}
