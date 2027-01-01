import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

const game = defineGame({
  title: "walk blocked destination",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 20 },
    npc: { name: "NPC", sprite: "npc", speed: 20 },
  },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["....#....", "........."],
      entries: { start: { at: { x: 0, y: 0 } } },
      actors: { npc: { at: { x: 6, y: 0 } } },
      hotspots: [],
    },
  },
});

async function runUntilSettled<T>(world: World, pending: Promise<T>, maximumMilliseconds = 5000): Promise<T> {
  let settled = false;
  let value!: T;
  void pending.then((result) => {
    settled = true;
    value = result;
  });
  for (let elapsed = 0; elapsed < maximumMilliseconds && !settled; elapsed += 16) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  if (!settled) throw new Error("timed out");
  return value;
}

describe("walk() to a blocked destination", () => {
  it("walks beside a blocked tile from afar and resolves false", async () => {
    const world = new World(game, { autoAdvanceMs: 1 });
    world.start();

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 4, y: 0 }));

    expect(arrived).toBe(false);
    expect(world.tileOf("hero")).toEqual({ x: 3, y: 0 });
  });

  it("resolves false and stays put when already beside a blocked tile", async () => {
    const world = new World(game, { autoAdvanceMs: 1 });
    world.start();
    world.place("hero", { x: 3, y: 0 });

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 4, y: 0 }));

    expect(arrived).toBe(false);
    expect(world.tileOf("hero")).toEqual({ x: 3, y: 0 });
  });

  it("still resolves true when walking up beside an actor's tile", async () => {
    const world = new World(game, { autoAdvanceMs: 1 });
    world.start();

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 6, y: 0 }));

    expect(arrived).toBe(true);
    expect(world.tileOf("hero")).toEqual({ x: 5, y: 0 });
    expect(world.tileOf("npc")).toEqual({ x: 6, y: 0 });
  });

  it("still resolves true when the destination is reachable", async () => {
    const world = new World(game, { autoAdvanceMs: 1 });
    world.start();

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 2, y: 0 }));

    expect(arrived).toBe(true);
    expect(world.tileOf("hero")).toEqual({ x: 2, y: 0 });
  });
});
