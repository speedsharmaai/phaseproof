export type Who = 'Builder' | 'Checks' | 'You';

export const BOXES = {
  plan: { name: 'Plan', note: 'scope, tasks', who: 'Builder', x: 104, y: 204 },
  'plan-review': { name: 'Plan review', note: 'must pass', who: 'Checks', x: 240, y: 344 },
  approve: { name: 'Approve', note: 'only you can', who: 'You', x: 390, y: 64 },
  build: { name: 'Build', note: 'with tests', who: 'Builder', x: 540, y: 204 },
  proof: { name: 'Proof', note: 'if planned', who: 'Checks', x: 540, y: 344 },
  review: { name: 'Review', note: 'reads the diff', who: 'Checks', x: 744, y: 344 },
  gate: { name: 'Gate', note: 'runs tests', who: 'Checks', x: 948, y: 344 },
  live: { name: 'Go live', note: 'you say when', who: 'You', x: 1098, y: 64 },
} as const satisfies Record<string, { name: string; note: string; who: Who; x: number; y: number }>;

export const LINES = {
  'to-plan-review': { path: 'M230 254H303V334', tip: 'M303 343l-5-9h10z', tone: 'muted' },
  'to-approve': { path: 'M366 394H453V174', tip: 'M453 165l-5 9h10z', tone: 'muted' },
  'to-build': { path: 'M516 114H603V194', tip: 'M603 203l-5-9h10z', tone: 'accent' },
  'to-proof': { path: 'M603 304V334', tip: 'M603 343l-5-9h10z', tone: 'muted' },
  'to-review': { path: 'M666 394H734', tip: 'M743 394l-9-5v10z', tone: 'muted' },
  pass: { path: 'M870 394H938', tip: 'M947 394l-9-5v10z', tone: 'accent' },
  fail: { path: 'M807 344V254H676', tip: 'M667 254l9-5v10z', tone: 'warn' },
  'to-live': { path: 'M1074 394H1161V174', tip: 'M1161 165l-5 9h10z', tone: 'accent' },
} as const;

export type BoxId = keyof typeof BOXES;
export type LineId = keyof typeof LINES;

// One round: each box, and the line taken to reach it.
const ROUND: readonly (readonly [BoxId, LineId | null])[] = [
  ['plan', null],
  ['plan-review', 'to-plan-review'],
  ['approve', 'to-approve'],
  ['build', 'to-build'],
  ['proof', 'to-proof'],
  ['review', 'to-review'],
  ['build', 'fail'],
  ['proof', 'to-proof'],
  ['review', 'to-review'],
  ['gate', 'pass'],
  ['live', 'to-live'],
];

export const TRAVEL_MS = 500;
const STAY_MS = 650;
const OWNER_MS = 1100;
export const REST_MS = 3000;

// What the drawing shows for one stretch of time. No box means the rest between rounds.
export type Frame = { box: BoxId | null; line: LineId | null; ms: number; opened: boolean };

export function frames(): Frame[] {
  const approved = ROUND.findIndex(([box]) => box === 'approve');
  const round = ROUND.flatMap(([box, line], at): Frame[] => {
    const stay = { box, line: null, ms: BOXES[box].who === 'You' ? OWNER_MS : STAY_MS, opened: at >= approved };
    // The box just left stays marked while the dot is on its way.
    return line ? [{ box: ROUND[at - 1]![0], line, ms: TRAVEL_MS, opened: at > approved }, stay] : [stay];
  });
  return [...round, { box: null, line: null, ms: REST_MS, opened: false }];
}

// How the two zones look: untouched at rest, and after the approval the other way round from before it.
export function zones(frame: Frame | null) {
  if (!frame?.box) return { locked: '', open: '', unlocked: true };
  return frame.opened ? { locked: 'quiet', open: 'strong', unlocked: true } : { locked: 'strong', open: '', unlocked: false };
}
