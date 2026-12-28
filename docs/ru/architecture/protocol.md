<!-- Сгенерировано docs/scripts/gen-protocol.mjs из packages/protocol/src/*.ts. Не редактируйте вручную. -->

# Справочник RPC-протокола

PerplexiCode Desktop использует единый типизированный JSON-RPC контракт, описанный в `packages/protocol` (`@pcd/protocol`).

- **Версия протокола:** `1` (`PROTOCOL_VERSION`)
- **Транспорт (собранное приложение):** NDJSON (JSON с разделителем новой строки) через `stdin` / `stdout` сайдкара, проксируемый оболочкой Tauri (`invoke('rpc_call')` для запросов, события `pcd://frame` для пушей).
- **Транспорт (разработка в браузере):** те же JSON-фреймы через защищённый токеном локальный WebSocket (`ws://127.0.0.1:47821/?token=...`).
- **Инвариант:** сохранённые секреты (cookies Perplexity, OAuth-токены, API-ключи) никогда не возвращаются в UI в ответах и событиях RPC. Введённые вручную cookie или API-ключ проходят через UI только в момент отправки write-only запроса на сохранение в системный Keychain через сайдкар и оболочку.

## Форматы фреймов

| Направление | Фрейм | Структура |
| --- | --- | --- |
| UI → Сайдкар | `RpcRequest` | `{ id: string, method: RpcMethod, params: RpcParams }` |
| Сайдкар → UI | `RpcResponse` | `{ id: string, result: unknown } \| { id: string, error: RpcError }` |
| Сайдкар → UI | `RpcEventFrame` | `{ event: RpcEventName, data: RpcEvents[E] }` |
| Сайдкар → Оболочка | `HostRequest` | `{ hostId: string, host: HostMethod, params }` (никогда не доходит до UI) |
| Оболочка → Сайдкар | `HostResponse` | `{ hostId: string, result } \| { hostId: string, error: RpcError }` |
| Оболочка → Сайдкар | `ShellNotificationFrame` | `{ shell: N, data: ShellNotifications[N] }` |

## Коды ошибок

`RpcErrorCode`: `bad_request`, `not_found`, `no_account`, `not_trusted`, `denied`, `busy`, `unsupported`, `keychain_unavailable`, `too_large`, `internal`.

## Базовые методы (`CoreMethods`)

Реализованы в `packages/sidecar/src/services/`, объявлены в `packages/protocol/src/rpc.ts`. Всего: **44** методов.

| Метод | Параметры | Результат | Описание |
| --- | --- | --- | --- |
| `app.hello` | `{ clientVersion: string; protocolVersion: number }` | `AppInfo` | — |
| `app.bootstrap` | `Record<string, never>` | `{ info: AppInfo; settings: DesktopSettings; accounts: AccountSummary[]; sessions: SessionSummary[]; projects: Project[]; models: ModelInfo[]; computeModes: ComputeModeOption[]; modes: ModeInfo[]; /** Problems the first paint must surface (e.g. keychain_unavailable: accounts could not be read). */ issues: RpcError[]; }` | One-shot bootstrap for the UI: everything the first paint needs. |
| `app.doctor` | `Record<string, never>` | `{ checks: Array<{ id: string; label: string; ok: boolean; detail: string }> }` | — |
| `settings.get` | `Record<string, never>` | `DesktopSettings` | — |
| `settings.update` | `{ patch: DeepPartial<DesktopSettings> }` | `DesktopSettings` | — |
| `settings.reset` | `{ section?: 'ui' \| 'agent' \| 'defaults' }` | `DesktopSettings` | — |
| `settings.setOpenAIKey` | `{ apiKey: string }` | `OpenAIProviderConfig` | Stores the OpenAI-compatible API key in the keychain; '' removes it. |
| `settings.testOpenAI` | `Record<string, never>` | `{ ok: boolean; detail: string; models: string[] }` | Probes the saved OpenAI-compatible endpoint (GET {baseUrl}/models with the stored key). |
| `accounts.list` | `Record<string, never>` | `AccountSummary[]` | — |
| `accounts.addCookie` | `{ cookie: string; alias?: string }` | `AccountSummary` | Adds an account from a pasted cookie string or session token. |
| `accounts.importCli` | `Record<string, never>` | `{ imported: number; accounts: AccountSummary[] }` | Imports the accounts of the pcode CLI / the extension ("Share Accounts with CLI"). |
| `accounts.remove` | `{ id: string }` | `AccountSummary[]` | — |
| `accounts.update` | `{ id: string; alias?: string; enabled?: boolean; color?: string }` | `AccountSummary` | — |
| `accounts.refresh` | `Record<string, never>` | `AccountSummary[]` | Re-reads plan, quotas and the model catalog for every account. |
| `models.list` | `{ refresh?: boolean }` | `{ models: ModelInfo[]; computeModes: ComputeModeOption[]; modes: ModeInfo[]; defaultModelId: string }` | — |
| `routing.get` | `Record<string, never>` | `{ config: ModelRoutingConfig; presets: RoutingPreset[]; roles: RoutingRoleInfo[] }` | — |
| `routing.set` | `{ config: ModelRoutingConfig }` | `ModelRoutingConfig` | — |
| `routing.applyPreset` | `{ presetId: string }` | `ModelRoutingConfig` | — |
| `routing.reset` | `Record<string, never>` | `ModelRoutingConfig` | — |
| `sessions.list` | `{ kind?: SessionKind; projectId?: string; query?: string; includeArchived?: boolean }` | `SessionSummary[]` | — |
| `sessions.create` | `CreateSessionParams` | `SessionSnapshot` | — |
| `sessions.open` | `{ sessionId: string }` | `SessionSnapshot` | Loads a session (from disk if needed) and returns everything to render it. |
| `sessions.send` | `SendParams` | `{ accepted: true; queued: boolean }` | Starts the task (first message) or continues it (follow-up / message while running is queued). |
| `sessions.respond` | `RespondParams` | `{ ok: true }` | — |
| `sessions.abort` | `{ sessionId: string }` | `{ ok: true }` | — |
| `sessions.configure` | `ConfigureSessionParams` | `SessionSummary` | — |
| `sessions.delete` | `{ sessionId: string }` | `{ ok: true }` | — |
| `sessions.clearAll` | `{ kind?: SessionKind }` | `{ deleted: number }` | — |
| `sessions.export` | `{ sessionId: string; format: 'markdown' \| 'json' }` | `{ filename: string; content: string }` | — |
| `sessions.rewind` | `{ sessionId: string; seq: number }` | `SessionSnapshot` | Restores files and conversation to the state before checkpoint `seq`. |
| `sessions.compact` | `{ sessionId: string }` | `{ before: number; after: number }` | — |
| `sessions.worktree` | `{ sessionId: string; action: 'apply' \| 'discard' }` | `TaskStatus` | — |
| `sessions.enhancePrompt` | `{ text: string; sessionId?: string }` | `{ text: string }` | Rewrites a draft prompt into a clearer one with the current model. |
| `sessions.autoTitle` | `{ sessionId: string }` | `{ title: string }` | Generates a short title from the first exchange. |
| `projects.list` | `Record<string, never>` | `Project[]` | — |
| `projects.create` | `{ name: string; path?: string; instructions?: string; icon?: string; color?: string }` | `Project` | — |
| `projects.update` | `{ id: string; patch: Partial<Pick<Project, 'name' \| 'path' \| 'instructions' \| 'icon' \| 'color' \| 'pinned'>> }` | `Project` | — |
| `projects.delete` | `{ id: string; deleteSessions?: boolean }` | `{ ok: true }` | — |
| `fs.list` | `{ root: string; path?: string; depth?: number }` | `{ entries: FsEntry[] }` | — |
| `fs.read` | `{ root: string; path: string; maxBytes?: number }` | `{ content: string; truncated: boolean; binary: boolean; size: number }` | — |
| `fs.write` | `{ root: string; path: string; content: string }` | `{ ok: true }` | — |
| `fs.search` | `{ root: string; query: string; limit?: number }` | `{ paths: string[] }` | Fuzzy file search for @mentions and the command palette. |
| `git.status` | `{ root: string }` | `GitStatus` | — |
| `git.diff` | `{ root: string; path?: string; staged?: boolean }` | `{ unifiedDiff: string }` | — |

## Сервисные методы (`ServiceMethods`)

Реализованы в `packages/sidecar/src/services/`, объявлены в `packages/protocol/src/services.ts`. Всего: **30** методов.

| Метод | Параметры | Результат | Описание |
| --- | --- | --- | --- |
| `mcp.list` | `{ cwd?: string }` | `{ servers: McpServerSummary[] }` | — |
| `mcp.catalog` | `Record<string, never>` | `{ templates: McpCatalogTemplate[] }` | — |
| `mcp.install` | `{ templateId: string; values: Record<string, string>; scope: McpScope; cwd?: string }` | `{ servers: McpServerSummary[] }` | — |
| `mcp.add` | `{ name: string; transport: McpTransportKind; command?: string; args?: string[]; url?: string; env?: Record<string, string>; headers?: Record<string, string>; scope: McpScope; cwd?: string; }` | `{ servers: McpServerSummary[] }` | — |
| `mcp.remove` | `{ name: string; scope: McpScope; cwd?: string }` | `{ servers: McpServerSummary[] }` | — |
| `mcp.setEnabled` | `{ name: string; enabled: boolean; cwd?: string }` | `{ servers: McpServerSummary[] }` | — |
| `mcp.connect` | `{ name: string; cwd?: string }` | `McpServerSummary` | Connects (or reconnects) and lists tools: the "Test" button. |
| `mcp.getPrompt` | `{ name: string; prompt: string; args: Record<string, string>; cwd?: string }` | `{ text: string }` | — |
| `mcp.oauthLogin` | `{ name: string; cwd?: string }` | `McpServerSummary` | — |
| `mcp.oauthLogout` | `{ name: string; cwd?: string }` | `McpServerSummary` | — |
| `library.list` | `{ cwd?: string }` | `{ items: LibraryItem[] }` | — |
| `library.install` | `{ kind: LibraryKind; name: string; scope: 'user' \| 'project'; cwd?: string }` | `{ items: LibraryItem[] }` | — |
| `library.create` | `{ kind: LibraryKind; name: string; description: string; body: string; scope: 'user' \| 'project'; cwd?: string; details?: LibraryItem['details'] }` | `LibraryItem` | — |
| `library.remove` | `{ kind: LibraryKind; name: string; scope: 'user' \| 'project'; cwd?: string }` | `{ items: LibraryItem[] }` | — |
| `library.read` | `{ kind: LibraryKind; name: string; scope: LibraryScope; cwd?: string }` | `{ content: string }` | — |
| `skills.search` | `{ query: string }` | `{ results: SkillSearchResult[]; errors: Array<{ registry: SkillSearchResult['registry']; message: string }> }` | — |
| `skills.install` | `{ source: string; as?: string; scope: 'user' \| 'project'; cwd?: string; allowRisky?: boolean; hash?: string }` | `{ item?: LibraryItem; scan: SkillScanReport; hash: string }` | No item when blocked or when review requires confirmation. Pass the returned hash on retry. |
| `permissions.get` | `{ cwd?: string }` | `{ layers: PermissionRuleLayer[] }` | — |
| `permissions.setRules` | `{ scope: 'user' \| 'project' \| 'local'; cwd?: string; allow: string[]; ask: string[]; deny: string[]; defaultMode?: PermissionMode }` | `{ layers: PermissionRuleLayer[] }` | — |
| `trust.get` | `{ cwd: string }` | `{ trusted: boolean; definesHooks: boolean; definesMcp: boolean }` | — |
| `trust.set` | `{ cwd: string; trusted: boolean }` | `{ trusted: boolean }` | — |
| `hooks.list` | `{ cwd?: string }` | `{ hooks: HookSummary[] }` | — |
| `context.inspect` | `{ sessionId: string }` | `ContextReport` | — |
| `context.setExcluded` | `{ sessionId: string; itemId: string; excluded: boolean }` | `ContextReport` | — |
| `remote.status` | `Record<string, never>` | `RemoteCoreStatus` | — |
| `remote.connect` | `{ endpoint: string }` | `RemoteCoreStatus` | The bearer token is read from the keychain entry the shell stored; it is never a parameter. |
| `remote.disconnect` | `Record<string, never>` | `RemoteCoreStatus` | — |
| `space.status` | `{ cwd: string }` | `ProjectSpaceStatus` | — |
| `space.sync` | `{ cwd: string }` | `ProjectSpaceStatus` | — |
| `space.reset` | `{ cwd: string }` | `ProjectSpaceStatus` | — |

## Базовые события (`CoreEvents`)

Push-события слоя сессий. Всего: **16** событий.

| Событие | Полезная нагрузка | Описание |
| --- | --- | --- |
| `app.ready` | `{ info: AppInfo }` | The sidecar is ready to accept requests. |
| `app.log` | `{ level: 'debug' \| 'info' \| 'warn' \| 'error'; line: string; ts: number }` | A log line for the diagnostics drawer (never contains secrets). |
| `settings.changed` | `{ settings: DesktopSettings }` | — |
| `accounts.changed` | `{ accounts: AccountSummary[] }` | — |
| `accounts.loginResult` | `{ ok: true; account: AccountSummary } \| { ok: false; code: RpcErrorCode; message: string }` | Outcome of a sign-in window capture (shell.loginCookies). Never carries the cookie. |
| `models.changed` | `{ models: ModelInfo[] }` | — |
| `session.updated` | `{ summary: SessionSummary }` | Created, renamed, state change, pin, archive... |
| `session.deleted` | `{ sessionId: string }` | — |
| `session.message` | `{ sessionId: string; taskId: string; root: boolean; message: UiMessage }` | Upsert by message.id. `taskId` differs from the root for subtask messages. |
| `session.messageRemoved` | `{ sessionId: string; taskId: string; messageId: string }` | — |
| `session.status` | `{ sessionId: string; status: TaskStatus; context?: { usedChars: number; maxChars: number } }` | — |
| `session.todos` | `{ sessionId: string; todos: TodoItem[] }` | — |
| `session.subtasks` | `{ sessionId: string; subtasks: SubtaskSummary[] }` | — |
| `session.checkpoints` | `{ sessionId: string; checkpoints: CheckpointSummary[] }` | The root task's checkpoints (for /rewind) whenever they change: after an edit and after a rewind. |
| `session.event` | `{ sessionId: string; event: TimedCoreEvent }` | Raw structured core event (journal entry) for the activity timeline and notifications. |
| `projects.changed` | `{ projects: Project[] }` | — |

## Сервисные события (`ServiceEvents`)

Push-события сервисного слоя. Всего: **5** событий.

| Событие | Полезная нагрузка | Описание |
| --- | --- | --- |
| `mcp.openAuthorization` | `{ url: string }` | — |
| `mcp.changed` | `{ cwd?: string; servers: McpServerSummary[] }` | — |
| `library.changed` | `{ cwd?: string; items: LibraryItem[] }` | — |
| `remote.changed` | `{ status: RemoteCoreStatus }` | — |
| `space.changed` | `{ cwd: string; status: ProjectSpaceStatus }` | — |

## Методы хоста (`HostMethods`, только Сайдкар → Оболочка)

Эти запросы обрабатывает исключительно Rust-оболочка Tauri; вебвью не имеет к ним доступа.

| Метод | Параметры | Результат | Описание |
| --- | --- | --- | --- |
| `secrets.get` | `{ key: string }` | `{ value: string \| null }` | OS keychain (macOS Keychain, Windows Credential Manager, Secret Service). |
| `secrets.set` | `{ key: string; value: string }` | `{ ok: true }` | — |
| `secrets.delete` | `{ key: string }` | `{ ok: true }` | — |
| `notify` | `{ title: string; body: string; sessionId?: string }` | `{ shown: boolean }` | Native notification, shown only when the window is not focused. |

## Уведомления оболочки (`ShellNotifications`, только Оболочка → Сайдкар)

Односторонние уведомления от Tauri-оболочки к сайдкару.

| Событие | Полезная нагрузка | Описание |
| --- | --- | --- |
| `shell.loginCookies` | `{ cookie: string; alias?: string }` | Cookies captured by the isolated login window; goes straight to accounts, never to the UI. |
| `shell.windowFocus` | `{ focused: boolean }` | — |
| `shell.shutdown` | `Record<string, never>` | — |
