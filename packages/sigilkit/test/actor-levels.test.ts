import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

const balcony: RoomDef = {
  id: "balcony",
  projection: "isometric",
  directions: 8,
  tile: { width: 32, height: 16 },
  walkmap: [".......", ".......", ".......", "......."],
  levels: [{ id: "upper", elevation: 24, walkmap: ["       ", " ..... ", " ......", "       "] }],
  stairs: [{ to: "upper", steps: [{ x: 6, y: 3 }], top: { x: 6, y: 2 } }],
  entries: { start: { at: { x: 0, y: 3 } } },
  actors: { moth: { at: { x: 2, y: 1 }, level: "upper", facing: "down" } },
  hotspots: [],
};

const game = defineGame({
  title: "actor levels",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "balcony",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8, height: 24 },
    moth: {
      name: "Moth",
      sprite: "moth",
      verbs: { talk: ({ world }) => world.setFlag("talkedOn", world.levelOf("hero")) },
    },
  },
  rooms: { balcony },
});

async function runUntilSettled<T>(world: World, pending: Promise<T>, maximumMilliseconds = 20_000): Promise<T> {
  let settled = false;
  let settledValue!: T;
  void pending.then((value) => {
    settled = true;
    settledValue = value;
  });
  for (let elapsed = 0; elapsed < maximumMilliseconds && !settled; elapsed += 16) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  if (!settled) throw new Error("timed out");
  return settledValue;
}

function startedWorld() {
  const world = new World(game, { autoAdvanceMs: 1 });
  world.start();
  return world;
}

function addGardener(world: World): void {
  world.addActor(
    "gardener",
    {
      name: "Gardener",
      sprite: "gardener",
      verbs: { talk: ({ world }) => world.setFlag("gardenerOn", world.levelOf("hero")) },
    },
    { at: { x: 1, y: 2 } },
  );
}

describe("actor interaction levels", () => {
  it("walks to an actor's level when its tile is walkable on both floors", async () => {
    const world = startedWorld();
    expect(world.levelOf("moth")).toBe("upper");

    await runUntilSettled(world, world.interact("moth", "talk"));

    expect(world.levelOf("hero")).toBe("upper");
    expect(world.flag("talkedOn")).toBe("upper");
  });

  it("descends to an actor's level when its tile is walkable on both floors", async () => {
    const world = startedWorld();
    world.place("hero", { x: 6, y: 2, level: "upper" });
    addGardener(world);
    expect(world.levelOf("gardener")).toBe("ground");

    await runUntilSettled(world, world.interact("gardener", "talk"));

    expect(world.levelOf("hero")).toBe("ground");
    expect(world.flag("gardenerOn")).toBe("ground");
  });

  it("keeps the current behaviour for actors already on the base level", async () => {
    const world = startedWorld();
    world.place("hero", { x: 5, y: 3 });
    addGardener(world);

    await runUntilSettled(world, world.interact("gardener", "talk"));

    const beside = world.tileOf("hero");
    expect(Math.max(Math.abs(beside.x - 1), Math.abs(beside.y - 2))).toBe(1);
    expect(world.levelOf("hero")).toBe("ground");
    expect(world.flag("gardenerOn")).toBe("ground");
  });
});
