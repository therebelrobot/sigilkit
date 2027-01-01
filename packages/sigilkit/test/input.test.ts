import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";
import { GamepadController, inputMode, setInputMode, startKeyboard, type PadSnapshot } from "../src/input/index";

const game = defineGame({
  title: "t",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 10 } },
  rooms: {
    r: {
      id: "r",
      projection: "isometric",
      directions: 8,
      tile: { width: 32, height: 16 },
      walkmap: [".....", ".....", ".....", ".....", "....."],
      entries: { mid: { at: { x: 2, y: 2 } } },
      hotspots: [
        { id: "near", name: "lamp", shape: { rect: [140, 30, 20, 20] }, standAt: { x: 2, y: 1 }, verbs: { look: async ({ world }) => world.setFlag("looked", true) } },
        { id: "far", name: "door", shape: { rect: [0, 0, 4, 4] }, standAt: { x: 0, y: 4 }, verbs: {} },
      ],
    },
  },
});

const pad = (buttons: PadSnapshot["buttons"] = {}, axes = [0, 0, 0, 0]): PadSnapshot => ({ id: "test", buttons, axes });

async function frames(world: World, ctl: GamepadController, snap: PadSnapshot, n: number) {
  for (let i = 0; i < n; i++) {
    world.update(16);
    ctl.frame(snap, 16);
    await Promise.resolve();
    await Promise.resolve();
  }
}

describe("GamepadController", () => {
  it("walks with the stick in screen space and auto-focuses the nearest target", async () => {
    const w = new World(game);
    w.start();
    const ctl = new GamepadController(w);
    await frames(w, ctl, pad({}, [0, -1, 0, 0]), 8);
    expect(w.tileOf("hero")).toEqual({ x: 1, y: 1 });
    await frames(w, ctl, pad(), 2);
    expect(w.ui.get().focus).toBe("near");
  });

  it("keeps focus cleared after cancel until the player moves again", async () => {
    const w = new World(game);
    w.start();
    const ctl = new GamepadController(w);
    await frames(w, ctl, pad(), 1);
    expect(w.ui.get().focus).toBe("near");

    await frames(w, ctl, pad({ b: 1 }), 1);
    expect(w.ui.get().focus).toBeNull();

    await frames(w, ctl, pad(), 4);
    expect(w.ui.get().focus).toBeNull();

    await frames(w, ctl, pad({}, [0, -1, 0, 0]), 8);
    expect(w.ui.get().focus).not.toBeNull();
  });

  it("clears manually cycled focus when the player switches to a pointer", async () => {
    const w = new World(game);
    w.start();
    const ctl = new GamepadController(w);
    await frames(w, ctl, pad(), 1);
    expect(w.ui.get().focus).toBe("near");

    await frames(w, ctl, pad({ rb: 1 }), 1);
    await frames(w, ctl, pad(), 1);
    expect(w.ui.get().focus).toBe("far");

    setInputMode("pointer");
    try {
      await frames(w, ctl, pad(), 1);
      expect(w.ui.get().focus).toBeNull();
    } finally {
      setInputMode("gamepad");
    }

    await frames(w, ctl, pad(), 1);
    expect(w.ui.get().focus).toBe("near");
  });

  it("A acts on focus, X looks, and game hooks can consume buttons", async () => {
    const w = new World(game);
    w.start();
    const seen: string[] = [];
    const ctl = new GamepadController(w, {
      onButton: (e) => {
        if (e.button === "lt") {
          seen.push(`lt:${e.pressed}`);
          return true;
        }
      },
    });
    await frames(w, ctl, pad(), 1);
    await frames(w, ctl, pad({ x: 1 }), 1);
    await frames(w, ctl, pad(), 120);
    expect(w.flag("looked")).toBe(true);
    await frames(w, ctl, pad({ lt: 1 }), 1);
    await frames(w, ctl, pad(), 1);
    expect(seen).toEqual(["lt:true", "lt:false"]);
  });

  it("navigates and confirms choices", async () => {
    const w = new World(game);
    w.start();
    const ctl = new GamepadController(w);
    const picked = w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }]);
    await frames(w, ctl, pad({ down: 1 }), 1);
    await frames(w, ctl, pad(), 1);
    await frames(w, ctl, pad({ a: 1 }), 1);
    expect(await picked).toBe(1);
  });

  it("announces the old pad when the first connected pad changes between frames", () => {
    const w = new World(game);
    w.start();
    const ctl = new GamepadController(w);
    const seen: string[] = [];
    ctl.events.on("connected", (e) => seen.push(`connected:${e.id}`));
    ctl.events.on("disconnected", (e) => seen.push(`disconnected:${e.id}`));
    ctl.events.on("button", (e) => seen.push(`button:${e.button}:${e.pressed}`));

    ctl.frame({ id: "A", buttons: { a: 1 }, axes: [0, 0, 0, 0] }, 16);
    ctl.frame({ id: "B", buttons: {}, axes: [0, 0, 0, 0] }, 16);

    expect(seen).toEqual(["connected:A", "button:a:true", "disconnected:A", "connected:B"]);
  });

  it("does not duplicate the disconnected event when a swap goes through a null frame", () => {
    const w = new World(game);
    w.start();
    const ctl = new GamepadController(w);
    const seen: string[] = [];
    ctl.events.on("connected", (e) => seen.push(`connected:${e.id}`));
    ctl.events.on("disconnected", (e) => seen.push(`disconnected:${e.id}`));

    ctl.frame({ id: "A", buttons: { a: 1 }, axes: [0, 0, 0, 0] }, 16);
    ctl.frame(null, 16);
    ctl.frame({ id: "B", buttons: {}, axes: [0, 0, 0, 0] }, 16);

    expect(seen).toEqual(["connected:A", "disconnected:A", "connected:B"]);
  });

  it("emits only connected on first connect and nothing on an idle null frame", () => {
    const w = new World(game);
    w.start();
    const ctl = new GamepadController(w);
    const seen: string[] = [];
    ctl.events.on("connected", (e) => seen.push(`connected:${e.id}`));
    ctl.events.on("disconnected", (e) => seen.push(`disconnected:${e.id}`));

    ctl.frame(null, 16);
    ctl.frame({ id: "A", buttons: {}, axes: [0, 0, 0, 0] }, 16);
    ctl.frame({ id: "A", buttons: {}, axes: [0, 0, 0, 0] }, 16);

    expect(seen).toEqual(["connected:A"]);
  });

  it("does not carry a stuck-menu repeat delay across a pad swap", () => {
    const w = new World(game);
    w.start();
    const ctl = new GamepadController(w);
    w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }, { index: 2, text: "c" }]);

    ctl.frame({ id: "A", buttons: { down: 1 }, axes: [0, 0, 0, 0] }, 16);
    expect(w.ui.get().choiceIndex).toBe(1);
    ctl.frame({ id: "B", buttons: { down: 1 }, axes: [0, 0, 0, 0] }, 16);
    expect(w.ui.get().choiceIndex).toBe(2);
  });
});

class KeyEvent extends Event {
  key: string;
  repeat = false;
  shiftKey = false;
  constructor(type: string, key: string) {
    super(type);
    this.key = key;
  }
}

const keyGame = defineGame({
  title: "keys",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 10 } },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".........."],
      entries: { mid: { at: { x: 5, y: 14 } } },
      hotspots: [],
    },
  },
});

function keyboardHarness(options: Parameters<typeof startKeyboard>[1] = {}) {
  const target = new EventTarget();
  let raf: (() => void) | null = null;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    raf = cb as () => void;
    return 1;
  }) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
  const w = new World(keyGame);
  w.start();
  const driver = startKeyboard(w, options, target as unknown as Window);
  return {
    w,
    key: (type: string, k: string) => target.dispatchEvent(new KeyEvent(type, k)),
    frames: async (n: number) => {
      for (let i = 0; i < n; i++) {
        w.update(16);
        raf?.();
        await Promise.resolve();
        await Promise.resolve();
      }
    },
    stop: () => {
      driver.stop();
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCaf;
    },
  };
}

describe("startKeyboard", () => {
  it("keeps walking until the last key bound to the action is released", async () => {
    const h = keyboardHarness();
    try {
      expect(h.w.tileOf("hero")).toEqual({ x: 5, y: 14 });
      h.key("keydown", "ArrowUp");
      await h.frames(20);
      const firstY = h.w.tileOf("hero").y;
      expect(firstY).toBeLessThan(14);

      h.key("keydown", "w");
      await h.frames(1);
      h.key("keyup", "w");
      await h.frames(20);
      const afterRelease = h.w.tileOf("hero").y;
      await h.frames(40);
      expect(h.w.tileOf("hero").y).toBeLessThan(afterRelease);

      h.key("keyup", "ArrowUp");
      await h.frames(40);
      const stoppedY = h.w.tileOf("hero").y;
      await h.frames(40);
      expect(h.w.tileOf("hero").y).toBe(stoppedY);
    } finally {
      h.stop();
    }
  });

  it("moves the choice cursor only on the first press while a bound key is held", async () => {
    const h = keyboardHarness();
    try {
      const picked = h.w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }, { index: 2, text: "c" }]);
      h.key("keydown", "ArrowDown");
      await h.frames(1);
      expect(h.w.ui.get().choiceIndex).toBe(1);

      h.key("keydown", "s");
      await h.frames(1);
      h.key("keyup", "s");
      await h.frames(1);
      h.key("keydown", "s");
      await h.frames(1);
      expect(h.w.ui.get().choiceIndex).toBe(1);

      h.key("keyup", "ArrowDown");
      h.key("keyup", "s");
      h.key("keydown", "s");
      await h.frames(1);
      expect(h.w.ui.get().choiceIndex).toBe(2);
      h.w.choose(2);
      expect(await picked).toBe(2);
    } finally {
      h.stop();
    }
  });

  it("reports keyboard mode after pointer input so held keys still walk", async () => {
    const h = keyboardHarness();
    try {
      setInputMode("pointer");
      h.key("keydown", "q");
      expect(inputMode.get().mode).toBe("pointer");

      h.key("keydown", "ArrowUp");
      await h.frames(20);
      expect(inputMode.get().mode).toBe("keyboard");
      expect(h.w.tileOf("hero").y).toBeLessThan(14);
    } finally {
      setInputMode("gamepad");
      h.stop();
    }
  });

  it("honours multiple custom bindings for one action", async () => {
    const h = keyboardHarness({ bindings: { up: ["i", "k"] } });
    try {
      h.key("keydown", "i");
      await h.frames(20);
      const firstY = h.w.tileOf("hero").y;
      expect(firstY).toBeLessThan(14);

      h.key("keydown", "k");
      await h.frames(1);
      h.key("keyup", "k");
      await h.frames(20);
      const afterRelease = h.w.tileOf("hero").y;
      await h.frames(40);
      expect(h.w.tileOf("hero").y).toBeLessThan(afterRelease);

      h.key("keyup", "i");
    } finally {
      h.stop();
    }
  });
});
