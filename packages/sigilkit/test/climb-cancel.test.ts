import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

const stairs: RoomDef = {
  id: "r",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["......"],
  levels: [{ id: "upper", elevation: 16, walkmap: ["  ...."] }],
  stairs: [{ to: "upper", steps: [{ x: 1, y: 0 }], top: { x: 2, y: 0 } }],
  entries: { start: { at: { x: 1, y: 0 } } },
  hotspots: [],
};

const other: RoomDef = {
  id: "other",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["..."],
  entries: { start: { at: { x: 0, y: 0 } } },
  hotspots: [],
};

const game = defineGame({
  title: "cancel climb",
  resolution: { width: 160, height: 16 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 4 } },
  rooms: { r: stairs, other },
});

async function tick(world: World, count = 1): Promise<void> {
  for (let i = 0; i < count; i++) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("cancelling a stair climb", () => {
  it("settles the climb false and keeps a newer climb animating", async () => {
    const world = new World(game);
    world.start();

    let first: boolean | undefined;
    void world.stepToward("hero", { x: 16, y: 0 })!.then((arrived) => (first = arrived));
    await tick(world, 2);
    expect(world.actorViews().find((view) => view.id === "hero")?.moving).toBe(true);

    world.place("hero", { x: 1, y: 0, level: "ground" });
    await flush();
    expect(first).toBe(false);

    let second: boolean | undefined;
    const climbing = world.stepToward("hero", { x: 16, y: 0 })!;
    void climbing.then((arrived) => (second = arrived));
    await tick(world, 14); // t = 256 ms: past the cancelled climb's 250 ms, before the new climb's 282 ms
    const midway = world.actorViews().find((view) => view.id === "hero")!;
    expect(midway.moving).toBe(true);
    expect(midway.elevation).toBeGreaterThan(0);
    expect(midway.elevation).toBeLessThan(16);
    expect(second).toBeUndefined();

    await tick(world, 2);
    expect(second).toBe(true);
    const arrived = world.actorViews().find((view) => view.id === "hero")!;
    expect(arrived.moving).toBe(false);
    expect(arrived.elevation).toBe(16);
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.tileOf("hero")).toEqual({ x: 2, y: 0 });
  });

  it("settles the climb false when the room changes", async () => {
    const world = new World(game);
    world.start();

    let settled: boolean | undefined;
    void world.stepToward("hero", { x: 16, y: 0 })!.then((arrived) => (settled = arrived));
    await tick(world, 2);
    await world.goto("other");
    await flush();
    expect(settled).toBe(false);

    await tick(world, 40);
    expect(settled).toBe(false);
    expect(world.room.id).toBe("other");
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 0 });
  });

  it("settles the climb false when loading a save mid-climb", async () => {
    const world = new World(game);
    world.start();
    const saved = world.serialize();

    let settled: boolean | undefined;
    void world.stepToward("hero", { x: 16, y: 0 })!.then((arrived) => (settled = arrived));
    await tick(world, 2);
    world.load(saved);
    await flush();
    expect(settled).toBe(false);

    await tick(world, 40);
    expect(settled).toBe(false);
    expect(world.levelOf("hero")).toBe("ground");
    expect(world.tileOf("hero")).toEqual({ x: 1, y: 0 });
  });
});
