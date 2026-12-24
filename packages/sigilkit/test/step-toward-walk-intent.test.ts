import { describe, expect, it } from "vitest";
import { defineGame, World, type LevelTilePos, type RoomDef } from "../src/core/index";

const room: RoomDef = {
  id: "r",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["......"],
  levels: [{ id: "upper", elevation: 16, walkmap: ["  .   "] }],
  stairs: [{ to: "upper", steps: [{ x: 1, y: 0 }], top: { x: 2, y: 0 } }],
  entries: { start: { at: { x: 1, y: 0 } } },
  hotspots: [],
};

const game = defineGame({
  title: "step toward walk intents",
  resolution: { width: 160, height: 16 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 4 } },
  rooms: { r: room },
});

function recordWalkEvents(world: World): { actor: string; to: LevelTilePos }[] {
  const events: { actor: string; to: LevelTilePos }[] = [];
  world.events.on("walk", ({ actor, to }) => events.push({ actor, to }));
  return events;
}

async function settle(world: World, promise: Promise<boolean>): Promise<boolean> {
  let done = false;
  let value!: boolean;
  void promise.then((v) => {
    done = true;
    value = v;
  });
  for (let t = 0; t < 2000 && !done; t += 16) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  if (!done) throw new Error("timed out");
  return value;
}

describe("stepToward walk intents", () => {
  it("emits a walk intent with the landing level when a stick step climbs a stair", async () => {
    const world = new World(game);
    world.start();
    const events = recordWalkEvents(world);

    const climbing = world.stepToward("hero", { x: 16, y: -8 });
    expect(climbing).not.toBeNull();
    expect(events).toEqual([{ actor: "hero", to: { x: 2, y: 0, level: "upper" } }]);

    expect(await settle(world, climbing!)).toBe(true);
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.tileOf("hero")).toEqual({ x: 2, y: 0 });
  });

  it("emits a walk intent for a same-level stick step", async () => {
    const world = new World(game);
    world.start();
    world.place("hero", { x: 4, y: 0 });
    const events = recordWalkEvents(world);

    const walking = world.stepToward("hero", { x: 16, y: 0 });
    expect(walking).not.toBeNull();
    expect(events).toEqual([{ actor: "hero", to: { x: 5, y: 0, level: "ground" } }]);

    expect(await settle(world, walking!)).toBe(true);
    expect(world.tileOf("hero")).toEqual({ x: 5, y: 0 });
  });
});
