export type CopyState = 'idle' | 'copied' | 'failed';

// What the button and the status line say in each state.
export const copyWords = (state: CopyState, label: string) => ({
  button: state === 'copied' ? 'Copied' : 'Copy',
  name: state === 'copied' ? `Copied: ${label}` : `Copy ${label}`,
  status: { idle: '', copied: 'Copied to the clipboard.', failed: 'Copying did not work. Select the text and copy it by hand.' }[state],
});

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
