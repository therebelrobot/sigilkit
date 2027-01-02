import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

const game = defineGame({
  title: "interact target moved",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8 },
    npc: { name: "NPC", sprite: "npc", speed: 8, verbs: { talk: ({ world }) => world.setFlag("talked", true) } },
  },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["..........", "..........", ".........."],
      entries: { start: { at: { x: 0, y: 1 } } },
      actors: { npc: { at: { x: 9, y: 1 } } },
      hotspots: [],
    },
  },
});

async function settle(world: World, pending: Promise<void>): Promise<void> {
  let done = false;
  void pending.then(() => (done = true));
  for (let i = 0; i < 500 && !done; i++) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  if (!done) throw new Error("timed out");
}

function startedWorld(): World {
  const world = new World(game);
  world.start();
  return world;
}

describe("interacting with an actor that changes during the walk", () => {
  it("stops when the actor is removed mid-walk", async () => {
    const world = startedWorld();
    const pending = world.interact("npc", "talk");
    world.update(16);
    await Promise.resolve();
    world.removeActor("npc");
    await settle(world, pending);
    expect(world.flag("talked")).toBeUndefined();
    expect(world.ui.get().busy).toBe(false);
  });

  it("stops when the actor moves mid-walk", async () => {
    const world = startedWorld();
    const pending = world.interact("npc", "talk");
    world.update(16);
    await Promise.resolve();
    world.place("npc", { x: 0, y: 2 });
    await settle(world, pending);
    expect(world.flag("talked")).toBeUndefined();
    expect(world.ui.get().busy).toBe(false);
  });

  it("does not run the old handler when the actor is replaced mid-walk", async () => {
    const world = startedWorld();
    const pending = world.interact("npc", "talk");
    world.update(16);
    await Promise.resolve();
    world.addActor(
      "npc",
      { name: "NPC", sprite: "npc", speed: 8, verbs: { talk: ({ world }) => world.setFlag("replaced", true) } },
      { at: { x: 9, y: 1 } },
    );
    await settle(world, pending);
    expect(world.flag("talked")).toBeUndefined();
    expect(world.flag("replaced")).toBeUndefined();
    expect(world.ui.get().busy).toBe(false);
  });

  it("still interacts with a stationary actor", async () => {
    const world = startedWorld();
    await settle(world, world.interact("npc", "talk"));
    expect(world.flag("talked")).toBe(true);
    expect(Math.max(Math.abs(world.tileOf("hero").x - 9), Math.abs(world.tileOf("hero").y - 1))).toBe(1);
  });
});
