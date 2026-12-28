---
layout: home
title: PerplexiCode Desktop
titleTemplate: Нативный настольный агент-комбайн
hero:
  name: PerplexiCode Desktop
  text: Chat, Cowork и Code — на базе вашей подписки Perplexity.
  tagline: Нативное настольное приложение-агент для macOS, Windows и Linux на Tauri 2 и вендорном ядре PerplexiCode Kilo v4.6.0. Без API-ключей.
  image:
    src: /logo.svg
    alt: PerplexiCode Desktop
  actions:
    - theme: brand
      text: Установить
      link: /ru/guide/install
    - theme: alt
      text: Быстрый старт
      link: /ru/guide/quick-start
    - theme: alt
      text: Архитектура
      link: /ru/architecture/overview

features:
  - title: Три пространства — Chat, Cowork и Code
    details: Переключайтесь между Chat с веб-поиском без папки, Cowork для задач в выбранной директории с артефактами и списком дел, и Code для репозиториев с diff и git worktrees.
  - title: Вендорное ядро PerplexiCode Kilo (v4.6.0)
    details: Использует проверенное headless-ядро байт в байт с фиксацией SHA-256 в core/UPSTREAM.json. Шесть режимов, контрольные точки, компактификация и слои контекста из коробки.
  - title: Изоляция секретов через системный Keychain
    details: Трёхпроцессная архитектура Tauri 2. Сохранённые cookies сессии, OAuth-токены и API-ключи хранятся в системном хранилище ключей за Rust-оболочкой и никогда не возвращаются в WebView.
  - title: Мульти-аккаунт и локальные модели
    details: Ротация нескольких аккаунтов Perplexity Pro / Max с учётом квот и автопереключением, а также любой OpenAI-совместимый эндпоинт — Ollama, LM Studio, vLLM.
  - title: Коннекторы MCP, навыки и субагенты
    details: Установка stdio, HTTP и SSE MCP-серверов из встроенного каталога с OAuth 2.0 + PKCE, плюс субагенты, пресеты задач и статическая проверка безопасности навыков.
  - title: Нативная интеграция с ОС
    details: Окно быстрого ввода (Quick Entry) по глобальной клавише, меню в трее, уведомления о запросах подтверждения, deep links (perplexicode://) и обновления с GitHub Releases.
---

<div class="pc-landing-section">

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/code-dark.png" alt="Рабочее пространство Code в PerplexiCode Desktop с inline-diff и подтверждением правки в тёмной теме" />
  <img class="pc-img-light" src="/screenshots/code-light.png" alt="Рабочее пространство Code в PerplexiCode Desktop с inline-diff и подтверждением правки в светлой теме" />
  <div class="pc-shot-caption">Пространство Code — inline-diff с подтверждением правки, прогресс сессии и файловая панель репозитория (Obsidian &amp; Opal dark / Porcelain &amp; Opal light).</div>
</div>

## Установка одной командой

<p class="pc-landing-lead">Скрипты установки для macOS (Apple Silicon и Intel), Windows и Linux проверяют контрольные суммы SHA-256 из GitHub Releases перед установкой.</p>

<InstallTabs lang="ru" />

## Три процесса, один типизированный контракт

<p class="pc-landing-lead">PerplexiCode Desktop разделяет привилегии ОС, интерфейс React и агентное ядро Node.js за единым контрактом JSON-RPC (<code>@pcd/protocol</code>).</p>

<div class="pc-arch-strip">
  <div class="pc-arch-card">
    <span class="pc-arch-badge">src-tauri/ · Rust</span>
    <h3>Оболочка Tauri 2</h3>
    <p>Управляет окнами, Quick Entry, треем, горячими клавишами, изолированным окном входа в Perplexity, автообновлением и системным хранилищем ключей.</p>
  </div>
  <div class="pc-arch-card">
    <span class="pc-arch-badge">app/ · React 19</span>
    <h3>Изолированный WebView</h3>
    <p>Интерфейс Obsidian &amp; Opal Liquid Glass в тёмной и светлой темах, diff на CodeMirror 6, песочница артефактов и локализация EN + RU.</p>
  </div>
  <div class="pc-arch-card">
    <span class="pc-arch-badge">packages/sidecar/ · Node</span>
    <h3>Сайдкар + ядро</h3>
    <p>Запускает проверенное по SHA-256 ядро PerplexiCode Kilo v4.6.0: цикл агента, политики, защиту от SSRF, реестр MCP, git worktrees и журналы сессий.</p>
  </div>
</div>

<div class="pc-diagram">
  <img src="/diagrams/architecture.svg" alt="Схема трёхпроцессной архитектуры PerplexiCode Desktop" />
</div>

## Сравнение

<p class="pc-landing-lead">Фактическое сравнение с Claude Desktop, расширением PerplexiCode Kilo для VS Code и форком PerKilo.</p>

| Возможность                          | PerplexiCode Desktop                                                 | Claude Desktop                | PerplexiCode Kilo (VS Code / `pcode`)                       | Форк PerKilo (`diilka/PerKilo`)         |
| ------------------------------------ | -------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------- | --------------------------------------- |
| **Среда и оболочка**                 | Нативный Tauri 2 (Rust + системный WebView) + Node сайдкар           | Electron                      | Расширение VS Code / Node CLI                               | Electron 34 (экспериментальный JS-порт) |
| **Платформы**                        | macOS (arm64/x64), Windows x64, Linux x64                            | macOS, Windows                | Кроссплатформенно (в IDE / терминале)                       | Только macOS                            |
| **Основной провайдер**               | Подписка Perplexity Pro / Max + OpenAI-совместимые / Ollama          | Подписка Anthropic Claude     | Подписка Perplexity Pro / Max + OpenAI-совместимые / Ollama | Подписка Perplexity                     |
| **Пространства**                     | Chat, Cowork (папка), Code (репозиторий + worktrees)                 | Chat, Cowork, Claude Code     | Агент в IDE + CLI `pcode`                                   | Редактор кода                           |
| **Агентное ядро**                    | Побайтовая копия PerplexiCode Kilo v4.6.0 (`core/UPSTREAM.json`)     | Проприетарная среда Anthropic | Первоисточник (v4.6.0)                                      | Частичный JS-порт раннего коммита       |
| **Хранение секретов**                | Системный Keychain через Rust-оболочку (скрыт от WebView)            | Системный Keychain            | VS Code SecretStorage / файл `0600` в CLI                   | macOS Keychain                          |
| **Общие данные (`~/.perplexicode`)** | Делит сессии, навыки, агентов, MCP и доверие с `pcode` и расширением | Отдельно                      | Использует `~/.perplexicode`                                | Отдельно                                |
| **Лицензия**                         | MIT                                                                  | Проприетарная                 | MIT                                                         | MIT                                     |

</div>
