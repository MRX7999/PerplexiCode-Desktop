# Релизный процесс

Полная пошаговая инструкция по сборке, подписи и публикации релизов находится в [docs/dev/RELEASING.md](/dev/RELEASING) (на английском языке).

## Краткий обзор

- **Тег релиза (`vX.Y.Z`):** запускает сборку четырёх целей — macOS arm64, macOS x64, Windows x64 и Linux x64 — и создаёт **черновик (draft)** релиза на GitHub.
- **Встроенный Node.js 24.24.0:** обе сборки macOS требуют **macOS 13.5+**, что проверяется на уровне конфигурации Tauri.
- **Подписи (опциональные независимые группы):**
  - Ключи автообновления Tauri (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_UPDATER_PUBKEY`) для генерации `latest.json` и подписей.
  - Apple Developer ID и нотаризация (`APPLE_CERTIFICATE`, `APPLE_ID`, `APPLE_TEAM_ID` и др.).
  - Windows Authenticode (`WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD`).
- **Контрольные суммы и аттестация:** для каждого релиза формируется `SHA256SUMS.txt`; на публичных репозиториях (или при `ATTESTATIONS_ENABLED=true`) также выпускаются GitHub Artifact Attestations.
- **Документация на GitHub Pages:** публикация сайта на `/PerplexiCode-Desktop/` включается переменной репозитория `PAGES_ENABLED=true` после выбора GitHub Actions в качестве источника Pages.
- **Проверка апстрима:** еженедельно по понедельникам запускается проверка новых релизов `MRX7999/PerplexiCode-Kilo`.
