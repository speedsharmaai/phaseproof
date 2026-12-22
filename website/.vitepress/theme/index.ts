import '@fontsource/fraunces/latin-600.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/jetbrains-mono/latin-400.css';

import { h } from 'vue';
import { withBase, type Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme-without-fonts';

// Loaded after the default theme so these values replace its own.
import './custom.css';

const link = (href: string, text: string) => h('a', { href: withBase(href) }, text);

const notFound = () =>
  h('div', { class: 'not-found' }, [
    h('h1', 'This page does not exist'),
    h('p', 'The address may be mistyped, or the page may have moved.'),
    h('p', [link('/', 'Home'), ' · ', link('/guide/start-a-project', 'Start a project'), ' · ', link('/guide/what-the-gate-cannot-stop', 'What the gate cannot stop')]),
  ]);

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, { 'not-found': notFound }),
} satisfies Theme;
