import { onMounted, onUnmounted, ref, type Ref } from 'vue';
import { createControls } from './controls';
import { createPlayer } from './player';
import { frames, type Frame } from './story';

const FRAMES = frames();

export function useFlow(section: Ref<Element | null>) {
  const mounted = ref(false);
  const wanted = ref(false);
  const running = ref(false);
  const frame = ref<Frame | null>(null);
  const step = ref(0);
  const player = createPlayer(
    FRAMES.map((f) => f.ms),
    (index) => {
      step.value = index;
      frame.value = FRAMES[index]!;
    },
  );
  const controls = createControls(player, (now) => {
    wanted.value = now.wanted;
    running.value = now.running;
  });

  const cleanups: (() => void)[] = [];
  onMounted(() => {
    const world = { still: window.matchMedia('(prefers-reduced-motion: reduce)'), page: document, Observer: IntersectionObserver };
    cleanups.push(controls.watch(world, section.value!));
    mounted.value = true;
  });
  onUnmounted(() => cleanups.forEach((cleanup) => cleanup()));

  return { mounted, wanted, running, frame, step, toggle: controls.toggle };
}
