// Walks a list of durations round and round. Halting keeps the place, and the time left on it.
export function createPlayer(durations: readonly number[], show: (index: number) => void) {
  const at: { index: number; left: number; since: number; timer?: ReturnType<typeof setTimeout> } = { index: 0, left: durations[0]!, since: 0 };
  const wait = () => {
    at.since = Date.now();
    at.timer = setTimeout(() => {
      at.index = (at.index + 1) % durations.length;
      at.left = durations[at.index]!;
      show(at.index);
      wait();
    }, at.left);
  };
  const halt = () => {
    if (at.timer === undefined) return;
    clearTimeout(at.timer);
    at.timer = undefined;
    at.left = Math.max(0, at.left - (Date.now() - at.since));
  };
  const start = () => {
    if (at.timer !== undefined) return;
    show(at.index);
    wait();
  };
  return { start, halt };
}
