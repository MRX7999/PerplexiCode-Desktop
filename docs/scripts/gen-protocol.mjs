#!/usr/bin/env node
/**
 * Generates protocol and settings reference documentation directly from packages/protocol/src/*.ts
 * so the docs always reflect the real TypeScript contract.
 *
 * Outputs (EN + RU):
 *   docs/architecture/protocol.md
 *   docs/ru/architecture/protocol.md
 *   docs/guide/settings-reference.md
 *   docs/ru/guide/settings-reference.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const docsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(docsDir, '..');
const protoDir = path.join(repoRoot, 'packages', 'protocol', 'src');

function parseFile(filename) {
  const fullPath = path.join(protoDir, filename);
  const src = fs.readFileSync(fullPath, 'utf8');
  return { src, sf: ts.createSourceFile(fullPath, src, ts.ScriptTarget.Latest, true) };
}

function getLeadingDoc(node, src) {
  const ranges = ts.getLeadingCommentRanges(src, node.getFullStart()) || [];
  const docComments = ranges
    .map((r) => src.slice(r.pos, r.end))
    .filter((c) => c.startsWith('/**'));
  if (!docComments.length) return '';
  const raw = docComments[docComments.length - 1];
  return raw
    .replace(/^\/\*\*/, '')
    .replace(/\*\/$/, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\*\s?/, '').trim())
    .filter(Boolean)
    .join(' ');
}

function compactType(node, src) {
  if (!node) return 'unknown';
  return src
    .slice(node.getStart(), node.getEnd())
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function escapeCell(s) {
  return String(s || '')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ')
    .trim();
}

function findInterface(sf, name) {
  let found = null;
  ts.forEachChild(sf, (node) => {
    if (ts.isInterfaceDeclaration(node) && node.name.text === name) found = node;
  });
  return found;
}

function findTypeAlias(sf, name) {
  let found = null;
  ts.forEachChild(sf, (node) => {
    if (ts.isTypeAliasDeclaration(node) && node.name.text === name) found = node;
  });
  return found;
}

function findConstValue(sf, name) {
  let found = null;
  ts.forEachChild(sf, (node) => {
    if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.name.text === name && decl.initializer) {
          found = decl.initializer.getText(sf);
        }
      }
    }
  });
  return found;
}

function extractRpcMap(iface, src) {
  if (!iface) return [];
  const rows = [];
  for (const member of iface.members) {
    if (!ts.isPropertySignature(member)) continue;
    const name = member.name.getText().replace(/^['"]|['"]$/g, '');
    const doc = getLeadingDoc(member, src);
    let params = '{}';
    let result = 'unknown';
    if (member.type && ts.isTypeLiteralNode(member.type)) {
      for (const sub of member.type.members) {
        if (ts.isPropertySignature(sub) && sub.type) {
          const key = sub.name.getText().replace(/^['"]|['"]$/g, '');
          if (key === 'params') params = compactType(sub.type, src);
          if (key === 'result') result = compactType(sub.type, src);
        }
      }
    }
    rows.push({ name, params, result, doc });
  }
  return rows;
}

function extractEventMap(iface, src) {
  if (!iface) return [];
  const rows = [];
  for (const member of iface.members) {
    if (!ts.isPropertySignature(member)) continue;
    const name = member.name.getText().replace(/^['"]|['"]$/g, '');
    const doc = getLeadingDoc(member, src);
    const payload = compactType(member.type, src);
    rows.push({ name, payload, doc });
  }
  return rows;
}

function extractFields(iface, src) {
  if (!iface) return [];
  const rows = [];
  for (const member of iface.members) {
    if (!ts.isPropertySignature(member)) continue;
    const name = member.name.getText().replace(/^['"]|['"]$/g, '');
    const optional = Boolean(member.questionToken);
    const type = compactType(member.type, src);
    const doc = getLeadingDoc(member, src);
    rows.push({ name, optional, type, doc });
  }
  return rows;
}

function extractUnionLiterals(aliasNode) {
  if (!aliasNode || !aliasNode.type) return [];
  if (ts.isUnionTypeNode(aliasNode.type)) {
    return aliasNode.type.types.map((t) => t.getText().replace(/^['"]|['"]$/g, ''));
  }
  return [aliasNode.type.getText().replace(/^['"]|['"]$/g, '')];
}

function renderMethodTable(rows, lang) {
  const hMethod = lang === 'ru' ? 'Метод' : 'Method';
  const hParams = lang === 'ru' ? 'Параметры' : 'Params';
  const hResult = lang === 'ru' ? 'Результат' : 'Result';
  const hNotes = lang === 'ru' ? 'Описание' : 'Description';
  const lines = [`| ${hMethod} | ${hParams} | ${hResult} | ${hNotes} |`, '| --- | --- | --- | --- |'];
  for (const r of rows) {
    lines.push(
      `| \`${escapeCell(r.name)}\` | \`${r.params}\` | \`${r.result}\` | ${escapeCell(r.doc) || '—'} |`
    );
  }
  return lines.join('\n');
}

function renderEventTable(rows, lang) {
  const hEvent = lang === 'ru' ? 'Событие' : 'Event';
  const hPayload = lang === 'ru' ? 'Полезная нагрузка' : 'Payload';
  const hNotes = lang === 'ru' ? 'Описание' : 'Description';
  const lines = [`| ${hEvent} | ${hPayload} | ${hNotes} |`, '| --- | --- | --- |'];
  for (const r of rows) {
    lines.push(`| \`${escapeCell(r.name)}\` | \`${r.payload}\` | ${escapeCell(r.doc) || '—'} |`);
  }
  return lines.join('\n');
}

function renderFieldsTable(rows, lang) {
  const hKey = lang === 'ru' ? 'Поле' : 'Field';
  const hType = lang === 'ru' ? 'Тип' : 'Type';
  const hReq = lang === 'ru' ? 'Обязательность' : 'Required';
  const hNotes = lang === 'ru' ? 'Описание' : 'Description';
  const reqYes = lang === 'ru' ? 'Да' : 'Yes';
  const reqNo = lang === 'ru' ? 'Опционально' : 'Optional';
  const lines = [`| ${hKey} | ${hType} | ${hReq} | ${hNotes} |`, '| --- | --- | --- | --- |'];
  for (const r of rows) {
    lines.push(
      `| \`${escapeCell(r.name)}\` | \`${r.type}\` | ${r.optional ? reqNo : reqYes} | ${escapeCell(r.doc) || '—'} |`
    );
  }
  return lines.join('\n');
}

const rpcFile = parseFile('rpc.ts');
const servicesFile = parseFile('services.ts');
const wireFile = parseFile('wire.ts');

const protocolVersion = findConstValue(rpcFile.sf, 'PROTOCOL_VERSION') || '1';
const errorCodes = extractUnionLiterals(findTypeAlias(rpcFile.sf, 'RpcErrorCode'));
const coreMethods = extractRpcMap(findInterface(rpcFile.sf, 'CoreMethods'), rpcFile.src);
const serviceMethods = extractRpcMap(findInterface(servicesFile.sf, 'ServiceMethods'), servicesFile.src);
const coreEvents = extractEventMap(findInterface(rpcFile.sf, 'CoreEvents'), rpcFile.src);
const serviceEvents = extractEventMap(findInterface(servicesFile.sf, 'ServiceEvents'), servicesFile.src);
const hostMethods = extractRpcMap(findInterface(rpcFile.sf, 'HostMethods'), rpcFile.src);
const shellNotifications = extractEventMap(findInterface(rpcFile.sf, 'ShellNotifications'), rpcFile.src);

const desktopSettings = extractFields(findInterface(wireFile.sf, 'DesktopSettings'), wireFile.src);
const uiSettings = extractFields(findInterface(wireFile.sf, 'UiSettings'), wireFile.src);
const sessionDefaults = extractFields(findInterface(wireFile.sf, 'SessionDefaults'), wireFile.src);
const openaiConfig = extractFields(findInterface(wireFile.sf, 'OpenAIProviderConfig'), wireFile.src);
const autoApproveSettings = extractFields(findInterface(wireFile.sf, 'AutoApproveSettings'), wireFile.src);
const agentSettings = extractFields(findInterface(wireFile.sf, 'AgentSettings'), wireFile.src);

const enProtocol = `<!-- Generated by docs/scripts/gen-protocol.mjs from packages/protocol/src/*.ts. Do not edit by hand. -->

# RPC Protocol Reference

PerplexiCode Desktop uses a single typed JSON-RPC contract defined in \`packages/protocol\` (\`@pcd/protocol\`).

- **Protocol version:** \`${protocolVersion}\` (\`PROTOCOL_VERSION\`)
- **Transport (packaged app):** Newline-delimited JSON (NDJSON) over the sidecar's \`stdin\` / \`stdout\`, relayed by the Tauri shell (\`invoke('rpc_call')\` for requests, \`pcd://frame\` events for pushes).
- **Transport (browser development):** Identical JSON frames over a token-guarded loopback WebSocket (\`ws://127.0.0.1:47821/?token=...\`).
- **Rule:** Saved secrets (Perplexity cookies, OAuth tokens, API keys) are never returned to the UI in RPC responses or events. Write-only onboarding/settings inputs (such as a manually pasted cookie or API key) pass through the UI only while submitting the save request to the sidecar/shell keychain broker.

## Frame Shapes

| Direction | Frame | Shape |
| --- | --- | --- |
| UI → Sidecar | \`RpcRequest\` | \`{ id: string, method: RpcMethod, params: RpcParams }\` |
| Sidecar → UI | \`RpcResponse\` | \`{ id: string, result: unknown } \\| { id: string, error: RpcError }\` |
| Sidecar → UI | \`RpcEventFrame\` | \`{ event: RpcEventName, data: RpcEvents[E] }\` |
| Sidecar → Shell | \`HostRequest\` | \`{ hostId: string, host: HostMethod, params }\` (never reaches the UI) |
| Shell → Sidecar | \`HostResponse\` | \`{ hostId: string, result } \\| { hostId: string, error: RpcError }\` |
| Shell → Sidecar | \`ShellNotificationFrame\` | \`{ shell: N, data: ShellNotifications[N] }\` |

## Error Codes

\`RpcErrorCode\`: ${errorCodes.map((c) => `\`${c}\``).join(', ')}.

## Core Methods (\`CoreMethods\`)

Implemented in \`packages/sidecar/src/services/\` and exported in \`packages/protocol/src/rpc.ts\`. Total: **${coreMethods.length}** methods.

${renderMethodTable(coreMethods, 'en')}

## Service Methods (\`ServiceMethods\`)

Implemented in \`packages/sidecar/src/services/\` and exported in \`packages/protocol/src/services.ts\`. Total: **${serviceMethods.length}** methods.

${renderMethodTable(serviceMethods, 'en')}

## Core Events (\`CoreEvents\`)

Server-pushed events emitted by the session layer. Total: **${coreEvents.length}** events.

${renderEventTable(coreEvents, 'en')}

## Service Events (\`ServiceEvents\`)

Server-pushed events emitted by the service layer. Total: **${serviceEvents.length}** events.

${renderEventTable(serviceEvents, 'en')}

## Host Methods (\`HostMethods\`, Sidecar → Shell Only)

These requests are handled exclusively by the Rust Tauri shell and are never exposed to the webview.

${renderMethodTable(hostMethods, 'en')}

## Shell Notifications (\`ShellNotifications\`, Shell → Sidecar Only)

One-way notifications from the Tauri shell to the sidecar.

${renderEventTable(shellNotifications, 'en')}
`;

const ruProtocol = `<!-- Сгенерировано docs/scripts/gen-protocol.mjs из packages/protocol/src/*.ts. Не редактируйте вручную. -->

# Справочник RPC-протокола

PerplexiCode Desktop использует единый типизированный JSON-RPC контракт, описанный в \`packages/protocol\` (\`@pcd/protocol\`).

- **Версия протокола:** \`${protocolVersion}\` (\`PROTOCOL_VERSION\`)
- **Транспорт (собранное приложение):** NDJSON (JSON с разделителем новой строки) через \`stdin\` / \`stdout\` сайдкара, проксируемый оболочкой Tauri (\`invoke('rpc_call')\` для запросов, события \`pcd://frame\` для пушей).
- **Транспорт (разработка в браузере):** те же JSON-фреймы через защищённый токеном локальный WebSocket (\`ws://127.0.0.1:47821/?token=...\`).
- **Инвариант:** сохранённые секреты (cookies Perplexity, OAuth-токены, API-ключи) никогда не возвращаются в UI в ответах и событиях RPC. Введённые вручную cookie или API-ключ проходят через UI только в момент отправки write-only запроса на сохранение в системный Keychain через сайдкар и оболочку.

## Форматы фреймов

| Направление | Фрейм | Структура |
| --- | --- | --- |
| UI → Сайдкар | \`RpcRequest\` | \`{ id: string, method: RpcMethod, params: RpcParams }\` |
| Сайдкар → UI | \`RpcResponse\` | \`{ id: string, result: unknown } \\| { id: string, error: RpcError }\` |
| Сайдкар → UI | \`RpcEventFrame\` | \`{ event: RpcEventName, data: RpcEvents[E] }\` |
| Сайдкар → Оболочка | \`HostRequest\` | \`{ hostId: string, host: HostMethod, params }\` (никогда не доходит до UI) |
| Оболочка → Сайдкар | \`HostResponse\` | \`{ hostId: string, result } \\| { hostId: string, error: RpcError }\` |
| Оболочка → Сайдкар | \`ShellNotificationFrame\` | \`{ shell: N, data: ShellNotifications[N] }\` |

## Коды ошибок

\`RpcErrorCode\`: ${errorCodes.map((c) => `\`${c}\``).join(', ')}.

## Базовые методы (\`CoreMethods\`)

Реализованы в \`packages/sidecar/src/services/\`, объявлены в \`packages/protocol/src/rpc.ts\`. Всего: **${coreMethods.length}** методов.

${renderMethodTable(coreMethods, 'ru')}

## Сервисные методы (\`ServiceMethods\`)

Реализованы в \`packages/sidecar/src/services/\`, объявлены в \`packages/protocol/src/services.ts\`. Всего: **${serviceMethods.length}** методов.

${renderMethodTable(serviceMethods, 'ru')}

## Базовые события (\`CoreEvents\`)

Push-события слоя сессий. Всего: **${coreEvents.length}** событий.

${renderEventTable(coreEvents, 'ru')}

## Сервисные события (\`ServiceEvents\`)

Push-события сервисного слоя. Всего: **${serviceEvents.length}** событий.

${renderEventTable(serviceEvents, 'ru')}

## Методы хоста (\`HostMethods\`, только Сайдкар → Оболочка)

Эти запросы обрабатывает исключительно Rust-оболочка Tauri; вебвью не имеет к ним доступа.

${renderMethodTable(hostMethods, 'ru')}

## Уведомления оболочки (\`ShellNotifications\`, только Оболочка → Сайдкар)

Односторонние уведомления от Tauri-оболочки к сайдкару.

${renderEventTable(shellNotifications, 'ru')}
`;

const enSettings = `<!-- Generated by docs/scripts/gen-protocol.mjs from packages/protocol/src/wire.ts. Do not edit by hand. -->

# Settings Reference

All desktop settings are represented by the \`DesktopSettings\` interface in \`packages/protocol/src/wire.ts\` and persisted by the sidecar under \`~/.perplexicode/desktop/\` (while shared core settings live in \`~/.perplexicode/\`).

Read and update settings via the UI (**Settings**) or through the \`settings.get\`, \`settings.update\`, and \`settings.reset\` RPC methods.

## Top-Level Structure (\`DesktopSettings\`)

${renderFieldsTable(desktopSettings, 'en')}

## UI Settings (\`UiSettings\`)

Controls theme, language, desktop integration, and editor/composer ergonomics.

${renderFieldsTable(uiSettings, 'en')}

## Session Defaults (\`SessionDefaults\`)

Applied when creating a new Chat, Cowork, or Code session unless overridden per session.

${renderFieldsTable(sessionDefaults, 'en')}

## OpenAI-Compatible Provider (\`OpenAIProviderConfig\`)

Used when \`provider\` is set to \`"openai"\`. The API key itself is stored in the OS keychain via \`settings.setOpenAIKey\` and never returned to the UI.

${renderFieldsTable(openaiConfig, 'en')}

## Auto-Approve Settings (\`AutoApproveSettings\`)

Granular toggles nested under \`agent.autoApprove\`.

${renderFieldsTable(autoApproveSettings, 'en')}

## Agent Settings (\`AgentSettings\`)

Mirrors the vendored PerplexiCode Kilo core settings. Optional fields fall back to the core defaults.

${renderFieldsTable(agentSettings, 'en')}
`;

const ruSettings = `<!-- Сгенерировано docs/scripts/gen-protocol.mjs из packages/protocol/src/wire.ts. Не редактируйте вручную. -->

# Справочник настроек

Все настройки настольного приложения описаны интерфейсом \`DesktopSettings\` в \`packages/protocol/src/wire.ts\` и сохраняются сайдкаром в \`~/.perplexicode/desktop/\` (общие настройки ядра хранятся в \`~/.perplexicode/\`).

Изменять настройки можно через интерфейс (**Настройки**) или через RPC-методы \`settings.get\`, \`settings.update\` и \`settings.reset\`.

## Корневая структура (\`DesktopSettings\`)

${renderFieldsTable(desktopSettings, 'ru')}

## Настройки интерфейса (\`UiSettings\`)

Отвечают за тему, язык, интеграцию с ОС и поведение композера.

${renderFieldsTable(uiSettings, 'ru')}

## Значения по умолчанию для сессий (\`SessionDefaults\`)

Применяются при создании новых сессий Chat, Cowork и Code, если не переопределены вручную.

${renderFieldsTable(sessionDefaults, 'ru')}

## OpenAI-совместимый провайдер (\`OpenAIProviderConfig\`)

Используется при \`provider: "openai"\`. Сам API-ключ хранится в системном хранилище ключей через \`settings.setOpenAIKey\` и никогда не возвращается в UI.

${renderFieldsTable(openaiConfig, 'ru')}

## Настройки авто-подтверждения (\`AutoApproveSettings\`)

Отдельные переключатели внутри \`agent.autoApprove\`.

${renderFieldsTable(autoApproveSettings, 'ru')}

## Настройки агента (\`AgentSettings\`)

Повторяют настройки вендорного ядра PerplexiCode Kilo. Для опциональных полей действуют значения по умолчанию из ядра.

${renderFieldsTable(agentSettings, 'ru')}
`;

function writeOut(relPath, content) {
  const full = path.join(docsDir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

writeOut('architecture/protocol.md', enProtocol);
writeOut('ru/architecture/protocol.md', ruProtocol);
writeOut('guide/settings-reference.md', enSettings);
writeOut('ru/guide/settings-reference.md', ruSettings);

console.log(
  `Generated protocol & settings docs: ${coreMethods.length} core methods, ${serviceMethods.length} service methods, ${coreEvents.length + serviceEvents.length} events, ${agentSettings.length} agent settings.`
);
