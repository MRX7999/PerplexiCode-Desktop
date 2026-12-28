# Установка

Готовые сборки PerplexiCode Desktop доступны для **macOS** (Apple Silicon и Intel), **Windows 10/11** (x64) и **Linux** (x64 `.deb` и `.AppImage`) в разделе [GitHub Releases](https://github.com/MRX7999/PerplexiCode-Desktop/releases).

## Установка одной командой (рекомендуется)

Скрипты автоматически определяют ОС и архитектуру, скачивают пакет, проверяют его контрольную сумму по `SHA256SUMS.txt` из того же релиза и прерывают установку при любом несовпадении.

<InstallTabs lang="ru" />

### Флаги установщиков

**macOS / Linux (`scripts/install.sh`):**
- `--version <vX.Y.Z>` — установить конкретный тег релиза вместо `latest`.
- `--dry-run` — показать определённую платформу, URL и план действий без скачивания и изменений.
- `--uninstall` — удалить установленное приложение (каталог данных `~/.perplexicode` сохраняется).

**Windows PowerShell (`scripts/install.ps1`):**
- `-Version <vX.Y.Z>` — установить конкретную версию.
- `-DryRun` — предварительный просмотр действий без изменений.
- `-Uninstall` — удалить приложение.

## Файлы релизов

Установщики также можно скачать вручную со страницы [GitHub Releases](https://github.com/MRX7999/PerplexiCode-Desktop/releases/latest):

| Платформа | Минимальная ОС | Имя файла |
| --- | --- | --- |
| macOS (Apple Silicon, arm64) | macOS 13.5+ | `PerplexiCode-Desktop-macos-arm64.dmg` |
| macOS (Intel, x64) | macOS 13.5+ | `PerplexiCode-Desktop-macos-x64.dmg` |
| Windows (x64) | Windows 10 / 11 | `PerplexiCode-Desktop-windows-x64-setup.exe` |
| Linux Debian / Ubuntu (x64) | WebKitGTK 4.1 | `PerplexiCode-Desktop-linux-x64.deb` |
| Linux Portable (x64) | WebKitGTK 4.1 | `PerplexiCode-Desktop-linux-x64.AppImage` |

Приложение поставляется со встроенной средой Node.js 24.24.0 для сайдкара — устанавливать Node.js отдельно конечным пользователям **не требуется**.

## Примечания о неподписанных сборках

Ранние релизы могут распространяться без коммерческой подписи Apple Developer ID или Windows Authenticode.

- **macOS Gatekeeper:** если macOS блокирует запуск приложения от неустановленного разработчика, откройте **Системные настройки → Конфиденциальность и безопасность** и нажмите **Всё равно открыть**, либо снимите атрибут карантина после проверки SHA-256:
  ```bash
  xattr -dr com.apple.quarantine "/Applications/PerplexiCode Desktop.app"
  ```
- **Windows SmartScreen:** после проверки SHA-256 по `SHA256SUMS.txt` нажмите **Подробнее → Выполнить в любом случае**.
- **Linux AppImage:** сделайте файл исполняемым (`chmod +x PerplexiCode-Desktop-linux-x64.AppImage`). В Ubuntu 22.04+ для AppImage требуется `libfuse2` (либо запуск с `--appimage-extract-and-run`). Для WebKitGTK требуется `libwebkit2gtk-4.1-0` (устанавливается автоматически пакетом `.deb`).

## Сборка из исходников

Требуются **Node.js `^22.22.2 || ^24.15.0 || >=26`** (в CI тестируется и рекомендуется `24.24.0`) и **Rust stable** через `rustup`. Подробности см. в [Руководстве разработчика](/ru/dev/development).

```bash
git clone https://github.com/MRX7999/PerplexiCode-Desktop.git
cd PerplexiCode-Desktop
bash scripts/dev-setup.sh
bash scripts/npm-install-locked.sh
npm run build:all
```
