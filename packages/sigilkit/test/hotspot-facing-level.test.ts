import { describe, expect, it } from "vitest";
import { defineGame, tileArea, World, type RoomDef } from "../src/core/index";

const baseRoom: RoomDef = {
  id: "loft",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: [".....", ".....", "....."],
  levels: [{ id: "upper", elevation: 32, walkmap: ["  ...", "  ...", "  ..."] }],
  stairs: [{ to: "upper", steps: [{ x: 1, y: 0 }], top: { x: 2, y: 0 } }],
  entries: { up: { at: { x: 2, y: 1 }, level: "upper" } },
  hotspots: [],
};

const gameWith = (hotspots: RoomDef["hotspots"]) =>
  defineGame({
    title: "hotspot facing",
    resolution: { width: 160, height: 90 },
    player: "hero",
    startRoom: "loft",
    startEntry: "up",
    actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
    rooms: { loft: { ...baseRoom, hotspots } },
  });

async function settle(world: World, pending: Promise<unknown>): Promise<void> {
  let done = false;
  void pending.then(() => {
    done = true;
  });
  for (let elapsed = 0; elapsed < 2000 && !done; elapsed += 16) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  if (!done) throw new Error("timed out");
}

describe("hotspot facing on raised levels", () => {
  it("faces toward a hotspot on the player's raised level", async () => {
    const world = new World(
      gameWith([
        {
          id: "lamp",
          name: "lamp",
          shape: tileArea(baseRoom, 4, 1, 1, 1, 0, "upper"),
          standAt: { x: 3, y: 1 },
          level: "upper",
          verbs: { look: () => {} },
        },
      ]),
    );
    world.start();
    await settle(world, world.interact("lamp", "look"));
    expect(world.tileOf("hero")).toEqual({ x: 3, y: 1 });
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.state.actors.hero?.facing).toBe("right");
  });

  it("keeps explicit face and base-level hotspot facing unchanged", async () => {
    const world = new World(
      gameWith([
        {
          id: "sign",
          name: "sign",
          shape: tileArea(baseRoom, 4, 1, 1, 1, 0, "upper"),
          standAt: { x: 3, y: 1 },
          level: "upper",
          face: "down",
          verbs: { look: () => {} },
        },
        {
          id: "rug",
          name: "rug",
          shape: tileArea(baseRoom, 4, 2, 1, 1),
          standAt: { x: 3, y: 2 },
          level: "ground",
          verbs: { look: () => {} },
        },
      ]),
    );
    world.start();
    await settle(world, world.interact("sign", "look"));
    expect(world.state.actors.hero?.facing).toBe("down");

    world.place("hero", { x: 3, y: 2, level: "ground" });
    await settle(world, world.interact("rug", "look"));
    expect(world.tileOf("hero")).toEqual({ x: 3, y: 2 });
    expect(world.state.actors.hero?.facing).toBe("right");
  });
});
