# Быстрый ввод, трей и горячие клавиши

PerplexiCode Desktop нативно интегрируется с macOS, Windows и Linux через Rust-оболочку Tauri 2 (`src-tauri/src/desktop.rs`).

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/settings-dark.png" alt="Настройки General с горячей клавишей Quick Entry, треем и уведомлениями (тёмная тема)" />
  <img class="pc-img-light" src="/screenshots/settings-light.png" alt="Настройки General с горячей клавишей Quick Entry, треем и уведомлениями (светлая тема)" />
</div>

## Окно быстрого ввода (Quick Entry)

Нажмите **`Alt+Space`** (по умолчанию; настраивается в **Настройки → Общие**, `ui.quickEntryShortcut`) из любого приложения, чтобы вызвать плавающее окно **Quick Entry**:

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/quick-entry-dark.png" alt="Плавающее окно Quick Entry в PerplexiCode Desktop (тёмная тема)" />
  <img class="pc-img-light" src="/screenshots/quick-entry-light.png" alt="Плавающее окно Quick Entry в PerplexiCode Desktop (светлая тема)" />
</div>

- Введите запрос и отправьте его, чтобы мгновенно открыть новую сессию Chat, Cowork или Code в основном окне.
- Потеря фокуса или нажатие `Escape` скрывает окно.
- Оставьте `ui.quickEntryShortcut` пустым (`""`), чтобы отключить глобальную клавишу.

## Системный трей и нативные меню

- **Трей:** быстрый доступ к действиям Показать окно, Quick Entry, Новый чат и Выход.
- **Сворачивать в трей (`ui.closeToTray`):** закрытие главного окна скрывает его в трей, не прерывая выполняющиеся задачи.
- **Запуск при входе (`ui.launchAtLogin`):** настраивает автозапуск через `tauri-plugin-autostart`.
- **Умные уведомления (`ui.notifications`):** если окно не в фокусе и агенту требуется подтверждение или задача завершена, оболочка отправляет системное уведомление (`HostRequest: notify`).

## Deep Links (`perplexicode://`)

Приложение регистрирует схему URL `perplexicode://` (с защитой single-instance, передающей ссылку в уже запущенный экземпляр):

- `perplexicode://new?prompt=<текст>` — создать новую сессию с предзаполненным запросом.
- `perplexicode://session/<id-сессии>` — открыть существующую сессию по идентификатору.

## Горячие клавиши

Проверено по `src-tauri/src/desktop.rs` (нативные меню и глобальные клавиши) и `app/src/lib/hooks.ts` (клавиши интерфейса):

| Действие                                                          | macOS                                                | Windows / Linux                                         |
| ----------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------- |
| Открыть / скрыть Quick Entry (глобально)                          | `⌥ Space` (`Alt+Space`)                              | `Alt+Space`                                             |
| Новая сессия (текущая вкладка; нативное меню открывает Новый чат) | `⌘ N`                                                | `Ctrl+N`                                                |
| Переключиться на Chat / Cowork / Code                             | `⌘ 1` / `⌘ 2` / `⌘ 3`                                | `Ctrl+1` / `Ctrl+2` / `Ctrl+3`                          |
| Палитра команд / быстрый поиск                                    | `⌘ K` или `⌘ ⇧ P`                                    | `Ctrl+K` или `Ctrl+Shift+P`                             |
| Фокус в композер                                                  | `⌘ L`                                                | `Ctrl+L`                                                |
| Показать / скрыть боковую панель                                  | `⌘ B`                                                | `Ctrl+B`                                                |
| Показать / скрыть правую панель                                   | `⌘ \`                                                | `Ctrl+\`                                                |
| Открыть настройки                                                 | `⌘ ,`                                                | `Ctrl+,`                                                |
| Отправить сообщение                                               | `Enter` (или `⌘ Enter`, если выключен `sendOnEnter`) | `Enter` (или `Ctrl+Enter`, если выключен `sendOnEnter`) |
