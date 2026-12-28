<script setup lang="ts">
import { ref, computed } from 'vue';

const props = withDefaults(
  defineProps<{
    lang?: 'en' | 'ru';
  }>(),
  { lang: 'en' }
);

type OsKey = 'macos' | 'windows' | 'linux' | 'source';
const active = ref<OsKey>('macos');
const copied = ref(false);

const tabs = computed(() =>
  props.lang === 'ru'
    ? [
        { id: 'macos' as const, label: 'macOS' },
        { id: 'windows' as const, label: 'Windows (PowerShell)' },
        { id: 'linux' as const, label: 'Linux' },
        { id: 'source' as const, label: 'Из исходников' },
      ]
    : [
        { id: 'macos' as const, label: 'macOS' },
        { id: 'windows' as const, label: 'Windows (PowerShell)' },
        { id: 'linux' as const, label: 'Linux' },
        { id: 'source' as const, label: 'From Source' },
      ]
);

const commands: Record<OsKey, string> = {
  macos:
    'curl -fsSL https://raw.githubusercontent.com/MRX7999/PerplexiCode-Desktop/main/scripts/install.sh | bash',
  windows:
    'irm https://raw.githubusercontent.com/MRX7999/PerplexiCode-Desktop/main/scripts/install.ps1 | iex',
  linux:
    'curl -fsSL https://raw.githubusercontent.com/MRX7999/PerplexiCode-Desktop/main/scripts/install.sh | bash',
  source: `git clone https://github.com/MRX7999/PerplexiCode-Desktop.git
cd PerplexiCode-Desktop
bash scripts/dev-setup.sh
bash scripts/npm-install-locked.sh
npm run build:all`,
};

const notes = computed(() => {
  if (props.lang === 'ru') {
    return {
      macos:
        'Загружает PerplexiCode-Desktop-macos-arm64.dmg (или x64), проверяет SHA-256 и устанавливает в /Applications. Поддерживает флаги --version, --dry-run, --uninstall.',
      windows:
        'Загружает PerplexiCode-Desktop-windows-x64-setup.exe, проверяет SHA-256 и запускает установщик. Поддерживает -Version, -DryRun, -Uninstall.',
      linux:
        'Загружает PerplexiCode-Desktop-linux-x64.deb (Debian/Ubuntu) или .AppImage, проверяет SHA-256. Поддерживает --version, --dry-run, --uninstall.',
      source: 'Требуется Node ^22.22.2 || ^24.15.0 || >=26 (рекомендуется 24.24.0) и Rust (rustup stable). Конечным пользователям Node не нужен — он встроен в приложение.',
    };
  }
  return {
    macos:
      'Downloads PerplexiCode-Desktop-macos-arm64.dmg (or x64), verifies SHA-256, and installs to /Applications. Supports --version, --dry-run, --uninstall.',
    windows:
      'Downloads PerplexiCode-Desktop-windows-x64-setup.exe, verifies SHA-256, and launches the installer. Supports -Version, -DryRun, -Uninstall.',
    linux:
      'Downloads PerplexiCode-Desktop-linux-x64.deb (Debian/Ubuntu) or .AppImage and verifies SHA-256. Supports --version, --dry-run, --uninstall.',
    source: 'Requires Node ^22.22.2 || ^24.15.0 || >=26 (24.24.0 recommended) and Rust (rustup stable). End users do not need Node installed — it is bundled with the app.',
  };
});

async function copyCmd() {
  try {
    await navigator.clipboard.writeText(commands[active.value]);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch {
    /* clipboard unavailable */
  }
}
</script>

<template>
  <div class="pc-install-tabs">
    <div class="pc-install-header">
      <div class="pc-install-bar" role="tablist">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="active === tab.id"
          :class="['pc-install-tab', { 'is-active': active === tab.id }]"
          @click="active = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>
      <button type="button" class="pc-install-copy" @click="copyCmd">
        {{ copied ? (lang === 'ru' ? 'Скопировано' : 'Copied') : (lang === 'ru' ? 'Копировать' : 'Copy') }}
      </button>
    </div>
    <div class="pc-install-body">
      <pre class="pc-install-pre"><code>{{ commands[active] }}</code></pre>
    </div>
    <p class="pc-install-note">{{ notes[active] }}</p>
  </div>
</template>

<style scoped>
.pc-install-tabs {
  border-radius: 14px;
  border: 1px solid var(--pc-matte-border);
  background: var(--pc-matte-card);
  overflow: hidden;
  margin: 16px 0 24px;
}

.pc-install-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--pc-matte-border);
  background: var(--vp-c-bg-alt);
}

.pc-install-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.pc-install-tab {
  border: none;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 13px;
  font-weight: 500;
  padding: 6px 12px;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.pc-install-tab:hover {
  color: var(--vp-c-text-1);
}

.pc-install-tab.is-active {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-weight: 600;
}

.pc-install-body {
  padding: 16px 18px;
  background: var(--pc-matte-code);
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

.pc-install-pre {
  margin: 0;
  font-family: var(--vp-font-family-mono);
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--vp-c-text-1);
  white-space: pre;
}

.pc-install-copy {
  flex-shrink: 0;
  margin-left: auto;
  border: 1px solid var(--pc-matte-border);
  background: var(--pc-matte-card);
  color: var(--vp-c-text-1);
  font-size: 12px;
  font-weight: 500;
  padding: 5px 11px;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 140ms ease, color 140ms ease;
}

.pc-install-copy:hover {
  border-color: var(--vp-c-brand-2);
}

.pc-install-note {
  margin: 0;
  padding: 10px 18px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--vp-c-text-2);
  border-top: 1px solid var(--pc-matte-border);
}
</style>
