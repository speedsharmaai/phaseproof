export type CopyState = 'idle' | 'copied' | 'failed';

export function createCopier(write: (text: string) => Promise<void>, show: (state: CopyState) => void, wait = 2000) {
  const pending: { timer?: ReturnType<typeof setTimeout> } = {};
  const stop = () => clearTimeout(pending.timer);
  const copy = async (text: string) => {
    stop();
    try {
      await write(text);
    } catch {
      show('failed');
      return;
    }
    stop();
    show('copied');
    pending.timer = setTimeout(() => show('idle'), wait);
  };
  return { copy, stop };
}
