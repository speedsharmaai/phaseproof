type Listening = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
type Seen = (entries: { isIntersecting: boolean }[]) => void;

export type World = {
  still: Listening & { matches: boolean };
  page: Listening & { hidden: boolean };
  Observer: new (seen: Seen, options: { rootMargin: string }) => { observe(target: Element): void; disconnect(): void };
};

// Decides when the story runs: it is wanted, on screen, and in a tab that is shown.
export function createControls(player: { start(): void; halt(): void }, show: (now: { wanted: boolean; running: boolean }) => void) {
  const now = { wanted: false, onScreen: false, tabShown: true };
  const set = (change: Partial<typeof now>) => {
    Object.assign(now, change);
    const running = now.wanted && now.onScreen && now.tabShown;
    if (running) player.start();
    else player.halt();
    show({ wanted: now.wanted, running });
  };

  const watch = ({ still, page, Observer }: World, section: Element) => {
    const onStill = () => set({ wanted: !still.matches });
    const onTab = () => set({ tabShown: !page.hidden });
    // Counted from well inside the screen, so the story starts when the drawing is there to see.
    const observer = new Observer((entries) => set({ onScreen: entries.at(-1)!.isIntersecting }), { rootMargin: '0px 0px -30% 0px' });
    observer.observe(section);
    still.addEventListener('change', onStill);
    page.addEventListener('visibilitychange', onTab);
    onStill();
    onTab();
    return () => {
      player.halt();
      observer.disconnect();
      still.removeEventListener('change', onStill);
      page.removeEventListener('visibilitychange', onTab);
    };
  };

  return { watch, toggle: () => set({ wanted: !now.wanted }) };
}
