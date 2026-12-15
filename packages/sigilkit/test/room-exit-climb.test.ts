import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

const upperRoom: RoomDef = {
  id: "upper-room",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: [".........."],
  levels: [{ id: "upper", elevation: 16, walkmap: ["      ...."] }],
  stairs: [{ to: "upper", steps: [{ x: 5, y: 0 }], top: { x: 6, y: 0 } }],
  entries: { start: { at: { x: 8, y: 0 }, level: "upper" } },
  hotspots: [],
};

const lowerRoom: RoomDef = {
  id: "lower-room",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: [".........."],
  entries: { start: { at: { x: 0, y: 0 } } },
  hotspots: [],
};

const game = defineGame({
  title: "room exit during a climb",
  resolution: { width: 160, height: 16 },
  player: "hero",
  startRoom: "upper-room",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  rooms: { "upper-room": upperRoom, "lower-room": lowerRoom },
});

async function tick(world: World, count = 1): Promise<void> {
  for (let i = 0; i < count; i++) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
}

describe("room exit during a multi-level walk", () => {
  it("does not resume the old walk on the new room's grid", async () => {
    const world = new World(game);
    world.start();

    let arrived: boolean | undefined;
    void world.walk("hero", { x: 1, y: 0, level: "ground" }).then((value) => (arrived = value));

    let interrupted = false;
    for (let i = 0; i < 200; i++) {
      await tick(world);
      if (world.levelOf("hero") === "ground" && world.tileOf("hero").x === 5) {
        interrupted = true;
        break;
      }
    }
    expect(interrupted, "walk should be mid-climb when the room changes").toBe(true);

    void world.goto("lower-room");
    await tick(world, 4);
    expect(world.room.id).toBe("lower-room");
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 0 });
    expect(arrived).toBe(false);

    await tick(world, 60);
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 0 });
  });
});
