# OpenAI-совместимые и локальные модели

Помимо подписки Perplexity, PerplexiCode Desktop включает `OpenAICompatibleProvider` из ядра (`core/upstream/src/core/openaiProvider.ts`). Вы можете запускать полноценный агентный цикл (Chat, Cowork, Code, MCP, diff, контрольные точки, worktrees) с **Ollama**, **LM Studio**, **vLLM**, **OpenAI** или любым сервером с API `/v1/chat/completions`.

## Настройка эндпоинта

Откройте **Настройки → Аккаунты и провайдеры** (или выберите провайдер при первом запуске):

1. Выберите **Провайдер** (`settings.provider`): **`openai`**.
2. Укажите **Base URL** (`settings.openai.baseUrl`), например:
   - **Ollama (локально):** `http://127.0.0.1:11434/v1`
   - **LM Studio (локально):** `http://127.0.0.1:1234/v1`
   - **vLLM (локально):** `http://127.0.0.1:8000/v1`
   - **OpenAI:** `https://api.openai.com/v1`
3. Укажите **Модель** (`settings.openai.model`), например `qwen2.5-coder:32b`, `deepseek-r1:14b` или `gpt-4.1`.
4. При необходимости введите **API-ключ** (`settings.setOpenAIKey`). Для локальных серверов без аутентификации (например, Ollama) поле можно оставить пустым.

## Хранение ключа

API-ключ сохраняется в системном Keychain через host-запрос `secrets.set` в Rust-оболочке. Интерфейс видит только флаг `hasApiKey: boolean` в `OpenAIProviderConfig`.

## Отличия от провайдера Perplexity

- **Без режимов вычислений Perplexity:** режимы `research`, `labs`, `computer` и слои веток (`contextLayers`) используются только при `provider: "perplexity"`.
- **Локальный инференс (не гарантирует нулевой трафик):** при подключении к `127.0.0.1` промпты и ответы модели не покидают компьютер, но удалённые MCP-серверы, веб-инструменты (`web_fetch`), синхронизация Project (Space) или проверки обновлений в подписанных сборках по-прежнему могут обращаться к сети при включении.
- **Автотесты:** этот же провайдер используется для офлайн-тестирования с локальным mock-сервером (`tests/support/mock-openai.mjs`).
