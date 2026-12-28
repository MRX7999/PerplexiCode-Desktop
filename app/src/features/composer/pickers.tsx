import type { AccountPlan, ComputeMode, ModelSelection, PermissionMode, SessionKind } from '@pcd/protocol';
import { clsx } from 'clsx';
import {
  AlertTriangle,
  Brain,
  ChevronDown,
  Cpu,
  Gauge,
  GitBranch,
  Globe,
  GlobeLock,
  Hand,
  Map as MapIcon,
  PencilLine,
  ShieldOff,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Badge, ConfirmDialog, Popover, PopoverContent, PopoverTrigger, Switch, Tooltip } from '@/components/ui';
import { modesForKind, useCatalog } from '@/stores/catalog';
import { OptionList, type Option } from './OptionList';
import { strings } from './strings';

export interface ComposerConfig {
  mode: string;
  selection: ModelSelection;
  permissionMode: PermissionMode;
  fullAuto: boolean;
  worktree: boolean;
}

export interface ConfigPatch {
  mode?: string;
  selection?: Partial<ModelSelection>;
  permissionMode?: PermissionMode;
  fullAuto?: boolean;
  worktree?: boolean;
}

const PLAN_TONE: Record<AccountPlan, 'neutral' | 'accent' | 'info' | 'warning'> = {
  free: 'neutral',
  pro: 'accent',
  max: 'warning',
  enterprise: 'info',
  unknown: 'neutral',
};

export function PlanBadge({ plan }: { plan: AccountPlan }) {
  const t = strings.useT();
  if (plan === 'free' || plan === 'unknown') return null;
  return <Badge tone={PLAN_TONE[plan]}>{t(`plan_${plan}`)}</Badge>;
}

/** Pill trigger used by every picker of the composer toolbar. */
export function PickerButton({
  icon,
  label,
  title,
  active,
  warning,
  className,
  ...rest
}: {
  icon: ReactNode;
  label?: string;
  title: string;
  active?: boolean;
  warning?: boolean;
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label ? `${title}: ${label}` : title}
      className={clsx(
        'pc-no-drag inline-flex h-7 max-w-[220px] shrink-0 items-center gap-1.5 rounded-pill px-2 text-[12.5px] transition-colors',
        warning
          ? 'bg-warning-soft text-warning hover:bg-[color-mix(in_srgb,var(--pc-warning)_22%,transparent)]'
          : active
            ? 'bg-accent-soft text-accent'
            : 'text-secondary hover:bg-pill hover:text-primary',
        className,
      )}
      {...rest}
    >
      {icon}
      {label && <span className="truncate">{label}</span>}
      {label && <ChevronDown size={12} className="shrink-0 opacity-70" />}
    </button>
  );
}

/** OpenAI-compatible provider: one configured model, no Perplexity web search / compute modes. */
export function useOpenAiProvider(): boolean {
  return useCatalog((s) => s.models.length > 0 && s.models.every((model) => model.provider === 'openai'));
}

export function ModelPicker({
  selection,
  onChange,
  openTick,
}: {
  selection: ModelSelection;
  onChange(patch: Partial<ModelSelection>): void;
  openTick?: number;
}) {
  const t = strings.useT();
  const models = useCatalog((s) => s.models);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (openTick) setOpen(true);
  }, [openTick]);
  const openAi = useOpenAiProvider();
  // With an OpenAI-compatible provider the sidecar always uses the configured model, whatever the session stored.
  const current = models.find((model) => model.id === selection.baseModelId) ?? (openAi ? models[0] : undefined);
  const options = useMemo<Option[]>(
    () =>
      [...models]
        .sort((a, b) => a.category.localeCompare(b.category))
        .map((model) => ({
          id: model.id,
          label: model.label,
          description: model.description,
          group: model.category,
          keywords: `${model.id} ${model.provider ?? ''}`,
          disabled: !model.available,
          disabledReason:
            model.requiredPlan === 'free' || model.requiredPlan === 'unknown'
              ? t('modelUnavailable')
              : t('modelNeedsPlan', { plan: t(`plan_${model.requiredPlan}`) }),
          trailing: (
            <>
              {model.isNew && <Badge tone="success">{t('new')}</Badge>}
              {model.supportsThinking && <Brain size={12} className="text-muted" aria-label={t('supportsThinking')} />}
              <PlanBadge plan={model.requiredPlan} />
            </>
          ),
        })),
    [models, t],
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <PickerButton
          data-testid="model-picker"
          icon={<Cpu size={13} />}
          title={t('model')}
          label={current?.label ?? (selection.baseModelId || t('modelDefault'))}
        />
      </PopoverTrigger>
      <PopoverContent side="top" className="w-[360px]">
        <OptionList
          searchable
          label={t('model')}
          searchPlaceholder={t('modelSearch')}
          emptyText={models.length ? t('noMatches') : t('noModels')}
          options={options}
          selected={current?.id ?? selection.baseModelId}
          onSelect={(id) => {
            const model = models.find((m) => m.id === id);
            onChange({ baseModelId: id, thinking: model?.supportsThinking ? selection.thinking : false });
            setOpen(false);
          }}
          footer={
            <label className={clsx('flex items-center justify-between gap-3 px-1.5 py-1 text-[12.5px]', !current?.supportsThinking && 'opacity-50')}>
              <span className="flex items-center gap-1.5 text-primary">
                <Brain size={13} />
                {t('thinking')}
                {!current?.supportsThinking && <span className="text-muted">· {t('thinkingUnsupported')}</span>}
              </span>
              <Switch
                size="sm"
                aria-label={t('thinking')}
                checked={Boolean(selection.thinking && current?.supportsThinking)}
                disabled={!current?.supportsThinking}
                onCheckedChange={(thinking) => onChange({ thinking })}
              />
            </label>
          }
        />
      </PopoverContent>
    </Popover>
  );
}

export function ComputePicker({ value, onChange }: { value: ComputeMode | undefined; onChange(mode: ComputeMode): void }) {
  const t = strings.useT();
  const modes = useCatalog((s) => s.computeModes);
  const [open, setOpen] = useState(false);
  if (modes.length === 0) return null;
  const current = modes.find((mode) => mode.id === value) ?? modes[0]!;
  const options: Option[] = modes.map((mode) => ({
    id: mode.id,
    label: mode.label,
    description: mode.description,
    disabled: !mode.available,
    disabledReason: t('modelNeedsPlan', { plan: t(`plan_${mode.requiredPlan}`) }),
    trailing: <PlanBadge plan={mode.requiredPlan} />,
  }));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <PickerButton data-testid="compute-picker" icon={<Gauge size={13} />} title={t('compute')} label={current.shortLabel || current.label} />
      </PopoverTrigger>
      <PopoverContent side="top" className="w-[340px]">
        <OptionList
          label={t('compute')}
          emptyText={t('noMatches')}
          options={options}
          selected={current.id}
          onSelect={(id) => {
            onChange(id as ComputeMode);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Web search: auto (mode default) → on → off. */
export function WebToggle({ value, onChange }: { value: boolean | undefined; onChange(value: boolean | undefined): void }) {
  const t = strings.useT();
  const openAi = useOpenAiProvider();
  if (openAi) return null;
  const next = value === undefined ? true : value ? false : undefined;
  const label = value === undefined ? t('webAuto') : value ? t('webOn') : t('webOff');
  return (
    <Tooltip content={`${label} · ${t('webCycle')}`}>
      <PickerButton
        data-testid="web-toggle"
        data-state={value === undefined ? 'auto' : value ? 'on' : 'off'}
        icon={value === false ? <GlobeLock size={13} /> : <Globe size={13} />}
        title={label}
        active={value === true}
        onClick={() => onChange(next)}
        className={value === undefined ? 'opacity-80' : undefined}
      />
    </Tooltip>
  );
}

export function ModePicker({ kind, value, onChange }: { kind: SessionKind; value: string; onChange(mode: string): void }) {
  const t = strings.useT();
  const all = useCatalog((s) => s.modes);
  const modes = useMemo(() => modesForKind(all, kind), [all, kind]);
  const [open, setOpen] = useState(false);
  if (modes.length <= 1) return null;
  const current = modes.find((mode) => mode.slug === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <PickerButton data-testid="mode-picker" icon={<Sparkles size={13} />} title={t('mode')} label={current?.name ?? value} />
      </PopoverTrigger>
      <PopoverContent side="top" className="w-[320px]">
        <OptionList
          label={t('mode')}
          emptyText={t('noMatches')}
          options={modes.map((mode) => ({ id: mode.slug, label: mode.name, description: mode.description || mode.whenToUse }))}
          selected={value}
          onSelect={(slug) => {
            onChange(slug);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

const PERMISSION_ICON: Record<PermissionMode, ReactNode> = {
  default: <Hand size={13} />,
  acceptEdits: <PencilLine size={13} />,
  plan: <MapIcon size={13} />,
  bypassPermissions: <ShieldOff size={13} />,
};

export function PermissionPicker({
  value,
  fullAuto,
  onChange,
}: {
  value: PermissionMode;
  fullAuto: boolean;
  onChange(patch: { permissionMode?: PermissionMode; fullAuto?: boolean }): void;
}) {
  const t = strings.useT();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<'bypass' | 'fullAuto' | null>(null);
  const modes: PermissionMode[] = ['default', 'acceptEdits', 'plan', 'bypassPermissions'];
  const dangerous = value === 'bypassPermissions' || fullAuto;
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <PickerButton
            data-testid="permission-picker"
            icon={fullAuto ? <Zap size={13} /> : PERMISSION_ICON[value]}
            title={t('permissions')}
            label={fullAuto ? t('fullAuto') : t(`perm_${value}`)}
            warning={dangerous}
          />
        </PopoverTrigger>
        <PopoverContent side="top" className="w-[340px]">
          <OptionList
            label={t('permissions')}
            emptyText={t('noMatches')}
            options={modes.map((mode) => ({ id: mode, label: t(`perm_${mode}`), description: t(`perm_${mode}_hint`), icon: PERMISSION_ICON[mode] }))}
            selected={value}
            onSelect={(id) => {
              setOpen(false);
              if (id === 'bypassPermissions' && value !== 'bypassPermissions') setConfirm('bypass');
              else onChange({ permissionMode: id as PermissionMode });
            }}
            footer={
              <label className="flex items-center justify-between gap-3 px-1.5 py-1 text-[12.5px]">
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-primary">
                    <Zap size={13} className="text-warning" />
                    {t('fullAuto')}
                  </span>
                  <span className="block text-[11.5px] text-secondary">{t('fullAutoHint')}</span>
                </span>
                <Switch
                  size="sm"
                  aria-label={t('fullAuto')}
                  checked={fullAuto}
                  onCheckedChange={(checked) => {
                    if (checked) {
                      setOpen(false);
                      setConfirm('fullAuto');
                    } else onChange({ fullAuto: false });
                  }}
                />
              </label>
            }
          />
        </PopoverContent>
      </Popover>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(next) => !next && setConfirm(null)}
        title={confirm === 'bypass' ? t('bypassTitle') : t('fullAutoTitle')}
        description={confirm === 'bypass' ? t('bypassDescription') : t('fullAutoDescription')}
        confirmLabel={confirm === 'bypass' ? t('bypassConfirm') : t('fullAutoConfirm')}
        destructive
        onConfirm={() => {
          if (confirm === 'bypass') onChange({ permissionMode: 'bypassPermissions' });
          else onChange({ fullAuto: true });
          setConfirm(null);
        }}
      >
        <div className="flex items-start gap-2 rounded-control bg-warning-soft px-3 py-2 text-[12.5px] text-primary">
          <AlertTriangle size={14} className="mt-[2px] shrink-0 text-warning" />
          <span>{t('dangerNote')}</span>
        </div>
      </ConfirmDialog>
    </>
  );
}

export function WorktreeToggle({ value, onChange, disabled, reason }: { value: boolean; onChange(value: boolean): void; disabled?: boolean; reason?: string }) {
  const t = strings.useT();
  return (
    <Tooltip content={reason ?? (value ? t('worktreeOnHint') : t('worktreeOffHint'))}>
      <span className="inline-flex">
        <PickerButton
          data-testid="worktree-toggle"
          aria-pressed={value}
          disabled={disabled}
          icon={<GitBranch size={13} />}
          title={t('worktree')}
          active={value}
          onClick={() => onChange(!value)}
          className="disabled:opacity-45"
        />
      </span>
    </Tooltip>
  );
}
