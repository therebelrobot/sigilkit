import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

const room: RoomDef = {
  id: "r",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["..........", "..........", ".........."],
  levels: [{ id: "upper", elevation: 16, walkmap: ["..........", "..........", ".........."] }],
  entries: { start: { at: { x: 0, y: 1 } } },
  hotspots: [],
};

const otherRoom: RoomDef = {
  id: "other",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["..........", "..........", ".........."],
  entries: { start: { at: { x: 0, y: 1 } } },
  hotspots: [],
};

const game = defineGame({
  title: "replace actors",
  resolution: { width: 160, height: 80 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8, height: 16 },
    npc: { name: "NPC", sprite: "npc", speed: 8, height: 16 },
  },
  rooms: { r: room, other: otherRoom },
});

async function tick(world: World, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
}

describe("addActor replacement", () => {
  it("replaces an actor already on the grid immediately, including its level and facing", () => {
    const world = new World(game);
    world.start();
    const added: string[] = [];
    world.events.on("actorAdded", ({ actor }) => added.push(actor));

    world.addActor("npc", { name: "NPC", sprite: "npc" }, { at: { x: 1, y: 1 }, facing: "left" });
    expect(world.tileOf("npc")).toEqual({ x: 1, y: 1 });
    expect(world.levelOf("npc")).toBe("ground");

    world.addActor("npc", { name: "NPC", sprite: "npc2" }, { at: { x: 3, y: 2 }, facing: "right", level: "upper" });

    expect(world.tileOf("npc")).toEqual({ x: 3, y: 2 });
    expect(world.levelOf("npc")).toBe("upper");
    expect(world.state.actors.npc).toMatchObject({ x: 3, y: 2, facing: "right", level: "upper" });
    expect(added).toEqual(["npc", "npc"]);
  });

  it("cancels an in-flight walk and keeps the new placement", async () => {
    const world = new World(game);
    world.start();
    world.addActor("npc", { name: "NPC", sprite: "npc", speed: 8, height: 16 }, { at: { x: 1, y: 1 } });
    let arrived: boolean | undefined;
    const walking = world.walk("npc", { x: 8, y: 1 }).then((value) => (arrived = value));
    await tick(world, 3);
    expect(world.actorViews().find((view) => view.id === "npc")?.moving).toBe(true);

    world.addActor("npc", { name: "NPC", sprite: "npc", speed: 8, height: 16 }, { at: { x: 1, y: 3 } });
    await tick(world, 100);
    await walking;

    expect(arrived).toBe(false);
    expect(world.tileOf("npc")).toEqual({ x: 1, y: 3 });
    expect(world.state.actors.npc).toMatchObject({ x: 1, y: 3 });
  });

  it("uses the replacement definition's speed", async () => {
    const world = new World(game);
    world.start();
    world.addActor("npc", { name: "NPC", sprite: "npc", speed: 1, height: 16 }, { at: { x: 1, y: 1 } });
    world.addActor("npc", { name: "NPC", sprite: "npc", speed: 16, height: 16 }, { at: { x: 1, y: 1 } });

    let settled = false;
    void world.walk("npc", { x: 2, y: 1 }).then(() => (settled = true));
    await tick(world, 40); // 640 ms: the old speed of 1 would still be walking (1000 ms)

    expect(settled).toBe(true);
    expect(world.tileOf("npc")).toEqual({ x: 2, y: 1 });
  });

  it("removes the old grid character when replaced into another room", async () => {
    const world = new World(game);
    world.start();
    world.addActor("npc", { name: "NPC", sprite: "npc" }, { at: { x: 1, y: 1 } });
    world.addActor("npc", { name: "NPC", sprite: "npc" }, { at: { x: 6, y: 2 } }, "other");

    expect(world.actorsInRoom()).toEqual(["hero"]);
    expect(world.tileOf("npc")).toEqual({ x: 6, y: 2 });
    expect(world.state.actors.npc).toMatchObject({ room: "other", x: 6, y: 2 });

    let arrived: boolean | undefined;
    void world.walk("hero", { x: 2, y: 1 }).then((value) => (arrived = value));
    await tick(world, 100);
    expect(arrived).toBe(true);
    expect(world.tileOf("hero")).toEqual({ x: 2, y: 1 });
  });
});
