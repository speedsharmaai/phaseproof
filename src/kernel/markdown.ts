const stripComments = (text: string): string => text.replace(/<!--[\s\S]*?(-->|$)/g, '');

// Up to 2^reach passes, stopping early when nothing changes any more.
const strip = (text: string, reach: number): string => {
  if (reach === 0) return stripComments(text);
  const half = strip(text, reach - 1);
  return half === text ? half : strip(half, reach - 1);
};

// Characters read over all passes. A file made to need more keeps the comments still in it: the hook
// has to answer before its time is up.
const MAX_READ = 50_000_000;

// Removing one comment can join two halves into another, so it repeats. The reach doubles each
// time, which keeps the stack shallow however deeply a file nests them.
const stripUntilStable = (text: string, reach: number): string => {
  const next = strip(text, reach);
  const isEnough = next === text || 2 ** reach * text.length > MAX_READ;
  return isEnough ? next : stripUntilStable(next, reach + 1);
};

// What a reader of the rendered page sees: no code blocks and no comments.
export const visibleText = (markdown: string): string =>
  stripUntilStable(markdown.replace(/\r/g, '').replace(/```[\s\S]*?(```|$)/g, ''), 0);
