import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

const flatRoom: RoomDef = {
  id: "r",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["....", "...."],
  entries: { start: { at: { x: 0, y: 0 } } },
  actors: { npc: { at: { x: 3, y: 1 } } },
  hotspots: [],
};

const flatGame = defineGame({
  title: "place level validation",
  resolution: { width: 160, height: 80 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8 },
    npc: { name: "NPC", sprite: "npc", speed: 8 },
  },
  rooms: { r: flatRoom },
});

const stackedRoom: RoomDef = {
  id: "stacked",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  baseLevel: "deck",
  walkmap: ["....", "...."],
  levels: [{ id: "upper", elevation: 16, walkmap: ["....", "...."] }],
  entries: { start: { at: { x: 0, y: 0 } } },
  hotspots: [],
};

const stackedGame = defineGame({
  title: "place level validation stacked",
  resolution: { width: 160, height: 80 },
  player: "hero",
  startRoom: "stacked",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8 },
    cat: { name: "Cat", sprite: "cat" },
  },
  rooms: { stacked: stackedRoom },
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

describe("validating levels in place() and addActor()", () => {
  it("rejects an unknown level in place() without mutating the actor or breaking actorViews()", async () => {
    const world = new World(flatGame);
    world.start();
    const walking = world.walk("hero", { x: 2, y: 1 });
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();

    expect(() => world.place("hero", { x: 1, y: 1, level: "bogus" })).toThrow('room "r" has no level "bogus"');
    expect(world.state.actors.hero?.level).toBeUndefined();
    expect(() => world.actorViews()).not.toThrow();
    expect(await settle(world, walking)).toBe(true);
    expect(world.tileOf("hero")).toEqual({ x: 2, y: 1 });
  });

  it("rejects an unknown level through the place command", async () => {
    const world = new World(flatGame);
    world.start();
    await expect(world.command("place hero 1 1 missing")).rejects.toThrow('room "r" has no level "missing"');
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 0 });
    expect(world.state.actors.hero?.level).toBeUndefined();
    expect(() => world.actorViews()).not.toThrow();
  });

  it("rejects an unknown level in addActor() before adding or replacing an actor", () => {
    const world = new World(flatGame);
    world.start();

    expect(() =>
      world.addActor("ghost", { name: "Ghost", sprite: "ghost" }, { at: { x: 1, y: 1 }, level: "bogus" }),
    ).toThrow('room "r" has no level "bogus"');
    expect(world.state.actors.ghost).toBeUndefined();
    expect(world.game.actors.ghost).toBeUndefined();

    expect(() =>
      world.addActor("npc", { name: "Imposter", sprite: "imposter" }, { at: { x: 1, y: 1 }, level: "bogus" }),
    ).toThrow('room "r" has no level "bogus"');
    expect(world.game.actors.npc?.name).toBe("NPC");
    expect(world.tileOf("npc")).toEqual({ x: 3, y: 1 });
    expect(world.state.actors.npc?.level).toBeUndefined();
    expect(() => world.actorViews()).not.toThrow();
  });

  it("keeps valid raised levels, omits level to stay put, and respects a custom base level", () => {
    const world = new World(stackedGame);
    world.start();

    world.place("hero", { x: 2, y: 1, level: "upper" });
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.actorViews().find((view) => view.id === "hero")?.elevation).toBe(16);

    world.place("hero", { x: 1, y: 1 });
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.tileOf("hero")).toEqual({ x: 1, y: 1 });

    expect(() => world.place("hero", { x: 0, y: 0, level: "ground" })).toThrow('room "stacked" has no level "ground"');
    expect(world.levelOf("hero")).toBe("upper");
    expect(world.tileOf("hero")).toEqual({ x: 1, y: 1 });

    world.place("hero", { x: 0, y: 1, level: "deck" });
    expect(world.levelOf("hero")).toBe("deck");
    expect(world.tileOf("hero")).toEqual({ x: 0, y: 1 });

    world.addActor("ghost", { name: "Ghost", sprite: "ghost" }, { at: { x: 3, y: 0 }, level: "upper" });
    expect(world.levelOf("ghost")).toBe("upper");
    expect(world.state.actors.ghost?.level).toBe("upper");

    world.addActor("cat", { name: "Cat", sprite: "cat" }, { at: { x: 2, y: 0 } });
    expect(world.levelOf("cat")).toBe("deck");
    expect(world.state.actors.cat?.level).toBeUndefined();

    expect(() =>
      world.addActor("owl", { name: "Owl", sprite: "owl" }, { at: { x: 1, y: 0 }, level: "ground" }),
    ).toThrow('room "stacked" has no level "ground"');
    expect(world.state.actors.owl).toBeUndefined();
  });
});
