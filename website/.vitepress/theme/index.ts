import '@fontsource/fraunces/latin-600.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-600.css';

import { h } from 'vue';
import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme-without-fonts';

import DocsFoot from './components/DocsFoot.vue';
import HomeFlow from './components/HomeFlow.vue';
import HomeFooter from './components/HomeFooter.vue';
import HomeHero from './components/HomeHero.vue';
import HomeLimits from './components/HomeLimits.vue';
import HomeProof from './components/HomeProof.vue';
import HomeStart from './components/HomeStart.vue';
import HomeThree from './components/HomeThree.vue';
import HomeTools from './components/HomeTools.vue';
import NotFound from './components/NotFound.vue';

// Loaded after the default theme so these values replace its own.
import './custom.css';
import './nav.css';
import './landing.css';
import './docs/page.css';
import './docs/code.css';
import './docs/table.css';
import './docs/top-bar.css';
import './docs/sidebar.css';
import './docs/outline.css';
import './docs/local-bar.css';
import './docs/page-end.css';
import './docs/search.css';

const HOME = { HomeFlow, HomeFooter, HomeHero, HomeLimits, HomeProof, HomeStart, HomeThree, HomeTools };

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, { 'not-found': () => h(NotFound), 'doc-after': () => h(DocsFoot) }),
  enhanceApp: ({ app }) => {
    for (const [name, component] of Object.entries(HOME)) app.component(name, component);
  },
} satisfies Theme;
