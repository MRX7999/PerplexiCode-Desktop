# Руководство разработчика

## Требования к окружению

- **Node.js:** `^22.22.2 || ^24.15.0 || >=26.0.0` (в CI целевая версия и встроенный runtime — **Node 24.24.0**)
- **Rust:** стабильная ветка через `rustup` (`rustc` + `cargo`)
- **Системные зависимости:**
  - **macOS:** Xcode Command Line Tools (целевая версия macOS 13.5+)
  - **Windows:** Visual Studio Build Tools (C++) + WebView2 Runtime
  - **Linux (Debian/Ubuntu):** `build-essential`, `libwebkit2gtk-4.1-dev`, `libxdo-dev`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libdbus-1-dev`, `libsecret-1-dev`, а также `file`, `wget`, `pkg-config`, `patchelf`, `xdg-open` (проверяется `scripts/dev-setup.sh`)

Проверка окружения:

```bash
# macOS / Linux
bash scripts/dev-setup.sh

# Windows (PowerShell)
.\scripts\dev-setup.ps1
```

## Структура репозитория

```text
core/upstream/        Вендорное ядро PerplexiCode Kilo v4.6.0 (ТОЛЬКО ЧТЕНИЕ, core/UPSTREAM.json)
packages/protocol/    @pcd/protocol — общие JSON-типы и RPC-контракт
packages/sidecar/     @pcd/sidecar  — Node.js RPC-сервер поверх вендорного ядра
app/                  @pcd/app      — интерфейс React 19 + Vite + Tailwind 4
src-tauri/            Rust-оболочка Tauri 2 (окна, трей, горячие клавиши, Keychain, обновления)
docs/                 @pcd/docs     — сайт документации на VitePress (EN + RU)
scripts/              Установщики, синхронизация ядра, загрузка Node, dev-setup
tests/                Интеграционные тесты и локальный mock OpenAI
.github/              CI, релизы, деплой документации, CodeQL, еженедельная проверка ядра
```

## Установка зависимостей и запуск

```bash
bash scripts/npm-install-locked.sh
```

### Нативное приложение (Tauri)

```bash
npm run dev
```

### Интерфейс в браузере + dev-сайдкар

Используйте случайный локальный токен и изолированный `PERPLEXICODE_HOME` (при запуске вне Tauri по умолчанию используется локальный файловый backend секретов):

```bash
PCD_DEV_TOKEN="$(openssl rand -hex 24)"
PCD_DEV_HOME="$(mktemp -d)"
PERPLEXICODE_HOME="$PCD_DEV_HOME" PCD_DEV_TOKEN="$PCD_DEV_TOKEN" npm run dev:sidecar &
SIDECAR_PID=$!
trap 'kill "$SIDECAR_PID" 2>/dev/null || true' EXIT
VITE_PCD_WS_URL="ws://127.0.0.1:47821/?token=$PCD_DEV_TOKEN" npm run dev:app
```

Для работы над UI без сайдкара откройте dev-сервер с параметром `?mock=1`.

### Документация (VitePress)

```bash
npm run docs:dev
npm run docs:build
```

## Тесты и проверки

```bash
npm run core:verify
npm run typecheck
npm test
node --test "tests/integration/*.test.mjs"
npm run build:all
```

В тестах всегда задавайте `PERPLEXICODE_HOME=$(mktemp -d)`, чтобы не затрагивать `~/.perplexicode`, и не отправляйте реальные запросы к `perplexity.ai`.

## Правила проекта

- **Не редактируйте `core/upstream/`** — исправления вносятся в `MRX7999/PerplexiCode-Kilo` и переносятся через `scripts/sync-core.mjs`.
- **Сначала протокол** — добавляйте RPC-методы в `packages/protocol/src/` и обновляйте справку командой `node docs/scripts/gen-protocol.mjs`.
- **Токены дизайна** — используйте переменные `app/src/styles/tokens.css`, контраст WCAG AA в тёмной и светлой темах, локализацию EN + RU.
- **Матрица CI** — этот репозиторий публичный, поэтому каждый push запускает полную матрицу macOS + Windows + Linux (упрощённый прогон только Windows/Linux действует лишь для приватных форков).
