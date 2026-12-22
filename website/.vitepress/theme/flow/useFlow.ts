import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import { createPlayer } from './player';
import { frames, type Frame } from './story';

const FRAMES = frames();

export function useFlow(section: Ref<Element | null>) {
  const mounted = ref(false);
  const wanted = ref(false);
  const onScreen = ref(false);
  const tabShown = ref(true);
  const frame = ref<Frame | null>(null);
  const step = ref(0);
  const running = computed(() => wanted.value && onScreen.value && tabShown.value);
  const player = createPlayer(
    FRAMES.map((f) => f.ms),
    (index) => {
      step.value = index;
      frame.value = FRAMES[index]!;
    },
  );
  watch(running, (run) => (run ? player.start() : player.halt()));

  const cleanups: (() => void)[] = [];
  onMounted(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onStill = () => (wanted.value = !still.matches);
    const onTab = () => (tabShown.value = !document.hidden);
    // Counted from well inside the screen, so the story starts when the drawing is there to see.
    const observer = new IntersectionObserver(([entry]) => (onScreen.value = entry!.isIntersecting), { rootMargin: '0px 0px -30% 0px' });
    observer.observe(section.value!);
    still.addEventListener('change', onStill);
    document.addEventListener('visibilitychange', onTab);
    cleanups.push(
      () => observer.disconnect(),
      () => still.removeEventListener('change', onStill),
      () => document.removeEventListener('visibilitychange', onTab),
    );
    onStill();
    onTab();
    mounted.value = true;
  });
  onUnmounted(() => {
    player.halt();
    for (const cleanup of cleanups) cleanup();
  });

  const toggle = () => (wanted.value = !wanted.value);
  return { mounted, wanted, running, frame, step, toggle };
}
