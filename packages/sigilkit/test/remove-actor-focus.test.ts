import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

const game = defineGame({
  title: "removed actor focus",
  resolution: { width: 160, height: 80 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8 },
    npc: {
      name: "NPC",
      sprite: "npc",
      verbs: { talk: ({ world }) => world.setFlag("talked", true) },
    },
    moth: {
      name: "Moth",
      sprite: "moth",
      verbs: { talk: ({ world }) => world.setFlag("moth_talked", true) },
    },
  },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["..........", ".........."],
      entries: { start: { at: { x: 0, y: 0 } } },
      actors: { npc: { at: { x: 1, y: 1 } }, moth: { at: { x: 3, y: 1 } } },
      hotspots: [],
    },
  },
});

describe("focus when removing actors", () => {
  it("clears focus on the removed actor so activating focus settles without error", async () => {
    const world = new World(game);
    world.start();
    const removed: string[] = [];
    const errors: unknown[] = [];
    world.events.on("actorRemoved", ({ actor }) => removed.push(actor));
    world.events.on("error", ({ error }) => errors.push(error));
    world.setFocus("npc");
    expect(world.ui.get().focus).toBe("npc");

    world.removeActor("npc");

    expect(world.ui.get().focus).toBeNull();
    expect(removed).toEqual(["npc"]);
    expect(world.state.actors.npc).toBeUndefined();
    await expect(world.activateFocus("talk")).resolves.toBeUndefined();
    expect(world.flag("talked")).toBeUndefined();
    expect(errors).toEqual([]);
    expect(world.ui.get().busy).toBe(false);
  });

  it("keeps focus when a different actor is removed", async () => {
    const world = new World(game);
    world.start();
    world.setFocus("npc");

    world.removeActor("moth");

    expect(world.ui.get().focus).toBe("npc");
    expect(world.state.actors.moth).toBeUndefined();
    expect(world.state.actors.npc).toBeDefined();
  });
});
