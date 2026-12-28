# Модель безопасности и угроз

PerplexiCode Desktop хранит авторизованные сессии платных аккаунтов Perplexity и может изменять локальные файлы, выполнять команды, загружать веб-страницы и вызывать MCP-инструменты. Поэтому границы безопасности имеют приоритет над автоматизацией.

<div class="pc-diagram">
  <img src="/diagrams/security-boundaries.svg" alt="Границы безопасности и доверия PerplexiCode Desktop" />
</div>

## 1. Изоляция WebView и строгий CSP

- React-интерфейс работает в системном WebView **без Node.js** и со строгим Content Security Policy (без `unsafe-eval` и произвольных внешних скриптов).
- Markdown очищается через **DOMPurify**.
- **Песочница артефактов:** предпросмотр HTML/SVG выполняется внутри изолированного `iframe` с ограниченным `sandbox`, без доступа к Tauri IPC и файловой системе.
- **Ограниченный доступ к ФС:** RPC-методы `fs.*` работают только внутри `cwd` существующей сессии или пути настроенного проекта.

## 2. Системный Keychain и fail-closed брокер секретов

- Cookies Perplexity, OAuth-токены, API-ключи OpenAI и токены Remote Core хранятся в **системном Keychain** (крейт `keyring`: macOS Keychain, Windows Credential Manager, Linux Secret Service).
- Доступ к Keychain имеет только Rust-оболочка Tauri по `HostRequest` (`secrets.*`) от сайдкара. Ни один RPC-метод интерфейса не возвращает секреты.
- **Fail-closed:** при недоступном Keychain (например, на Linux без GNOME Keyring / KWallet Secret Service) операции возвращают `keychain_unavailable` и **никогда** не сбрасывают секреты в открытый файл молча. Файловый режим (`~/.perplexicode/desktop/secrets.json`, `0600`) включается только явно через `PCD_SECRET_BACKEND=file`.

## 3. Изолированное окно входа

- Вход в Perplexity открывается в отдельном окне WebView (`login`), изолированном от основного интерфейса.
- Перехваченные cookies передаются напрямую из Rust-оболочки в сайдкар (`shell.loginCookies`) и сразу в Keychain, минуя основной WebView.

## 4. Защитные механизмы ядра (PerplexiCode Kilo v4.6.0)

Все механизмы `core/upstream/` действуют без ослаблений:

- **Защита конфигов от prompt injection:** правки и команды, затрагивающие `.perplexicode/settings*.json`, `.perplexicode/hooks/**`, `.mcp*.json`, `.claude/**`, `~/.claude.json`, всегда требуют подтверждения человека и отклоняются в Full Auto.
- **Доверие к папке (Workspace Trust):** проектные хуки и stdio MCP-серверы не запускаются без явного `trust.set`.
- **Посегментный парсер shell (`shellParser.ts`):** раскрывает `env`/`timeout`/`bash -c`/`cmd /c`/`powershell -Command` и проверяет каждый сегмент отдельно.
- **Защита от SSRF (`ssrf.ts`):** `web_fetch` проверяет DNS до подключения, блокирует локальные/RFC1918/link-local/metadata адреса IPv4 и IPv6, проверяет каждый редирект и закрепляет IP сокета.
- **Отказы Full Auto:** правила `ask`, хуки с ответом `ask`, `deniedCommands`, `sudo`, команды с секретами, защищённые конфиги и выход за пределы рабочего каталога **отклоняются**.
- **Очистка журналов:** `scrubSecrets()` удаляет cookies, CSRF и bearer-токены перед записью.

## 5. Целостность вендорного ядра и macOS Hardened Runtime

- `core/upstream/` сверяется с `core/UPSTREAM.json` (коммит + SHA-256 каждого файла) командой `npm run core:verify` в CI и перед релизами.
- Установщики (`scripts/install.sh`, `scripts/install.ps1`) сверяют SHA-256 пакетов по `SHA256SUMS.txt`.
- **Права macOS Hardened Runtime (`src-tauri/entitlements.plist`):** подписанные сборки macOS запрашивают только `com.apple.security.cs.allow-jit` и `com.apple.security.cs.allow-unsigned-executable-memory` для JIT-движка V8 во встроенном Node.js. Флаг `com.apple.security.cs.disable-library-validation` **не запрашивается**. Релизный workflow проверяет `Contents/MacOS/pcd-node` внутри финального `.app` против `Contents/Resources/sidecar/sidecar.cjs` скриптом `tests/smoke/sidecar-smoke.mjs` для обеих архитектур (`arm64` и `x64`).
