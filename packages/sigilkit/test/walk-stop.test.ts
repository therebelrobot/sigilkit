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

const cancelGame = (walkmap: string[], npcAt?: { x: number; y: number }) => {
  const actors: Record<string, { name: string; sprite: string; speed: number }> = {
    hero: { name: "Hero", sprite: "hero", speed: 4 },
  };
  const roomActors: Record<string, { at: { x: number; y: number } }> = {};
  if (npcAt) {
    actors.npc = { name: "NPC", sprite: "npc", speed: 4 };
    roomActors.npc = { at: npcAt };
  }
  return defineGame({
    title: "walk cancel",
    resolution: { width: 320, height: 180 },
    player: "hero",
    startRoom: "r",
    actors,
    rooms: {
      r: {
        id: "r",
        projection: "orthogonal",
        tile: { width: 16, height: 16 },
        walkmap,
        entries: { start: { at: { x: 0, y: 0 } } },
        actors: roomActors,
        hotspots: [],
      },
    },
  });
};

describe("a newer walk that resolves false", () => {
  it("still stops an in-flight walk when the target tile is blocked", async () => {
    const world = new World(cancelGame(["..........", "##########"]));
    world.start();
    let firstResult: boolean | undefined;
    const first = world.walk("hero", { x: 9, y: 0 }).then((value) => (firstResult = value));
    await tick(world, 8);
    expect(world.actorViews().find((view) => view.id === "hero")?.moving).toBe(true);

    const second = await world.walk("hero", { x: 0, y: 1 });
    await tick(world, 400);
    await first;

    expect(second).toBe(false);
    expect(firstResult).toBe(false);
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 0 });
  });

  it("still stops an in-flight walk when the target tile is occupied by an adjacent actor", async () => {
    const world = new World(cancelGame(["..........", ".........."], { x: 0, y: 1 }));
    world.start();
    let firstResult: boolean | undefined;
    const first = world.walk("hero", { x: 9, y: 0 }).then((value) => (firstResult = value));
    await tick(world, 8);
    expect(world.actorViews().find((view) => view.id === "hero")?.moving).toBe(true);

    const second = await world.walk("hero", { x: 0, y: 1 });
    await tick(world, 400);
    await first;

    expect(second).toBe(false);
    expect(firstResult).toBe(false);
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 0 });
  });
});
