import { describe, expect, it } from "vitest";
import { defineGame, World, type ActorDef, type RoomDef } from "../src/core/index";

function gameWith(tile: { width: number; height: number }, moth: Partial<ActorDef>) {
  const room: RoomDef = {
    id: "r",
    projection: "isometric",
    tile,
    walkmap: ["....", "....", "....", "...."],
    entries: { start: { at: { x: 0, y: 0 } } },
    actors: { moth: { at: { x: 2, y: 2 } } },
    hotspots: [],
  };
  return defineGame({
    title: "hitbox",
    resolution: { width: 320, height: 180 },
    player: "hero",
    startRoom: "r",
    actors: {
      hero: { name: "Hero", sprite: "hero" },
      moth: { name: "Moth", sprite: "moth", verbs: { talk: ({ world }) => world.setFlag("talked", true) }, ...moth },
    },
    rooms: { r: room },
  });
}

function footOf(world: World) {
  return world.actorViews().find((view) => view.id === "moth")!.screen;
}

describe("default actor hitbox height", () => {
  it("uses two tile heights, not two tile widths, in an isometric room", () => {
    const world = new World(gameWith({ width: 32, height: 16 }, {}));
    world.start();
    const foot = footOf(world);
    expect(world.heightOf("moth")).toBe(32);
    expect(world.pick({ x: foot.x, y: foot.y - 20 })).toMatchObject({ kind: "actor", id: "moth" });
    expect(world.pick({ x: foot.x, y: foot.y - 40 }).kind).toBe("tile");
  });

  it("still respects an explicit height", () => {
    const world = new World(gameWith({ width: 32, height: 16 }, { height: 48 }));
    world.start();
    const foot = footOf(world);
    expect(world.pick({ x: foot.x, y: foot.y - 40 })).toMatchObject({ kind: "actor", id: "moth" });
    expect(world.pick({ x: foot.x, y: foot.y - 60 }).kind).toBe("tile");
  });

  it("still respects an explicit hitbox", () => {
    const world = new World(gameWith({ width: 32, height: 16 }, { hitbox: [20, 80] }));
    world.start();
    const foot = footOf(world);
    expect(world.pick({ x: foot.x, y: foot.y - 70 })).toMatchObject({ kind: "actor", id: "moth" });
    expect(world.pick({ x: foot.x + 15, y: foot.y - 10 }).kind).toBe("tile");
  });

  it("leaves square-tile rooms unchanged", () => {
    const world = new World(gameWith({ width: 16, height: 16 }, {}));
    world.start();
    const foot = footOf(world);
    expect(world.heightOf("moth")).toBe(32);
    expect(world.pick({ x: foot.x, y: foot.y - 20 })).toMatchObject({ kind: "actor", id: "moth" });
    expect(world.pick({ x: foot.x, y: foot.y - 40 }).kind).toBe("tile");
  });
});
