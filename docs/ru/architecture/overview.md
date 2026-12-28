# Процессная модель и жизненный цикл сессии

PerplexiCode Desktop построен как **три изолированных процесса**, общающихся через **один типизированный контракт JSON-RPC** (`packages/protocol`, `PROTOCOL_VERSION = 1`).

<div class="pc-diagram">
  <img src="/diagrams/architecture.svg" alt="Трёхпроцессная архитектура PerplexiCode Desktop" />
</div>

## Три процесса

### 1. Оболочка Tauri 2 (`src-tauri/`, Rust)

- Запускает и контролирует встроенный сайдкар Node.js 24.24.0 (`sidecar.cjs`) с автоматическим восстановлением после сбоев.
- Проксирует RPC-фреймы интерфейса (`invoke('rpc_call')` → `stdin` сайдкара; `stdout` сайдкара → Tauri-события `pcd://frame`).
- Обрабатывает `HostRequest` (`secrets.get`, `secrets.set`, `secrets.delete`, `notify`) напрямую через системный Keychain и центр уведомлений — эти фреймы никогда не доходят до WebView.
- Управляет нативными окнами (главное, Quick Entry, изолированное окно входа), треем, меню, глобальной клавишей (`Alt+Space`), deep links (`perplexicode://`), состоянием окна, автозапуском и автообновлением.

### 2. WebView интерфейса (`app/`, React 19 + Vite + Tailwind 4)

- Работает в системном WebView ОС (WKWebView на macOS, WebView2 на Windows, WebKitGTK на Linux) со строгим CSP и без Node.js.
- Импортирует **только** `@pcd/protocol` — никогда не импортирует `core/upstream/`.
- Общается с сайдкаром через `rpc` (`app/src/lib/rpc.ts`), поддерживающий транспорт Tauri IPC и локальный WebSocket с токеном (`ws://127.0.0.1:47821/?token=...`) для разработки в браузере.

### 3. Сайдкар (`packages/sidecar/`, Node.js)

- Собирает `packages/sidecar/src/**` и вендорное ядро PerplexiCode Kilo v4.6.0 (`core/upstream/`) в `dist/sidecar.cjs` с помощью esbuild.
- Реализует сервисы RPC (`sessions`, `accounts`, `models`, `projects`, `fs`, `git`, `mcp`, `library`, `skills`, `permissions`, `trust`, `hooks`, `context`, `remote`, `space`).
- Проверяет соответствие типов ядра и wire-типов `@pcd/protocol` на этапе компиляции.

## Жизненный цикл сессии

Переходы `TaskState` транслируются через события `session.status`:

<div class="pc-diagram">
  <img src="/diagrams/session-lifecycle.svg" alt="Диаграмма жизненного цикла сессии" />
</div>

- **`idle`** — сессия создана или открыта с диска (`sessions.create`, `sessions.open`).
- **`running`** — идёт стриминг ответа модели или выполнение инструмента; сообщения `UiMessage` обновляются по `message.id` с флагом `partial: true`.
- **`waiting`** — пауза в ожидании решения пользователя (`askKind`: `tool`, `command`, `followup`, `mode_switch` и т.д.). При неактивном окне оболочка показывает уведомление ОС.
- **`completed`** — задача завершена через `attempt_completion`. Для git worktree показывается `WorktreeResultCard` с кнопками **Применить** и **Отбросить**.
- **`aborted` / `error`** — прервано пользователем (`sessions.abort`) или завершилось ошибкой. Прерванные команды без кода возврата помечаются `outcome not confirmed`, чтобы исключить повторное выполнение при возобновлении.
