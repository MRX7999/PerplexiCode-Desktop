# Attribution & Third-Party Notices

**PerplexiCode Desktop** is released under the **MIT License**.

Copyright (c) 2026 Andrei Rubanov (MRX7999)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

---

## Upstream Core & Inspirations

### PerplexiCode Kilo (`core/upstream/`)

- **Repository:** https://github.com/MRX7999/PerplexiCode-Kilo
- **License:** MIT (`core/upstream/LICENSE`)
- **Copyright:** Copyright (c) 2026 yuki-20; Copyright (c) 2026 MRX7999
- **Usage:** Headless TypeScript agent core vendored byte for byte (v4.6.0, commit `daadd62cf8475f8bae443240066dc33e63528e38`), verified by SHA-256 via `core/UPSTREAM.json`.

### PerKilo (`diilka/PerKilo`)

- **Repository:** https://github.com/diilka/PerKilo
- **License:** MIT
- **Usage:** Inspiration for the **Obsidian & Opal Liquid Glass** visual language (`app/src/styles/tokens.css`), desktop UX ideas, and security-boundary design concepts (isolated sign-in, keychain-backed secrets, strict WebView isolation).

---

## Major Third-Party Dependencies

| Project                                                                                                                                                          | License                                   | Role                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------ |
| [Tauri 2](https://tauri.app/) & Tauri plugins                                                                                                                    | Apache-2.0 / MIT                          | Native desktop shell, WebView host, tray, shortcuts, deep links, updater |
| [keyring-rs](https://github.com/hwchen/keyring-rs)                                                                                                               | MIT / Apache-2.0                          | Cross-platform OS keychain access (macOS, Windows, Linux Secret Service) |
| [Tokio](https://tokio.rs/) & [serde_json](https://github.com/serde-rs/json)                                                                                      | MIT / Apache-2.0                          | Async runtime and JSON serialization in the Rust shell                   |
| [Node.js](https://nodejs.org/) (bundled v24.24.0)                                                                                                                | MIT                                       | Sidecar JavaScript runtime                                               |
| [React 19](https://react.dev/) & [Vite](https://vite.dev/)                                                                                                       | MIT                                       | Desktop UI framework and build tool                                      |
| [Tailwind CSS 4](https://tailwindcss.com/)                                                                                                                       | MIT                                       | Utility CSS framework                                                    |
| [Radix UI](https://www.radix-ui.com/) & [cmdk](https://cmdk.paco.me/)                                                                                            | MIT                                       | Accessible dialogs, menus, popovers, tabs, and command palette           |
| [CodeMirror 6](https://codemirror.net/)                                                                                                                          | MIT                                       | Code editor and unified diff viewer                                      |
| [lucide-react](https://lucide.dev/)                                                                                                                              | ISC                                       | Vector icon set                                                          |
| [Zustand](https://zustand-demo.pmnd.rs/)                                                                                                                         | MIT                                       | Client state management                                                  |
| [marked](https://marked.js.org/), [DOMPurify](https://github.com/cure53/DOMPurify), [highlight.js](https://highlightjs.org/), [Mermaid](https://mermaid.js.org/) | MIT / Apache-2.0 / MPL-2.0 / BSD-3-Clause | Markdown rendering, HTML sanitization, syntax highlighting, diagrams     |
| [esbuild](https://esbuild.github.io/) & [ws](https://github.com/websockets/ws)                                                                                   | MIT                                       | Sidecar bundler and dev WebSocket transport                              |
| [VitePress](https://vitepress.dev/)                                                                                                                              | MIT                                       | Documentation site generator                                             |
