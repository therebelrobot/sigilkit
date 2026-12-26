import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

const game = defineGame({
  title: "stair landings",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "hall",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 20 },
    blocker: { name: "Blocker", sprite: "blocker" },
  },
  rooms: {
    hall: {
      id: "hall",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["......", "......", "......", "......", "......"],
      levels: [{ id: "upper", elevation: 32, walkmap: ["      ", "      ", "......", "......", " .... "] }],
      stairs: [
        { to: "upper", steps: [{ x: 0, y: 4 }], top: { x: 1, y: 4 } },
        { to: "upper", steps: [{ x: 5, y: 4 }], top: { x: 4, y: 4 } },
      ],
      entries: { start: { at: { x: 0, y: 0 } } },
      actors: { blocker: { at: { x: 1, y: 4 }, level: "upper" } },
      hotspots: [],
    },
  },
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

describe("stairs with occupied landings", () => {
  it("routes through another stair when the nearest stair's landing is occupied", async () => {
    const world = new World(game, { autoAdvanceMs: 1 });
    world.start();

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 4, y: 3, level: "upper" }));

    expect(arrived).toBe(true);
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.tileOf("hero")).toEqual({ x: 4, y: 3 });
    expect(world.tileOf("blocker")).toEqual({ x: 1, y: 4 });
  });

  it("still stops at the nearest stair when every landing is occupied", async () => {
    const crowded = defineGame({
      ...game,
      actors: {
        ...game.actors,
        secondBlocker: { name: "Second Blocker", sprite: "blocker" },
      },
      rooms: {
        hall: {
          ...game.rooms.hall,
          actors: {
            blocker: { at: { x: 1, y: 4 }, level: "upper" },
            secondBlocker: { at: { x: 4, y: 4 }, level: "upper" },
          },
        },
      },
    });
    const world = new World(crowded, { autoAdvanceMs: 1 });
    world.start();

    const arrived = await runUntilSettled(world, world.walk("hero", { x: 4, y: 3, level: "upper" }));

    expect(arrived).toBe(false);
    expect(world.levelOf("hero")).toBe("ground");
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 4 });
  });
});
