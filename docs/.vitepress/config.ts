import { defineConfig } from 'vitepress';

const BASE = '/PerplexiCode-Desktop/';
const SITE_URL = 'https://mrx7999.github.io/PerplexiCode-Desktop/';
const REPO_URL = 'https://github.com/MRX7999/PerplexiCode-Desktop';

export default defineConfig({
  base: BASE,
  cleanUrls: true,
  lastUpdated: true,
  appearance: 'dark',

  sitemap: {
    hostname: SITE_URL,
  },

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#090a0f' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'PerplexiCode Desktop' }],
    ['meta', { property: 'og:image', content: `${SITE_URL}og-card.svg` }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:image', content: `${SITE_URL}og-card.svg` }],
  ],

  themeConfig: {
    logo: '/logo.svg',
    siteTitle: 'PerplexiCode Desktop',
    socialLinks: [{ icon: 'github', link: REPO_URL }],
    search: {
      provider: 'local',
      options: {
        locales: {
          ru: {
            translations: {
              button: {
                buttonText: 'Поиск',
                buttonAriaLabel: 'Поиск по документации',
              },
              modal: {
                noResultsText: 'Ничего не найдено для',
                resetButtonTitle: 'Сбросить поиск',
                footer: {
                  selectText: 'выбрать',
                  navigateText: 'навигация',
                  closeText: 'закрыть',
                },
              },
            },
          },
        },
      },
    },
  },

  locales: {
    root: {
      label: 'English',
      lang: 'en-US',
      title: 'PerplexiCode Desktop',
      description:
        'Native desktop agent workbench (Chat, Cowork, Code) for macOS, Windows, and Linux powered by your Perplexity subscription and the PerplexiCode Kilo core.',
      themeConfig: {
        nav: [
          { text: 'Guide', link: '/guide/introduction', activeMatch: '^/guide/' },
          { text: 'Install', link: '/guide/install' },
          { text: 'Architecture', link: '/architecture/overview', activeMatch: '^/architecture/' },
          { text: 'Protocol', link: '/architecture/protocol' },
          { text: 'Development', link: '/dev/development', activeMatch: '^/dev/' },
        ],
        sidebar: {
          '/guide/': [
            {
              text: 'Getting Started',
              items: [
                { text: 'Introduction', link: '/guide/introduction' },
                { text: 'Install', link: '/guide/install' },
                { text: 'Quick Start', link: '/guide/quick-start' },
              ],
            },
            {
              text: 'Workspaces',
              items: [
                { text: 'Chat', link: '/guide/chat' },
                { text: 'Cowork', link: '/guide/cowork' },
                { text: 'Code', link: '/guide/code' },
              ],
            },
            {
              text: 'Models & Providers',
              items: [
                { text: 'Models, Compute & Routing', link: '/guide/models' },
                { text: 'Accounts & Rotation', link: '/guide/accounts' },
                { text: 'OpenAI-Compatible & Local', link: '/guide/openai-local' },
              ],
            },
            {
              text: 'Tools & Automation',
              items: [
                { text: 'Connectors (MCP)', link: '/guide/connectors' },
                { text: 'Skills, Subagents & Presets', link: '/guide/library' },
                { text: 'Projects & Instructions', link: '/guide/projects' },
                { text: 'Hooks & Permission Rules', link: '/guide/hooks-permissions' },
                { text: 'Remote Core & Spaces', link: '/guide/remote-and-spaces' },
              ],
            },
            {
              text: 'Desktop & Reference',
              items: [
                { text: 'Quick Entry, Tray & Shortcuts', link: '/guide/desktop-shortcuts' },
                { text: 'Settings Reference', link: '/guide/settings-reference' },
                { text: 'Privacy & Data Locations', link: '/guide/privacy-and-data' },
                { text: 'Troubleshooting & FAQ', link: '/guide/troubleshooting' },
              ],
            },
          ],
          '/architecture/': [
            {
              text: 'Architecture',
              items: [
                { text: 'Process Model & Lifecycle', link: '/architecture/overview' },
                { text: 'RPC Protocol Reference', link: '/architecture/protocol' },
                { text: 'Security Model', link: '/architecture/security' },
                { text: 'Vendored Core & Provenance', link: '/architecture/provenance' },
              ],
            },
            {
              text: 'Development',
              items: [
                { text: 'Developer Guide', link: '/dev/development' },
                { text: 'Architecture Notes', link: '/dev/ARCHITECTURE' },
                { text: 'Releasing', link: '/dev/RELEASING' },
              ],
            },
          ],
          '/dev/': [
            {
              text: 'Development',
              items: [
                { text: 'Developer Guide', link: '/dev/development' },
                { text: 'Architecture Notes', link: '/dev/ARCHITECTURE' },
                { text: 'Releasing', link: '/dev/RELEASING' },
              ],
            },
            {
              text: 'Architecture',
              items: [
                { text: 'Process Model & Lifecycle', link: '/architecture/overview' },
                { text: 'RPC Protocol Reference', link: '/architecture/protocol' },
                { text: 'Security Model', link: '/architecture/security' },
                { text: 'Vendored Core & Provenance', link: '/architecture/provenance' },
              ],
            },
          ],
        },
        editLink: {
          pattern: `${REPO_URL}/edit/main/docs/:path`,
          text: 'Edit this page on GitHub',
        },
        lastUpdated: {
          text: 'Updated at',
        },
        footer: {
          message: 'Released under the MIT License. Powered by the vendored PerplexiCode Kilo core.',
          copyright: 'Copyright © 2026 Andrei Rubanov (MRX7999)',
        },
      },
    },

    ru: {
      label: 'Русский',
      lang: 'ru-RU',
      link: '/ru/',
      title: 'PerplexiCode Desktop',
      description:
        'Нативное настольное приложение-агент (Chat, Cowork, Code) для macOS, Windows и Linux на базе подписки Perplexity и ядра PerplexiCode Kilo.',
      themeConfig: {
        nav: [
          { text: 'Руководство', link: '/ru/guide/introduction', activeMatch: '^/ru/guide/' },
          { text: 'Установка', link: '/ru/guide/install' },
          { text: 'Архитектура', link: '/ru/architecture/overview', activeMatch: '^/ru/architecture/' },
          { text: 'Протокол', link: '/ru/architecture/protocol' },
          { text: 'Разработка', link: '/ru/dev/development', activeMatch: '^/ru/dev/' },
        ],
        sidebar: {
          '/ru/guide/': [
            {
              text: 'Начало работы',
              items: [
                { text: 'Введение', link: '/ru/guide/introduction' },
                { text: 'Установка', link: '/ru/guide/install' },
                { text: 'Быстрый старт', link: '/ru/guide/quick-start' },
              ],
            },
            {
              text: 'Рабочие пространства',
              items: [
                { text: 'Chat', link: '/ru/guide/chat' },
                { text: 'Cowork', link: '/ru/guide/cowork' },
                { text: 'Code', link: '/ru/guide/code' },
              ],
            },
            {
              text: 'Модели и провайдеры',
              items: [
                { text: 'Модели, вычисления и маршрутизация', link: '/ru/guide/models' },
                { text: 'Аккаунты и ротация', link: '/ru/guide/accounts' },
                { text: 'OpenAI-совместимые и локальные модели', link: '/ru/guide/openai-local' },
              ],
            },
            {
              text: 'Инструменты и автоматизация',
              items: [
                { text: 'Коннекторы (MCP)', link: '/ru/guide/connectors' },
                { text: 'Навыки, субагенты и пресеты', link: '/ru/guide/library' },
                { text: 'Проекты и инструкции', link: '/ru/guide/projects' },
                { text: 'Хуки и правила разрешений', link: '/ru/guide/hooks-permissions' },
                { text: 'Удалённое ядро и Spaces', link: '/ru/guide/remote-and-spaces' },
              ],
            },
            {
              text: 'Система и справочник',
              items: [
                { text: 'Быстрый ввод, трей и горячие клавиши', link: '/ru/guide/desktop-shortcuts' },
                { text: 'Справочник настроек', link: '/ru/guide/settings-reference' },
                { text: 'Приватность и хранение данных', link: '/ru/guide/privacy-and-data' },
                { text: 'Диагностика и FAQ', link: '/ru/guide/troubleshooting' },
              ],
            },
          ],
          '/ru/architecture/': [
            {
              text: 'Архитектура',
              items: [
                { text: 'Процессная модель и жизненный цикл', link: '/ru/architecture/overview' },
                { text: 'Справочник RPC-протокола', link: '/ru/architecture/protocol' },
                { text: 'Модель безопасности', link: '/ru/architecture/security' },
                { text: 'Вендорное ядро и происхождение', link: '/ru/architecture/provenance' },
              ],
            },
            {
              text: 'Разработка',
              items: [
                { text: 'Руководство разработчика', link: '/ru/dev/development' },
                { text: 'Релизный процесс', link: '/ru/dev/releasing' },
              ],
            },
          ],
          '/ru/dev/': [
            {
              text: 'Разработка',
              items: [
                { text: 'Руководство разработчика', link: '/ru/dev/development' },
                { text: 'Релизный процесс', link: '/ru/dev/releasing' },
              ],
            },
            {
              text: 'Архитектура',
              items: [
                { text: 'Процессная модель и жизненный цикл', link: '/ru/architecture/overview' },
                { text: 'Справочник RPC-протокола', link: '/ru/architecture/protocol' },
                { text: 'Модель безопасности', link: '/ru/architecture/security' },
                { text: 'Вендорное ядро и происхождение', link: '/ru/architecture/provenance' },
              ],
            },
          ],
        },
        editLink: {
          pattern: `${REPO_URL}/edit/main/docs/:path`,
          text: 'Редактировать эту страницу на GitHub',
        },
        lastUpdated: {
          text: 'Обновлено',
        },
        docFooter: {
          prev: 'Предыдущая страница',
          next: 'Следующая страница',
        },
        outline: {
          label: 'На этой странице',
        },
        returnToTopLabel: 'Наверх',
        sidebarMenuLabel: 'Меню',
        darkModeSwitchLabel: 'Оформление',
        lightModeSwitchTitle: 'Переключить на светлую тему',
        darkModeSwitchTitle: 'Переключить на тёмную тему',
        notFound: {
          title: 'СТРАНИЦА НЕ НАЙДЕНА',
          quote: 'Запрошенная страница не существует или была перемещена.',
          linkLabel: 'На главную',
          linkText: 'Вернуться на главную',
        },
        footer: {
          message: 'Распространяется под лицензией MIT. На базе вендорного ядра PerplexiCode Kilo.',
          copyright: 'Copyright © 2026 Andrei Rubanov (MRX7999)',
        },
      },
    },
  },
});
