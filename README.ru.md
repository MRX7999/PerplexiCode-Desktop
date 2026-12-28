<div align="center">

<img src="docs/public/logo.svg" alt="Логотип PerplexiCode Desktop" width="96" height="96" />

# PerplexiCode Desktop

**Нативное настольное приложение-агент (Chat, Cowork, Code) для macOS, Windows и Linux — на базе вашей подписки Perplexity Pro / Max и вендорного ядра PerplexiCode Kilo.**

[![CI](https://img.shields.io/github/actions/workflow/status/MRX7999/PerplexiCode-Desktop/ci.yml?branch=main&label=CI)](https://github.com/MRX7999/PerplexiCode-Desktop/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4f46e5)](NOTICE.md)
[![Platforms](https://img.shields.io/badge/platforms-macOS%2013.5%2B%20%7C%20Windows%20%7C%20Linux-0d1017)](https://mrx7999.github.io/PerplexiCode-Desktop/ru/guide/install)
[![Core](https://img.shields.io/badge/core-PerplexiCode%20Kilo%20v4.6.0-9ca9ff)](core/UPSTREAM.json)

[Документация](https://mrx7999.github.io/PerplexiCode-Desktop/ru/) · [Установка](https://mrx7999.github.io/PerplexiCode-Desktop/ru/guide/install) · [Архитектура](https://mrx7999.github.io/PerplexiCode-Desktop/ru/architecture/overview) · [Безопасность](SECURITY.md) · [English (README.md)](README.md)

</div>

---

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/screenshots/code-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/public/screenshots/code-light.png" />
    <img src="docs/public/screenshots/code-dark.png" alt="Пространство Code в PerplexiCode Desktop с inline-diff и деревом файлов репозитория" width="100%" />
  </picture>
</p>

PerplexiCode Desktop объединяет три рабочих пространства — **Chat** (диалоги с веб-поиском и песочницей артефактов), **Cowork** (задачи в выбранной папке со списком дел и подзадачами) и **Code** (сессии в git-репозиториях с inline-diff, контрольными точками и изолированными worktrees) — поверх вашей подписки Perplexity или любой локальной OpenAI-совместимой модели (Ollama, LM Studio, vLLM). Построено на **Tauri 2** (Rust + системный WebView), **React 19** и встроенном сайдкаре **Node.js 24.24.0** с побайтовой копией ядра PerplexiCode Kilo v4.6.0.

## Основные возможности

- **Три пространства:** Chat, Cowork и Code в едином интерфейсе Obsidian & Opal Liquid Glass (тёмная и светлая темы, английский и русский языки).
- **Шесть режимов и контроль разрешений:** Code, Architect, Ask, Debug, Orchestrator и Review; режимы разрешений в стиле Claude Code (`default`, `acceptEdits`, `plan`, `bypassPermissions`), проверка правок по diff и опциональный **Full Auto** с жёсткими запретами.
- **Контрольные точки и Git Worktrees:** откат файлов и диалога к любой контрольной точке или работа в изолированном git worktree с явной карточкой **Применить / Отбросить**.
- **Мульти-аккаунт и локальные модели:** ротация нескольких аккаунтов Perplexity Pro / Max с учётом квот и отказоустойчивостью, либо подключение к Ollama / LM Studio / OpenAI.
- **Коннекторы MCP и библиотека:** встроенный каталог и свои stdio/HTTP/SSE MCP-серверы с OAuth 2.0 + PKCE, субагенты, пресеты задач и статическая проверка навыков.
- **Нативная интеграция с ОС:** окно быстрого ввода **Quick Entry** (`Alt+Space`), трей, нативные меню, уведомления при потере фокуса, deep links `perplexicode://`, защита от дубликатов и периодическое автообновление (только в подписанных релизных сборках).
- **Изоляция секретов через Keychain:** сохранённые cookies, OAuth-токены и API-ключи хранятся в системном Keychain за Rust-оболочкой (`keyring`), работают в режиме fail-closed (`keychain_unavailable`) и никогда не возвращаются в WebView (вручную вставленные cookie/ключ проходят через UI лишь в момент отправки на сохранение).

## Установка

Конечным пользователям **не нужно** устанавливать Node.js — среда Node.js 24.24.0 встроена в приложение. Установщики одной командой, релизы на GitHub Releases и [сайт документации](https://mrx7999.github.io/PerplexiCode-Desktop/ru/) доступны начиная с **v0.1.0**. Сборки v0.1.0 не подписаны, поэтому macOS Gatekeeper и Windows SmartScreen могут показать предупреждение при первом запуске (инструкции см. в [Руководстве по установке](https://mrx7999.github.io/PerplexiCode-Desktop/ru/guide/install#примечания-о-неподписанных-сборках)).

**macOS (13.5+, Apple Silicon и Intel) и Linux (x64):**

```bash
curl -fsSL https://raw.githubusercontent.com/MRX7999/PerplexiCode-Desktop/main/scripts/install.sh | bash
```

**Windows 10/11 (x64, PowerShell):**

```powershell
irm https://raw.githubusercontent.com/MRX7999/PerplexiCode-Desktop/main/scripts/install.ps1 | iex
```

Установщики сверяют контрольные суммы `SHA256SUMS.txt` и поддерживают `--version` / `-Version`, `--dry-run` / `-DryRun` и `--uninstall` / `-Uninstall`. Подробности, требования Secret Service для Linux и сборку из исходников см. в [Руководстве по установке](https://mrx7999.github.io/PerplexiCode-Desktop/ru/guide/install).

## Архитектура

<img src="docs/public/diagrams/architecture.svg" alt="Трёхпроцессная архитектура PerplexiCode Desktop" width="100%" />

### Повторное использование и проверка ядра

Ядро агента (`core/upstream/`) скопировано **байт в байт** из [MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) (v4.6.0, коммит `daadd62`) и зафиксировано по SHA-256 в [`core/UPSTREAM.json`](core/UPSTREAM.json). Проверка целостности: `npm run core:verify`. Навыки, субагенты, пресеты, конфиги MCP и доверие к папкам в `~/.perplexicode` общие с `pcode` CLI и расширением VS Code; сессии и журналы десктопного приложения хранятся отдельно в `~/.perplexicode/desktop/sessions/` и `~/.perplexicode/desktop/journal/`.

## Сборка из исходников

Требуются **Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`** (в CI целевая версия `24.24.0`) и **Rust stable** (`rustup`).

```bash
git clone https://github.com/MRX7999/PerplexiCode-Desktop.git
cd PerplexiCode-Desktop
bash scripts/dev-setup.sh
bash scripts/npm-install-locked.sh
npm run build:all
```

Примечание по CI: поскольку этот репозиторий публичный, каждый push запускает полную матрицу macOS + Windows + Linux (упрощённый прогон только Windows/Linux действует лишь для приватных форков).

## Статус и ограничения

- **Статус проверки (v0.1.0):** нативный интерфейс в стиле Claude Desktop поверх ядра PerplexiCode Kilo (не полный паритет функций). Целевые платформы — macOS (13.5+, arm64/x64), Windows x64 и Linux x64. Локально на **macOS arm64** проверены сборка пакета, нативный запуск со встроенным Node 24.24.0 и handshake ядра, сценарии UI в Chromium и WebKit против реального сайдкара и mock OpenAI-эндпоинта. В **GitHub Actions на macOS, Windows и Linux** проверены SHA-256 ядра, typecheck, lint, 157 модульных тестов, 32 интеграционных теста, RPC-контракт 74/74, debug-сборка приложения, smoke-тест встроенного Node + сайдкара на каждой ОС и запуск WebView под Xvfb на Linux. **Не проверялись:** живой вход на `perplexity.ai`, подпись кода / нотаризация macOS / подписанные автообновления (сборки v0.1.0 не подписаны — возможны предупреждения Gatekeeper/SmartScreen, автообновление отключено), ручной запуск установщиков Windows и Linux, а также работа на macOS x64.
- **Вложения изображений:** прикреплённые изображения отображаются в предпросмотре композера, но текущее вендорное ядро пока не отправляет изображения модели.
- **Keychain на Linux:** требуется разблокированный провайдер Secret Service (GNOME Keyring или KWallet). Без него собранное приложение завершает операции с секретами ошибкой `keychain_unavailable`, если явно не задана переменная `PCD_SECRET_BACKEND=file`.
- **Минимальная версия macOS:** 13.5+ (требование встроенного Node 24.24.0).
- **Режим Project (Space):** экспериментальный, включается вручную.

## Документация и благодарности

- **Сайт документации:** [https://mrx7999.github.io/PerplexiCode-Desktop/ru/](https://mrx7999.github.io/PerplexiCode-Desktop/ru/)
- **Базовое ядро:** [MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) (MIT — Copyright © 2026 yuki-20, Copyright © 2026 MRX7999)
- **Визуальная система и идеи безопасности:** [diilka/PerKilo](https://github.com/diilka/PerKilo) (MIT)
- **Лицензии и атрибуция:** [`NOTICE.md`](NOTICE.md) · **Участие в разработке:** [`CONTRIBUTING.md`](CONTRIBUTING.md) · **История изменений:** [`CHANGELOG.md`](CHANGELOG.md)
