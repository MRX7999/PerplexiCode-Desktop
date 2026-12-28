# Вендорное ядро и происхождение

PerplexiCode Desktop **не переписывает** цикл агента, клиент Perplexity, движок разрешений и реестр MCP. Вместо этого приложение вендорит headless-исходники **[MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo)** байт в байт в каталог `core/upstream/`.

## Фиксация и проверка целостности (`core/UPSTREAM.json`)

Каждый файл в `core/upstream/` описан в `core/UPSTREAM.json`:

- Репозиторий апстрима (`MRX7999/PerplexiCode-Kilo`)
- Точный SHA коммита (`daadd62cf8475f8bae443240066dc33e63528e38`)
- Версия апстрима (`4.6.0`)
- Дата синхронизации и лицензия (`MIT`)
- Контрольная сумма **SHA-256** для каждого из 80 файлов (`src/**` и `LICENSE`)

Проверка целостности:

```bash
npm run core:verify
```

Команда `node scripts/sync-core.mjs --verify` пересчитывает хеши всех файлов в `core/upstream/` и завершается с ошибкой при любом расхождении. Проверка запускается в CI и внутри `npm run build:all`.

## Синхронизация новой версии ядра

1. Внесите изменения в `MRX7999/PerplexiCode-Kilo` и закоммитьте (дерево должно быть чистым).
2. Из корня `PerplexiCode-Desktop` выполните:
   ```bash
   node scripts/sync-core.mjs --from ../PerplexiCode-Kilo
   ```
   Скрипт скопирует `src/` и `LICENSE` байт в байт, пересчитает SHA-256 и обновит `core/UPSTREAM.json`.
3. Запустите `npm run core:verify`, `npm run typecheck` и `npm test` для проверки соответствия wire-типов и тестов.

## Еженедельная проверка обновлений апстрима

По понедельникам GitHub Actions проверяет новые релизы `MRX7999/PerplexiCode-Kilo` и создаёт или обновляет задачу отслеживания, не изменяя код автоматически.

## Атрибуция

- **Базовое ядро:** [MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) (MIT — Copyright © 2026 yuki-20, Copyright © 2026 MRX7999).
- **Визуальный язык и идеи изоляции:** [diilka/PerKilo](https://github.com/diilka/PerKilo) (MIT — дизайн-система Obsidian & Opal Liquid Glass и идеи изолированного workbench).

Полный список сторонних лицензий см. в файле `NOTICE.md` в корне репозитория.
