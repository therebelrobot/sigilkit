import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

const iso4Room: RoomDef = {
  id: "iso4",
  projection: "isometric",
  tile: { width: 32, height: 16 },
  walkmap: [".....", ".....", ".....", ".....", "....."],
  entries: { mid: { at: { x: 2, y: 2 } } },
  hotspots: [],
};

const game = defineGame({
  title: "iso4 vertical step",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "iso4",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  rooms: { iso4: iso4Room },
});

async function settle(world: World, pending: Promise<boolean>): Promise<boolean> {
  let settled = false;
  let value = false;
  void pending.then((result) => {
    settled = true;
    value = result;
  });
  for (let elapsed = 0; elapsed < 2000 && !settled; elapsed += 16) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  if (!settled) throw new Error("timed out");
  return value;
}

describe("stepToward in 4-direction isometric rooms", () => {
  it("moves screen-up to a neighbour pointing upward on screen", async () => {
    const world = new World(game);
    world.start();
    const walking = world.stepToward("hero", { x: 0, y: -1 });
    expect(walking).not.toBeNull();
    expect(await settle(world, walking!)).toBe(true);
    expect(world.tileOf("hero")).toEqual({ x: 2, y: 1 });
  });

  it("moves screen-down to a neighbour pointing downward on screen", async () => {
    const world = new World(game);
    world.start();
    const walking = world.stepToward("hero", { x: 0, y: 1 });
    expect(walking).not.toBeNull();
    expect(await settle(world, walking!)).toBe(true);
    expect(world.tileOf("hero")).toEqual({ x: 3, y: 2 });
  });

  it("keeps rejecting a push pointing away from the only walkable neighbour", () => {
    const corridorRoom: RoomDef = {
      ...iso4Room,
      walkmap: ["#####", "#####", "##..#", "#####", "#####"],
      entries: { mid: { at: { x: 3, y: 2 } } },
    };
    const corridor = defineGame({ ...game, rooms: { iso4: corridorRoom } });
    const world = new World(corridor);
    world.start();
    expect(world.stepToward("hero", { x: 0.894, y: 0.447 })).toBeNull();
  });
});
