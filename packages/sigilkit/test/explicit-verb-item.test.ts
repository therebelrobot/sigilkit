import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

const game = defineGame({
  title: "explicit verb with held item",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  items: {
    key: {
      name: "Key",
      icon: "key",
      with: { door: async ({ world }) => world.setFlag("used", true) },
    },
  },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["...."],
      entries: { start: { at: { x: 0, y: 0 } } },
      hotspots: [
        {
          id: "door",
          name: "Door",
          shape: { rect: [0, 0, 16, 16] },
          verbs: {
            look: async ({ world }) => world.setFlag("looked", true),
            use: async ({ world }) => world.setFlag("used", true),
          },
        },
      ],
    },
  },
});

function startedWithKey(): World {
  const world = new World(game, { autoAdvanceMs: 1 });
  world.start();
  world.give("key");
  world.holdItem("key");
  return world;
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("explicit verbs while an item is held", () => {
  it("activate() with an explicit verb runs the target's handler for that verb", async () => {
    const world = startedWithKey();
    await world.activate({ x: 8, y: 8 }, "look");
    await flush();
    expect(world.flag("looked")).toBe(true);
    expect(world.flag("used")).toBeUndefined();
    expect(world.ui.get().heldItem).toBe("key");
  });

  it("activateFocus() with an explicit verb runs the target's handler for that verb", async () => {
    const world = startedWithKey();
    world.setFocus("door");
    await world.activateFocus("look");
    await flush();
    expect(world.flag("looked")).toBe(true);
    expect(world.flag("used")).toBeUndefined();
    expect(world.ui.get().heldItem).toBe("key");
  });

  it("keeps the item in hand after an explicit look, so it can still be used", async () => {
    const world = startedWithKey();
    await world.activate({ x: 8, y: 8 }, "look");
    await flush();
    expect(world.flag("looked")).toBe(true);
    expect(world.flag("used")).toBeUndefined();
    await world.activate({ x: 8, y: 8 });
    await flush();
    expect(world.flag("used")).toBe(true);
    expect(world.ui.get().heldItem).toBeNull();
  });

  it("plain activation with an item held still uses the item", async () => {
    const world = startedWithKey();
    await world.activate({ x: 8, y: 8 });
    await flush();
    expect(world.flag("used")).toBe(true);
    expect(world.ui.get().heldItem).toBeNull();
  });

  it("an explicit use from the verb coin still uses the held item", async () => {
    const world = startedWithKey();
    await world.activate({ x: 8, y: 8 }, "use");
    await flush();
    expect(world.flag("used")).toBe(true);
  });

  it("an explicit verb with no item held is unchanged", async () => {
    const world = new World(game, { autoAdvanceMs: 1 });
    world.start();
    await world.activate({ x: 8, y: 8 }, "look");
    await flush();
    expect(world.flag("looked")).toBe(true);
    expect(world.flag("used")).toBeUndefined();
  });
});
