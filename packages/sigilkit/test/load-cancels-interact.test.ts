import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

const game = defineGame({
  title: "load cancels interact",
  resolution: { width: 160, height: 32 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8 },
    moth: { name: "Moth", sprite: "moth", verbs: { talk: ({ world }) => { world.setFlag("talked", true); } } },
  },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["..........", ".........."],
      entries: { start: { at: { x: 0, y: 0 } } },
      actors: { moth: { at: { x: 9, y: 1 } } },
      hotspots: [
        {
          id: "lever",
          name: "Lever",
          shape: { rect: [144, 0, 16, 16] },
          standAt: { x: 9, y: 0 },
          face: "up",
          verbs: { look: ({ world }) => { world.setFlag("looked", true); } },
        },
      ],
    },
  },
});

async function settle(world: World, pending: Promise<void>): Promise<void> {
  let done = false;
  void pending.then(() => { done = true; });
  for (let elapsed = 0; elapsed < 5000 && !done; elapsed += 16) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  expect(done).toBe(true);
}

describe("loading a save during an interaction", () => {
  it("aborts the walk to a hotspot without facing or running its handler on the loaded state", async () => {
    const world = new World(game);
    world.start();
    const saved = world.serialize();
    const first = world.interact("lever", "look");
    world.update(16);
    await Promise.resolve();
    expect(world.ui.get().busy).toBe(true);

    world.load(saved);
    await settle(world, first);

    expect(world.flag("looked")).toBeUndefined();
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 0 });
    expect(world.state.actors.hero?.facing).toBe("down");
    expect(world.ui.get().busy).toBe(false);
  });

  it("aborts the walk to an actor without facing or running its handler on the loaded state", async () => {
    const world = new World(game);
    world.start();
    const saved = world.serialize();
    const first = world.interact("moth", "talk");
    world.update(16);
    await Promise.resolve();
    expect(world.ui.get().busy).toBe(true);

    world.load(saved);
    await settle(world, first);

    expect(world.flag("talked")).toBeUndefined();
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 0 });
    expect(world.state.actors.hero?.facing).toBe("down");
    expect(world.ui.get().busy).toBe(false);
  });

  it("still lets a fresh interaction run normally after the load", async () => {
    const world = new World(game);
    world.start();
    const saved = world.serialize();
    const first = world.interact("lever", "look");
    world.update(16);
    await Promise.resolve();
    world.load(saved);
    await settle(world, first);

    const second = world.interact("lever", "look");
    await settle(world, second);

    expect(world.flag("looked")).toBe(true);
    expect(world.tileOf("hero")).toEqual({ x: 9, y: 0 });
    expect(world.state.actors.hero?.facing).toBe("up");
    expect(world.ui.get().busy).toBe(false);
  });
});
