import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";
import { startKeyboard } from "../src/input/index";

const game = defineGame({
  title: "keyboard bindings",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["...."],
      entries: { start: { at: { x: 0, y: 0 } } },
      hotspots: [
        {
          id: "switch",
          name: "Switch",
          shape: { rect: [0, 0, 16, 16] },
          default: "use",
          verbs: {
            look: ({ world }) => world.setFlag("looked", true),
            use: ({ world }) => world.setFlag("used", true),
          },
        },
      ],
    },
  },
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

function keyboardHarness(options: Parameters<typeof startKeyboard>[1] = {}) {
  const target = new EventTarget();
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (() => 1) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
  const world = new World(game);
  world.start();
  const driver = startKeyboard(world, options, target as unknown as Window);
  return {
    world,
    key: (type: string, key: string) => target.dispatchEvent(new KeyEvent(type, key)),
    stop: () => {
      driver.stop();
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCaf;
    },
  };
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe("startKeyboard custom bindings", () => {
  it("lets a custom binding take precedence over a default binding on the same key", async () => {
    const h = keyboardHarness({ bindings: { confirm: ["l"] } });
    try {
      h.world.setFocus("switch");
      h.key("keydown", "l");
      await flush();
      expect(h.world.flag("used")).toBe(true);
      expect(h.world.flag("looked")).toBeUndefined();
    } finally {
      h.stop();
    }
  });

  it("drops an overridden action's default keys instead of keeping them active", async () => {
    const h = keyboardHarness({ bindings: { confirm: ["k"] } });
    try {
      void h.world.say("hero", "hello");
      h.key("keydown", "Enter");
      expect(h.world.ui.get().line?.text).toBe("hello");
      h.key("keydown", "k");
      expect(h.world.ui.get().line).toBeNull();
    } finally {
      h.stop();
    }
  });
});
