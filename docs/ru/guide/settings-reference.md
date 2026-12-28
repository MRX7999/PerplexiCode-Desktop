<!-- Сгенерировано docs/scripts/gen-protocol.mjs из packages/protocol/src/wire.ts. Не редактируйте вручную. -->

# Справочник настроек

Все настройки настольного приложения описаны интерфейсом `DesktopSettings` в `packages/protocol/src/wire.ts` и сохраняются сайдкаром в `~/.perplexicode/desktop/` (общие настройки ядра хранятся в `~/.perplexicode/`).

Изменять настройки можно через интерфейс (**Настройки**) или через RPC-методы `settings.get`, `settings.update` и `settings.reset`.

## Корневая структура (`DesktopSettings`)

| Поле | Тип | Обязательность | Описание |
| --- | --- | --- | --- |
| `ui` | `UiSettings` | Да | — |
| `agent` | `AgentSettings` | Да | — |
| `defaults` | `SessionDefaults` | Да | — |
| `provider` | `ProviderKind` | Да | — |
| `openai` | `OpenAIProviderConfig` | Да | — |
| `rotation` | `{ enabled: boolean; maxRequestsPerMinute?: number }` | Да | — |

## Настройки интерфейса (`UiSettings`)

Отвечают за тему, язык, интеграцию с ОС и поведение композера.

| Поле | Тип | Обязательность | Описание |
| --- | --- | --- | --- |
| `theme` | `ThemePreference` | Да | — |
| `language` | `UiLanguage` | Да | — |
| `quickEntryShortcut` | `string` | Да | Global shortcut of the Quick Entry window in Tauri accelerator syntax, '' disables it. |
| `launchAtLogin` | `boolean` | Да | — |
| `closeToTray` | `boolean` | Да | — |
| `notifications` | `boolean` | Да | — |
| `autoTitle` | `boolean` | Да | Name a session with one short model request after its first answer. |
| `sendOnEnter` | `boolean` | Да | Send with Enter (true) or with Cmd/Ctrl+Enter (false). |
| `fontSize` | `number` | Да | — |
| `showReasoning` | `boolean` | Да | — |
| `reducedTransparency` | `boolean` | Да | — |

## Значения по умолчанию для сессий (`SessionDefaults`)

Применяются при создании новых сессий Chat, Cowork и Code, если не переопределены вручную.

| Поле | Тип | Обязательность | Описание |
| --- | --- | --- | --- |
| `selection` | `ModelSelection` | Да | — |
| `permissionMode` | `PermissionMode` | Да | — |
| `modeByKind` | `Record<SessionKind, string>` | Да | — |

## OpenAI-совместимый провайдер (`OpenAIProviderConfig`)

Используется при `provider: "openai"`. Сам API-ключ хранится в системном хранилище ключей через `settings.setOpenAIKey` и никогда не возвращается в UI.

| Поле | Тип | Обязательность | Описание |
| --- | --- | --- | --- |
| `baseUrl` | `string` | Да | — |
| `model` | `string` | Да | — |
| `hasApiKey` | `boolean` | Да | — |

## Настройки авто-подтверждения (`AutoApproveSettings`)

Отдельные переключатели внутри `agent.autoApprove`.

| Поле | Тип | Обязательность | Описание |
| --- | --- | --- | --- |
| `enabled` | `boolean` | Да | — |
| `read` | `boolean` | Да | — |
| `readOutsideWorkspace` | `boolean` | Да | — |
| `write` | `boolean` | Да | — |
| `execute` | `boolean` | Да | — |
| `modeSwitch` | `boolean` | Да | — |
| `subtasks` | `boolean` | Да | — |
| `todo` | `boolean` | Да | — |
| `retry` | `boolean` | Да | — |
| `mcp` | `boolean` | Да | — |
| `web` | `boolean` | Да | — |

## Настройки агента (`AgentSettings`)

Повторяют настройки вендорного ядра PerplexiCode Kilo. Для опциональных полей действуют значения по умолчанию из ядра.

| Поле | Тип | Обязательность | Описание |
| --- | --- | --- | --- |
| `autoApprove` | `AutoApproveSettings` | Да | — |
| `allowedCommands` | `string[]` | Да | — |
| `deniedCommands` | `string[]` | Да | — |
| `maxRequests` | `number` | Да | — |
| `maxReadLines` | `number` | Да | — |
| `commandTimeoutSec` | `number` | Да | — |
| `terminalOutputLines` | `number` | Да | — |
| `webSearch` | `'auto' \| 'always' \| 'never'` | Да | — |
| `contextStrategy` | `'auto' \| 'full' \| 'thread'` | Да | — |
| `maxPromptChars` | `number` | Да | — |
| `messageCharLimit` | `number` | Опционально | — |
| `toolResultMaxChars` | `number` | Опционально | — |
| `rulesInlineMaxChars` | `number` | Опционально | — |
| `threadContextChars` | `number` | Опционально | — |
| `threadMaxMessages` | `number` | Опционально | — |
| `contextLayers` | `'auto' \| 'always' \| 'off'` | Опционально | — |
| `threadToolResultMaxChars` | `number` | Опционально | — |
| `language` | `string` | Да | — |
| `customInstructions` | `string` | Да | — |
| `modeInstructions` | `Record<string, string>` | Да | — |
| `diffEnabled` | `boolean` | Да | — |
| `includeFileListOnStart` | `boolean` | Да | — |
| `stopOnFallback` | `boolean` | Опционально | — |
| `repoMapEnabled` | `boolean` | Опционально | — |
| `repoMapMaxChars` | `number` | Опционально | — |
| `autoCompactThreshold` | `number` | Опционально | — |
| `autoCompactKeepSteps` | `number` | Опционально | — |
| `worktreeEnabled` | `boolean` | Опционально | — |
| `maxParallelSubtasks` | `number` | Опционально | — |
| `crossModelReview` | `boolean` | Опционально | — |
| `crossModelReviewModel` | `string` | Опционально | — |
| `autoSkills` | `boolean` | Опционально | — |
| `fullAuto` | `boolean` | Опционально | — |
| `skillRegistries` | `Array<'clawhub' \| 'skills-sh'>` | Опционально | — |
| `projectMode` | `boolean` | Опционально | — |
| `projectAutoUpload` | `boolean` | Опционально | — |
| `projectMaxFiles` | `number` | Опционально | — |
| `windowsCompat` | `boolean` | Опционально | — |
| `modelRouting` | `ModelRoutingConfig` | Опционально | — |
