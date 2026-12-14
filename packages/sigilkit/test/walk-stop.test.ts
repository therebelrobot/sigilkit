import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

const game = defineGame({
  title: "walk stop",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 4 } },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: [".........."],
      entries: { start: { at: { x: 0, y: 0 } } },
      hotspots: [],
    },
  },
});

async function tick(world: World, count: number) {
  for (let i = 0; i < count; i++) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
}

describe("stopping a walk", () => {
  it("a newer walk to the current tile stops an in-flight walk there", async () => {
    const world = new World(game, { autoAdvanceMs: 1 });
    world.start();
    let firstResult: boolean | undefined;
    const first = world.walk("hero", { x: 9, y: 0 }).then((value) => (firstResult = value));
    await tick(world, 8);
    const at = world.tileOf("hero");
    expect(world.actorViews().find((view) => view.id === "hero")?.moving).toBe(true);

    const second = await world.walk("hero", at);
    await tick(world, 400);
    await first;

    expect(second).toBe(true);
    expect(world.tileOf("hero")).toEqual(at);
    expect(firstResult).toBe(false);
  });
});
