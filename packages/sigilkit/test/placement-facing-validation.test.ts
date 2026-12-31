import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

const flatRoom: RoomDef = {
  id: "r",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["....", "...."],
  entries: { start: { at: { x: 0, y: 0 } } },
  actors: { moth: { at: { x: 2, y: 0 }, facing: "left" } },
  hotspots: [],
};

const flatGame = defineGame({
  title: "placement facing validation",
  resolution: { width: 160, height: 80 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8 },
    moth: { name: "Moth", sprite: "moth", speed: 8 },
  },
  rooms: { r: flatRoom },
});

const nextRoom: RoomDef = {
  id: "next",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["....", "...."],
  entries: {
    start: { at: { x: 0, y: 0 } },
    side: { at: { x: 1, y: 0 }, facing: "up" },
  },
  hotspots: [],
};

const twoRoomGame = defineGame({
  ...flatGame,
  rooms: { r: flatRoom, next: nextRoom },
});

async function settle<T>(world: World, pending: Promise<T>, maximumMilliseconds = 2000): Promise<T> {
  let settled = false;
  let value!: T;
  void pending.then((result) => {
    settled = true;
    value = result;
  });
  for (let elapsed = 0; elapsed < maximumMilliseconds && !settled; elapsed += 16) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  if (!settled) throw new Error("timed out");
  return value;
}

describe("validating ActorPlacement facing", () => {
  it("rejects an unknown facing in addActor() before adding or replacing an actor", () => {
    const world = new World(flatGame);
    world.start();

    expect(() =>
      world.addActor("ghost", { name: "Ghost", sprite: "ghost" }, { at: { x: 1, y: 1 }, facing: "sideways" as never }),
    ).toThrow(/unknown facing "sideways"/);
    expect(world.state.actors.ghost).toBeUndefined();
    expect(world.game.actors.ghost).toBeUndefined();

    expect(() =>
      world.addActor("moth", { name: "Imposter", sprite: "imposter" }, { at: { x: 1, y: 1 }, facing: "sideways" as never }),
    ).toThrow(/unknown facing "sideways"/);
    expect(world.game.actors.moth?.name).toBe("Moth");
    expect(world.state.actors.moth).toMatchObject({ x: 2, y: 0, facing: "left" });
    expect(() => world.actorViews()).not.toThrow();
  });

  it("does not cancel an in-flight walk when addActor() rejects an unknown facing", async () => {
    const world = new World(flatGame);
    world.start();
    const walking = world.walk("hero", { x: 3, y: 1 });
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();

    expect(() =>
      world.addActor("hero", { name: "Hero", sprite: "hero", speed: 8 }, { at: { x: 0, y: 0 }, facing: "sideways" as never }),
    ).toThrow(/unknown facing "sideways"/);
    expect(await settle(world, walking)).toBe(true);
    expect(world.tileOf("hero")).toEqual({ x: 3, y: 1 });
  });

  it("rejects an unknown facing in a room actor placement before creating the world", () => {
    const badRoom: RoomDef = {
      ...flatRoom,
      actors: { moth: { at: { x: 2, y: 0 }, facing: "sideways" as never } },
    };
    const game = defineGame({ ...flatGame, rooms: { r: badRoom } });
    expect(() => new World(game)).toThrow(/unknown facing "sideways"/);
  });

  it("rejects an unknown facing in a start entry and in a goto entry without moving the player", async () => {
    const badStart: RoomDef = {
      ...flatRoom,
      entries: { start: { at: { x: 0, y: 0 }, facing: "sideways" as never } },
    };
    expect(() => new World(defineGame({ ...flatGame, rooms: { r: badStart } }))).toThrow(/unknown facing "sideways"/);

    const badDestination: RoomDef = {
      ...nextRoom,
      entries: { ...nextRoom.entries, side: { at: { x: 1, y: 0 }, facing: "sideways" as never } },
    };
    const world = new World(defineGame({ ...twoRoomGame, rooms: { r: flatRoom, next: badDestination } }));
    world.start();
    await expect(world.goto("next", "side")).rejects.toThrow(/unknown facing "sideways"/);
    expect(world.room.id).toBe("r");
    expect(world.state.actors.hero).toMatchObject({ room: "r", x: 0, y: 0, facing: "down" });
    expect(() => world.actorViews()).not.toThrow();
  });

  it("rejects a save with an unknown actor facing and leaves the current world intact", () => {
    const world = new World(flatGame);
    world.start();
    world.setFlag("kept", true);
    const saved = world.serialize();
    saved.actors.ghost = { room: "r", x: 1, y: 1, facing: "sideways" as never, visible: true };
    expect(() => world.load(saved)).toThrow(/unknown facing "sideways"/);
    expect(world.flag("kept")).toBe(true);
    expect(world.state.actors.ghost).toBeUndefined();
    expect(() => world.actorViews()).not.toThrow();
  });

  it("keeps valid facings working for room actors, entries, addActor(), and goto()", async () => {
    for (const facing of ["up", "down", "left", "right", "up-left", "up-right", "down-left", "down-right"] as const) {
      const world = new World(twoRoomGame);
      world.start();
      world.addActor("ghost", { name: "Ghost", sprite: "ghost" }, { at: { x: 1, y: 1 }, facing });
      expect(world.state.actors.ghost?.facing).toBe(facing);
      expect(world.state.actors.moth?.facing).toBe("left");
      await world.goto("next", "side");
      expect(world.state.actors.hero?.facing).toBe("up");
      expect(() => world.actorViews()).not.toThrow();
    }
  });
});
