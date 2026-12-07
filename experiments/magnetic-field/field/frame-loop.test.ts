import { expect, it, vi } from "vitest";
import { createFrameLoop } from "./frame-loop";

it("schedules one frame, stops at rest and cancels while suspended or disposed", () => {
  let now = 0;
  let nextId = 0;
  const queue = new Map<number, FrameRequestCallback>();
  const clock = {
    now: () => now,
    request: (callback: FrameRequestCallback) => {
      queue.set(++nextId, callback);
      return nextId;
    },
    cancel: (id: number) => {
      queue.delete(id);
    },
  };
  const update = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
  const active = vi.fn();
  const driver = createFrameLoop(clock, update, active);
  function tick() {
    now += 16;
    const [id, callback] = [...queue][0];
    queue.delete(id);
    callback(now);
  }

  driver.wake();
  driver.wake();
  expect(queue.size).toBe(1);
  tick();
  expect(queue.size).toBe(1);
  tick();
  expect(queue.size).toBe(0);
  expect(update.mock.calls).toEqual([[16], [16]]);
  expect(active).toHaveBeenLastCalledWith(false);

  driver.wake();
  driver.enabled = false;
  driver.wake();
  expect(queue.size).toBe(0);
  driver.enabled = true;
  driver.wake();
  expect(queue.size).toBe(1);
  driver.stop();
  expect(queue.size).toBe(0);
  expect(update).toHaveBeenCalledTimes(2);
});
