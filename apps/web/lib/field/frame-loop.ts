/**
 * A requestAnimationFrame loop that runs only while there is motion
 * (Task 034g). Ported by copy from experiment/magnetic-field at 722c201
 * (experiments/magnetic-field/field/frame-loop.ts), unchanged.
 */
type Clock = {
  request: (callback: FrameRequestCallback) => number;
  cancel: (id: number) => void;
  now: () => number;
};

export function createFrameLoop(
  clock: Clock,
  update: (elapsed: number) => boolean,
  onActive: (active: boolean) => void,
) {
  let request: number | null = null;
  let previous = 0;
  let enabled = true;

  function tick(time: number) {
    request = null;
    if (!enabled) return;
    const elapsed = time - previous;
    previous = time;
    if (update(elapsed)) {
      request = clock.request(tick);
    } else {
      onActive(false);
    }
  }

  return {
    wake() {
      if (!enabled || request !== null) return;
      previous = clock.now();
      onActive(true);
      request = clock.request(tick);
    },
    stop() {
      if (request !== null) clock.cancel(request);
      request = null;
      onActive(false);
    },
    set enabled(value: boolean) {
      enabled = value;
      if (!value) this.stop();
    },
  };
}
