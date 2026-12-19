import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

let oldContinued = false;
let newRan = false;

const game = defineGame({
  title: "load busy",
  resolution: { width: 160, height: 16 },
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
          id: "button",
          name: "Button",
          shape: { rect: [0, 0, 16, 16] },
          verbs: {
            look: async ({ world }) => {
              await world.wait(100);
              world.setFlag("waited", true);
            },
          },
        },
        {
          id: "old",
          name: "Old",
          shape: { rect: [0, 0, 16, 16] },
          verbs: {
            look: async ({ world }) => {
              await world.say("hero", "old line");
              oldContinued = true;
            },
          },
        },
        {
          id: "new",
          name: "New",
          shape: { rect: [0, 0, 16, 16] },
          verbs: {
            look: async ({ world }) => {
              await world.wait(100);
              newRan = true;
            },
          },
        },
      ],
    },
  },
});

async function tick(world: World, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    world.update(16);
    for (let microtask = 0; microtask < 10; microtask++) await Promise.resolve();
  }
}

describe("loading while busy", () => {
  it("clears busy and accepts input after loading a save taken during a wait()", async () => {
    const world = new World(game);
    world.start();
    const first = world.interact("button", "look");
    await tick(world, 2);
    expect(world.ui.get().busy).toBe(true);

    const saved = world.serialize();
    world.load(saved);
    expect(world.ui.get().busy).toBe(false);

    await tick(world, 20);
    expect(world.flag("waited")).toBeUndefined();

    const second = world.interact("button", "look");
    expect(world.ui.get().busy).toBe(true);
    await tick(world, 10);
    expect(world.flag("waited")).toBe(true);
    expect(world.ui.get().busy).toBe(false);

    await second;
    void first;
  });

  it("keeps a new interaction busy when the replaced session's guard settles", async () => {
    oldContinued = false;
    newRan = false;
    const world = new World(game);
    world.start();
    const old = world.interact("old", "look");
    await tick(world, 1);
    expect(world.ui.get().line?.text).toBe("old line");
    expect(world.ui.get().busy).toBe(true);

    world.load(world.serialize());
    expect(world.ui.get().busy).toBe(false);

    const fresh = world.interact("new", "look");
    expect(world.ui.get().busy).toBe(true);
    for (let microtask = 0; microtask < 10; microtask++) await Promise.resolve();
    expect(oldContinued).toBe(true);
    expect(newRan).toBe(false);
    expect(world.ui.get().busy).toBe(true);

    await tick(world, 10);
    expect(newRan).toBe(true);
    expect(world.ui.get().busy).toBe(false);
    await Promise.all([old, fresh]);
  });
});
