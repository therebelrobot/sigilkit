import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

const game = defineGame({
  title: "room option",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "a",
  startEntry: "side",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  rooms: {
    a: {
      id: "a",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["...."],
      entries: { side: { at: { x: 0, y: 0 } } },
      hotspots: [],
    },
    b: {
      id: "b",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["....", "...."],
      levels: [{ id: "upper", elevation: 16, walkmap: ["....", "...."] }],
      entries: {
        other: { at: { x: 0, y: 1 } },
        side: { at: { x: 2, y: 1 }, facing: "left", level: "upper" },
      },
      hotspots: [],
    },
  },
});

async function settle(world: World, promise: Promise<unknown>): Promise<void> {
  let done = false;
  void promise.then(() => {
    done = true;
  });
  for (let i = 0; i < 1000 && !done; i++) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  if (!done) throw new Error("timed out");
}

describe("WorldOptions.room", () => {
  it("starts the player at the chosen room's entry and lets them walk", async () => {
    const world = new World(game, { room: "b" });
    world.start();

    expect(world.room.id).toBe("b");
    expect(world.state.room).toBe("b");
    expect(world.actorsInRoom()).toContain("hero");
    expect(world.actorViews().map((view) => view.id)).toContain("hero");
    expect(world.tileOf("hero")).toEqual({ x: 2, y: 1 });
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.state.actors.hero?.facing).toBe("left");

    await settle(world, world.walk("hero", { x: 1, y: 1 }));
    expect(world.tileOf("hero")).toEqual({ x: 1, y: 1 });
    expect(world.levelOf("hero")).toBe("upper");
  });

  it("spawns no player actor when spawnPlayer is false", () => {
    const world = new World(game, { room: "b", spawnPlayer: false });
    world.start();

    expect(world.room.id).toBe("b");
    expect(world.state.actors.hero).toBeUndefined();
    expect(world.actorsInRoom()).toEqual([]);
    expect(world.actorViews()).toEqual([]);
  });

  it("still rejects an unknown room", () => {
    expect(() => new World(game, { room: "missing" })).toThrow(/unknown room "missing"/);
  });
});
