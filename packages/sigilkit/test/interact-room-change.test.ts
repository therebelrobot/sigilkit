import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

let world: World;

const hall: RoomDef = {
  id: "hall",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: [".........."],
  areamap: ["  AA      "],
  areas: [{ id: "trap", key: "A", onEnter: async () => { await world.goto("attic"); } }],
  entries: { start: { at: { x: 0, y: 0 } } },
  hotspots: [
    {
      id: "spot",
      name: "spot",
      shape: { rect: [64, 0, 16, 16] },
      standAt: { x: 5, y: 0 },
      verbs: { look: ({ world }) => { world.setFlag("old_ran", true); } },
    },
    {
      id: "portal",
      name: "portal",
      shape: { rect: [0, 0, 16, 16] },
      standAt: { x: 1, y: 0 },
      verbs: {
        look: async ({ world }) => {
          world.setFlag("portal_ran", world.room.id);
          await world.goto("attic");
        },
      },
    },
  ],
};

const attic: RoomDef = {
  id: "attic",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["...."],
  entries: { start: { at: { x: 1, y: 0 } } },
  hotspots: [],
};

const game = defineGame({
  title: "interact room change",
  resolution: { width: 160, height: 16 },
  player: "hero",
  startRoom: "hall",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  rooms: { hall, attic },
});

describe("interaction across a room change", () => {
  async function settleInteraction(id: string): Promise<void> {
    let settled = false;
    void world.interact(id, "look").then(() => { settled = true; });
    for (let t = 0; t < 2000 && !settled; t += 16) {
      world.update(16);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(settled).toBe(true);
  }

  it("aborts the interaction when the room changes during the walk to its target", async () => {
    world = new World(game);
    world.start();
    await settleInteraction("spot");
    expect(world.room.id).toBe("attic");
    expect(world.flag("old_ran")).toBeUndefined();
    expect(world.ui.get().busy).toBe(false);
  });

  it("still runs a handler that changes rooms itself", async () => {
    world = new World(game);
    world.start();
    await settleInteraction("portal");
    expect(world.flag("portal_ran")).toBe("hall");
    expect(world.room.id).toBe("attic");
  });
});
