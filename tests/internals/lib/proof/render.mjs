import { htmlOf, markup } from '../../../../src/proof/page/markup.ts';

export { render } from '../../../../src/proof/page/render.ts';
export const esc = (value) => htmlOf(markup`${value}`);
