import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

/*
 * A nook around the target tile at (4, 2):
 *
 *   y0  .......
 *   y1  ...#...
 *   y2  ..#....   <- target at (4, 2); (3, 2) is free floor but walled off
 *   y3  ...#...
 *   y4  .......
 *
 * From (0, 2), the nearest free neighbour of (4, 2) is (3, 2), but the walls at
 * (2, 2), (3, 1) and (3, 3) cut it off. (4, 1) and (4, 3) are reachable around.
 */
const nook = defineGame({
  title: "reachable beside",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 20 },
    npc: { name: "NPC", sprite: "npc", speed: 20, verbs: { talk: ({ world }) => world.setFlag("talked", true) } },
  },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: [".......", "...#...", "..#....", "...#...", "......."],
      entries: { start: { at: { x: 0, y: 2 } } },
      actors: { npc: { at: { x: 4, y: 2 } } },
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

const adjacentTo = (tile: { x: number; y: number }, target: { x: number; y: number }) =>
  Math.abs(tile.x - target.x) + Math.abs(tile.y - target.y) === 1;

describe("walking to a tile with an unreachable nearest neighbour", () => {
  it("walks around to a reachable side of an occupied tile and resolves true", async () => {
    const world = new World(nook, { autoAdvanceMs: 1 });
    world.start();

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 4, y: 2 }));

    expect(arrived).toBe(true);
    expect(adjacentTo(world.tileOf("hero"), { x: 4, y: 2 })).toBe(true);
    expect(world.tileOf("hero")).not.toEqual({ x: 1, y: 2 });
  });

  it("walks beside an actor and runs their verb from the reachable side", async () => {
    const world = new World(nook, { autoAdvanceMs: 1 });
    world.start();

    await runUntilSettled(world, world.interact("npc", "talk"));

    expect(world.flag("talked")).toBe(true);
    expect(adjacentTo(world.tileOf("hero"), { x: 4, y: 2 })).toBe(true);
  });

  it("approaches a blocked tile from a reachable side", async () => {
    const world = new World(nook, { autoAdvanceMs: 1 });
    world.start();
    world.removeActor("npc");
    world.setWalkable({ x: 4, y: 2 }, false);

    await runUntilSettled(world, world.walk("hero", { x: 4, y: 2 }));

    expect(adjacentTo(world.tileOf("hero"), { x: 4, y: 2 })).toBe(true);
    expect(world.tileOf("hero")).not.toEqual({ x: 1, y: 2 });
  });
});
