import type { AccountSummary, RpcEvents } from '@pcd/protocol';
import { ArrowLeft, Check, ClipboardPaste, Code2, Download, FolderPlus, KeyRound, LogIn, MessageSquare, Server, Users, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Badge, Button, Field, IconButton, Input, Notice, SegmentedControl, Select, Textarea } from '@/components/ui';
import { LANGUAGES, useLanguage, type Language } from '@/i18n';
import { rpc } from '@/lib/rpc';
import { isTauri, loginStart } from '@/lib/shell';
import { folderName, hasUsableProvider, toast, useCatalog, useProjects, useSettings, useUi } from '@/stores';
import { errorCode, errorMessage } from '@/stores/util';
import { rememberFolder, useChooseFolder } from '@/features/shell/FolderPicker';
import { onboardingStrings } from './strings';

const ONBOARDED_KEY = 'pcd.onboarded.v1';

export function wasOnboarded(): boolean {
  try {
    return localStorage.getItem(ONBOARDED_KEY) === '1';
  } catch {
    return false;
  }
}

function markOnboarded(): void {
  try {
    localStorage.setItem(ONBOARDED_KEY, '1');
  } catch {
    /* shown again next time */
  }
}

type Step = 'welcome' | 'connect' | 'model' | 'folder' | 'done';
type T = ReturnType<typeof onboardingStrings.useT>;

interface Failure {
  text: string;
  keychain: boolean;
}

function failure(error: unknown, t: T, fallback: string): Failure {
  const keychain = errorCode(error) === 'keychain_unavailable';
  return { keychain, text: keychain ? t('keychain') : `${fallback}: ${errorMessage(error)}` };
}

function OptionCard({
  icon,
  title,
  body,
  children,
  recommended,
  testId,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  children?: ReactNode;
  recommended?: boolean;
  testId: string;
}) {
  const recommendedLabel = onboardingStrings.useT()('recommended');
  return (
    <div className="pc-matte p-4" data-testid={testId}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-glass-border-subtle bg-pill text-secondary">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-[14px] font-medium text-primary">{title}</h3>
            {recommended && <Badge tone="accent">{recommendedLabel}</Badge>}
          </div>
          <p className="mt-0.5 text-[12.5px] text-secondary">{body}</p>
          {children && <div className="mt-3">{children}</div>}
        </div>
      </div>
    </div>
  );
}

function ConnectStep({ onConnected }: { onConnected(provider: 'perplexity' | 'openai'): void }) {
  const t = onboardingStrings.useT();
  const settings = useSettings((s) => s.settings);
  const accounts = useCatalog((s) => s.accounts);
  const [busy, setBusy] = useState<'login' | 'import' | 'cookie' | 'test' | 'save' | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [cookie, setCookie] = useState('');
  const [alias, setAlias] = useState('');
  const [baseUrl, setBaseUrl] = useState(settings?.openai.baseUrl || 'http://127.0.0.1:11434/v1');
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<string[] | null>(null);
  const [model, setModel] = useState<string | undefined>(settings?.openai.model || undefined);
  const [openSection, setOpenSection] = useState<'cookie' | 'openai' | null>(null);
  const unsub = useRef<(() => void) | null>(null);
  useEffect(() => () => unsub.current?.(), []);

  const connectedAccount = accounts.find((a) => a.enabled);
  const urlValid = /^https?:\/\/\S+$/.test(baseUrl.trim());

  const afterAccount = async (account?: AccountSummary) => {
    await Promise.all([useCatalog.getState().refreshAccounts(), useCatalog.getState().refreshModels(true)]).catch(() => undefined);
    if (useSettings.getState().settings?.provider !== 'perplexity')
      await useSettings
        .getState()
        .update({ provider: 'perplexity' })
        .catch(() => undefined);
    if (account) toast.success(t('connectedAs', { name: account.alias }));
    onConnected('perplexity');
  };

  const run = async (kind: NonNullable<typeof busy>, fn: () => Promise<void>, fallback: string) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(failure(e, t, fallback));
    } finally {
      setBusy(null);
    }
  };

  const signIn = () =>
    run(
      'login',
      async () => {
        // The shell resolves loginStart once the isolated window closes; the account arrives in accounts.loginResult.
        const result = new Promise<RpcEvents['accounts.loginResult']>((resolve) => {
          unsub.current?.();
          unsub.current = rpc.on('accounts.loginResult', (data) => resolve(data));
        });
        const { ok } = await loginStart();
        if (!ok) throw new Error(t('signInCancelled'));
        const data = await result;
        unsub.current?.();
        unsub.current = null;
        if (!data.ok) throw Object.assign(new Error(data.message), { code: data.code });
        await afterAccount(data.account);
      },
      t('signInFailed'),
    );

  const importCli = () =>
    run(
      'import',
      async () => {
        const { imported, accounts: list } = await rpc.call('accounts.importCli', {});
        useCatalog.getState().setAccounts(list);
        toast.info(t('imported', { n: imported }));
        if (imported > 0) await afterAccount();
      },
      t('importFailed'),
    );

  const addCookie = () =>
    run(
      'cookie',
      async () => {
        const account = await rpc.call('accounts.addCookie', { cookie: cookie.trim(), alias: alias.trim() || undefined });
        setCookie('');
        await afterAccount(account);
      },
      t('cookieFailed'),
    );

  const testEndpoint = () =>
    run(
      'test',
      async () => {
        await useSettings.getState().update({ openai: { baseUrl: baseUrl.trim() } });
        if (apiKey.trim()) await rpc.call('settings.setOpenAIKey', { apiKey: apiKey.trim() });
        const result = await rpc.call('settings.testOpenAI', {});
        if (!result.ok) throw new Error(result.detail);
        setModels(result.models);
        setModel((current) => (current && result.models.includes(current) ? current : result.models[0]));
      },
      t('testFailed'),
    );

  const applyEndpoint = () =>
    run(
      'save',
      async () => {
        if (!model) return;
        await useSettings.getState().update({ provider: 'openai', openai: { model } });
        toast.success(t('connected'));
        onConnected('openai');
      },
      t('testFailed'),
    );

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <Notice tone="danger" icon={error.keychain ? <KeyRound size={16} /> : undefined}>
          <span data-testid="onboarding-error" data-keychain={error.keychain}>
            {error.text}
          </span>
        </Notice>
      )}
      {connectedAccount && (
        <Notice tone="success" icon={<Check size={16} />}>
          {t('connectedAs', { name: connectedAccount.alias })}
        </Notice>
      )}
      <OptionCard
        testId="onboarding-signin"
        icon={<LogIn size={16} />}
        title={t('signInTitle')}
        body={isTauri() ? t('signInBody') : `${t('signInBody')} ${t('signInDesktopOnly')}`}
        recommended
      >
        <Button
          variant="primary"
          loading={busy === 'login'}
          disabled={!isTauri() || busy !== null}
          onClick={() => void signIn()}
          data-testid="onboarding-signin-button"
        >
          {busy === 'login' ? t('signInWaiting') : t('signInButton')}
        </Button>
      </OptionCard>
      <OptionCard testId="onboarding-import" icon={<Download size={16} />} title={t('importTitle')} body={t('importBody')}>
        <Button
          variant="secondary"
          loading={busy === 'import'}
          disabled={busy !== null}
          onClick={() => void importCli()}
          data-testid="onboarding-import-button"
        >
          {t('importButton')}
        </Button>
      </OptionCard>
      <OptionCard testId="onboarding-cookie" icon={<ClipboardPaste size={16} />} title={t('cookieTitle')} body={t('cookieBody')}>
        {openSection === 'cookie' ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (cookie.trim()) void addCookie();
            }}
          >
            <Field label={t('cookieLabel')}>
              <Textarea
                value={cookie}
                onChange={(e) => setCookie(e.target.value)}
                rows={3}
                mono
                placeholder={t('cookiePlaceholder')}
                autoComplete="off"
                spellCheck={false}
                data-testid="onboarding-cookie-input"
              />
            </Field>
            <Field label={t('aliasLabel')}>
              <Input value={alias} onChange={(e) => setAlias(e.target.value)} placeholder={t('aliasPlaceholder')} maxLength={60} />
            </Field>
            <div>
              <Button
                type="submit"
                variant="secondary"
                loading={busy === 'cookie'}
                disabled={!cookie.trim() || busy !== null}
                data-testid="onboarding-cookie-submit"
              >
                {t('cookieButton')}
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" onClick={() => setOpenSection('cookie')} data-testid="onboarding-cookie-open">
            {t('cookieButton')}
          </Button>
        )}
      </OptionCard>
      <OptionCard testId="onboarding-openai" icon={<Server size={16} />} title={t('openaiTitle')} body={t('openaiBody')}>
        {openSection === 'openai' ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (urlValid) void testEndpoint();
            }}
          >
            <Field label={t('baseUrlLabel')} hint={t('baseUrlHint')} error={baseUrl.trim() && !urlValid ? t('baseUrlInvalid') : undefined}>
              <Input
                value={baseUrl}
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setModels(null);
                }}
                autoComplete="off"
                spellCheck={false}
                inputMode="url"
                data-testid="onboarding-openai-url"
              />
            </Field>
            <Field label={t('apiKeyLabel')} hint={settings?.openai.hasApiKey ? t('apiKeyKept') : undefined}>
              <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" data-testid="onboarding-openai-key" />
            </Field>
            {models && models.length > 0 && (
              <Field label={t('modelLabel')}>
                <Select value={model} onValueChange={setModel} placeholder={t('modelPick')} options={models.map((m) => ({ value: m, label: m }))} />
              </Field>
            )}
            <div className="flex items-center gap-2">
              {models && models.length > 0 ? (
                <Button
                  variant="primary"
                  loading={busy === 'save'}
                  disabled={!model || busy !== null}
                  onClick={() => void applyEndpoint()}
                  data-testid="onboarding-openai-use"
                >
                  {t('useEndpoint')}
                </Button>
              ) : null}
              <Button
                type="submit"
                variant={models?.length ? 'ghost' : 'secondary'}
                loading={busy === 'test'}
                disabled={!urlValid || busy !== null}
                data-testid="onboarding-openai-submit"
              >
                {busy === 'test' ? t('testing') : t('testButton')}
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" onClick={() => setOpenSection('openai')} data-testid="onboarding-openai-open">
            {t('testButton')}
          </Button>
        )}
      </OptionCard>
    </div>
  );
}

function ModelStep() {
  const t = onboardingStrings.useT();
  const models = useCatalog((s) => s.models);
  const defaultModelId = useCatalog((s) => s.defaultModelId);
  const selected = useSettings((s) => s.settings?.defaults.selection.baseModelId) || defaultModelId;
  const choose = (id: string) =>
    void useSettings
      .getState()
      .update({ defaults: { selection: { baseModelId: id } } })
      .catch((e: unknown) => toast.error(e, t('modelTitle')));
  return (
    <div role="radiogroup" aria-label={t('modelTitle')} className="grid max-h-[46vh] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
      {models.map((model) => {
        const active = model.id === selected;
        return (
          <button
            key={model.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={!model.available}
            onClick={() => choose(model.id)}
            data-testid={`onboarding-model-${model.id}`}
            className={`pc-matte flex flex-col items-start gap-1 p-3 text-left transition-colors duration-[var(--pc-duration)] disabled:opacity-50 ${active ? 'border-[color-mix(in_srgb,var(--pc-accent)_60%,transparent)] bg-accent-soft' : 'hover:border-glass-border'}`}
          >
            <span className="flex w-full items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-primary">{model.label}</span>
              {active && <Check size={14} className="shrink-0 text-accent" />}
              {!model.available && <Badge>{t('modelUnavailable', { plan: model.requiredPlan })}</Badge>}
            </span>
            <span className="line-clamp-2 text-[12px] text-secondary">{model.description}</span>
          </button>
        );
      })}
    </div>
  );
}

function FolderStep() {
  const t = onboardingStrings.useT();
  const projects = useProjects((s) => s.projects);
  const { choose, dialog } = useChooseFolder();
  const [added, setAdded] = useState<string | null>(null);
  const add = async () => {
    const path = await choose();
    if (!path) return;
    try {
      const existing = projects.find((p) => p.path === path);
      const project = existing ?? (await useProjects.getState().create({ name: folderName(path), path }));
      rememberFolder(path);
      useUi.getState().setFolder('code', { cwd: path, projectId: project.id });
      useUi.getState().setFolder('cowork', { cwd: path, projectId: project.id });
      setAdded(project.name);
    } catch (e) {
      toast.error(e, t('folderFailed'));
    }
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <Button variant="secondary" icon={<FolderPlus size={15} />} onClick={() => void add()} data-testid="onboarding-folder">
        {t('chooseFolder')}
      </Button>
      {added && (
        <Notice tone="success" icon={<Check size={16} />}>
          {t('folderChosen', { name: added })}
        </Notice>
      )}
      {dialog}
    </div>
  );
}

export function Onboarding() {
  const t = onboardingStrings.useT();
  const language = useLanguage();
  const accounts = useCatalog((s) => s.accounts);
  const provider = useSettings((s) => s.settings?.provider);
  const openaiModel = useSettings((s) => s.settings?.openai.model);
  const closePage = useUi((s) => s.closePage);
  const [step, setStep] = useState<Step>('welcome');
  const usable = hasUsableProvider(accounts, provider, openaiModel);
  const steps: Step[] = provider === 'openai' ? ['welcome', 'connect', 'folder', 'done'] : ['welcome', 'connect', 'model', 'folder', 'done'];
  const index = Math.max(0, steps.indexOf(step));
  const next = () => setStep(steps[Math.min(index + 1, steps.length - 1)]!);
  const back = () => setStep(steps[Math.max(index - 1, 0)]!);
  const finish = () => {
    markOnboarded();
    closePage();
  };

  const heading: Record<Step, [string, string]> = {
    welcome: [t('welcomeTitle'), t('welcomeBody')],
    connect: [t('connectTitle'), t('connectBody')],
    model: [t('modelTitle'), t('modelBody')],
    folder: [t('folderTitle'), t('folderBody')],
    done: [t('doneTitle'), t('doneBody')],
  };

  return (
    <div className="flex min-h-0 flex-1 justify-center overflow-y-auto px-6 pb-10" data-testid="onboarding" data-step={step}>
      <div className="my-auto flex w-full max-w-[640px] flex-col pt-6">
        <div className="flex h-10 items-center justify-between">
          <span className="text-[12px] text-muted">{t('stepOf', { n: index + 1, total: steps.length })}</span>
          <IconButton label={t('close')} icon={<X size={16} />} onClick={finish} data-testid="onboarding-close" />
        </div>
        <div className="mb-6 mt-4">
          {step === 'welcome' && <div aria-hidden className="mb-5 h-12 w-12 rounded-full [background:var(--pc-opal-orb)] [box-shadow:var(--pc-opal-glow)]" />}
          <h1 className="text-[24px] font-semibold tracking-[-0.01em] text-primary">{heading[step][0]}</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-secondary">{heading[step][1]}</p>
        </div>

        {step === 'welcome' && (
          <div className="flex flex-col gap-5">
            <ul className="flex flex-col gap-2.5">
              {[
                [<MessageSquare key="c" size={15} />, t('featureChat')],
                [<Users key="w" size={15} />, t('featureCowork')],
                [<Code2 key="d" size={15} />, t('featureCode')],
              ].map(([icon, text]) => (
                <li key={String(text)} className="flex items-center gap-3 text-[13.5px] text-primary">
                  <span className="flex h-7 w-7 items-center justify-center rounded-chip border border-glass-border-subtle bg-pill text-secondary">{icon}</span>
                  {text}
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-3 text-[13px] text-secondary">
              {t('language')}
              <SegmentedControl<Language>
                size="sm"
                aria-label={t('language')}
                value={language}
                onValueChange={(lang) =>
                  void useSettings
                    .getState()
                    .update({ ui: { language: lang } })
                    .catch(() => undefined)
                }
                options={LANGUAGES.map((lang) => ({ value: lang, label: lang === 'en' ? 'English' : 'Русский', testId: `onboarding-lang-${lang}` }))}
              />
            </div>
          </div>
        )}
        {step === 'connect' && <ConnectStep onConnected={(via) => setStep(via === 'openai' ? 'folder' : 'model')} />}
        {step === 'model' && <ModelStep />}
        {step === 'folder' && <FolderStep />}

        <div className="mt-8 flex items-center gap-2">
          {index > 0 && step !== 'done' && (
            <Button variant="ghost" icon={<ArrowLeft size={15} />} onClick={back}>
              {t('back')}
            </Button>
          )}
          <div className="flex-1" />
          {step === 'welcome' && (
            <Button variant="primary" onClick={next} data-testid="onboarding-start">
              {t('getStarted')}
            </Button>
          )}
          {step === 'connect' && (
            <Button variant={usable ? 'secondary' : 'ghost'} onClick={next} data-testid="onboarding-next">
              {usable ? t('next') : t('skip')}
            </Button>
          )}
          {(step === 'model' || step === 'folder') && (
            <Button variant="secondary" onClick={next} data-testid="onboarding-next">
              {t('next')}
            </Button>
          )}
          {step === 'done' && (
            <Button variant="primary" onClick={finish} data-testid="onboarding-finish">
              {t('finish')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
