import DefaultTheme from 'vitepress/theme';
import type { Theme } from 'vitepress';
import InstallTabs from './components/InstallTabs.vue';
import './custom.css';

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('InstallTabs', InstallTabs);
  },
} satisfies Theme;
