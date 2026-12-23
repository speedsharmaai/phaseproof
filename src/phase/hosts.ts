// The tools a project can be set up for, and where each keeps its project hook config. `at` is
// the path to the object that maps event names to lists.
export const HOST_NAMES = ['codex', 'copilot', 'gemini', 'antigravity'] as const;

export const HOST_PLACES = {
  codex: { path: '.codex/hooks.json', at: ['hooks'], event: 'PreToolUse' },
  copilot: {
    path: '.github/hooks/phaseproof.json',
    at: ['hooks'],
    base: { version: 1 },
    event: 'preToolUse',
  },
  gemini: { path: '.gemini/settings.json', at: ['hooks'], event: 'BeforeTool' },
  antigravity: { path: '.agents/hooks.json', at: ['phaseproof'], event: 'PreToolUse' },
} as const;
