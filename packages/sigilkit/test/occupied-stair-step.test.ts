import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

const room = (
  actors: NonNullable<RoomDef["actors"]>,
  stairs: NonNullable<RoomDef["stairs"]>,
  upper = ["      ", "      ", "......", "......", " .... "],
): RoomDef => ({
  id: "hall",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["......", "......", "......", "......", "......"],
  levels: [{ id: "upper", elevation: 32, walkmap: upper }],
  stairs,
  entries: { start: { at: { x: 4, y: 4 } } },
  actors,
  hotspots: [],
});

const game = (hall: RoomDef) =>
  defineGame({
    title: "occupied stair step",
    resolution: { width: 320, height: 180 },
    player: "hero",
    startRoom: "hall",
    actors: {
      hero: { name: "Hero", sprite: "hero", speed: 20 },
      blocker: { name: "Blocker", sprite: "blocker", speed: 20 },
    },
    rooms: { hall },
  });

const oneStair: NonNullable<RoomDef["stairs"]> = [{ to: "upper", steps: [{ x: 0, y: 4 }], top: { x: 1, y: 4 } }];
const twoStairs: NonNullable<RoomDef["stairs"]> = [
  { to: "upper", steps: [{ x: 0, y: 4 }], top: { x: 1, y: 4 } },
  { to: "upper", steps: [{ x: 5, y: 4 }], top: { x: 4, y: 4 } },
];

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

describe("stairs whose last step is occupied", () => {
  it("does not climb onto the upper level from beside an occupied last step", async () => {
    const world = new World(game(room({ blocker: { at: { x: 0, y: 4 } } }, oneStair)), { autoAdvanceMs: 1 });
    world.start();

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 4, y: 3, level: "upper" }));

    expect(arrived).toBe(false);
    expect(world.levelOf("hero")).toBe("ground");
    expect(world.tileOf("hero")).not.toEqual({ x: 0, y: 4 });
    expect(world.tileOf("blocker")).toEqual({ x: 0, y: 4 });
  });

  it("does not teleport through an occupied last step when descending", async () => {
    const world = new World(game(room({ blocker: { at: { x: 1, y: 4 }, level: "upper" } }, oneStair)), { autoAdvanceMs: 1 });
    world.start();
    world.place("hero", { x: 4, y: 4, level: "upper" });

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 0, y: 0 }));

    expect(arrived).toBe(false);
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.tileOf("hero")).not.toEqual({ x: 1, y: 4 });
    expect(world.tileOf("blocker")).toEqual({ x: 1, y: 4 });
  });

  it("routes through another stair when the nearest stair's last step is occupied", async () => {
    const upper = ["      ", "      ", "   ...", "   ...", " .  . "];
    const world = new World(game(room({ blocker: { at: { x: 0, y: 4 } } }, twoStairs, upper)), { autoAdvanceMs: 1 });
    world.start();
    world.place("hero", { x: 0, y: 0 });

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 3, y: 3, level: "upper" }));

    expect(arrived).toBe(true);
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.tileOf("hero")).toEqual({ x: 3, y: 3 });
    expect(world.tileOf("blocker")).toEqual({ x: 0, y: 4 });
  });
});
