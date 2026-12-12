import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

const game = defineGame({
  title: "teleport",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8 },
    npc: { name: "NPC", sprite: "npc", speed: 8 },
  },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["..........", "..........", ".........."],
      entries: { start: { at: { x: 0, y: 1 } } },
      actors: { npc: { at: { x: 9, y: 1 } } },
      hotspots: [],
    },
  },
});

/** Step world time until a promise settles. */
async function run<T>(world: World, p: Promise<T>, maxMs = 2000): Promise<T> {
  let done = false;
  let value!: T;
  void p.then((v) => {
    done = true;
    value = v;
  });
  for (let t = 0; t < maxMs && !done; t += 16) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
  if (!done) throw new Error("timed out");
  return value;
}

describe("teleporting a walking actor", () => {
  it("keeps the placed tile and settles the interrupted walk false", async () => {
    const w = new World(game);
    w.start();
    const walking = w.walk("hero", { x: 5, y: 1 });
    w.update(16);
    await Promise.resolve();

    w.place("hero", { x: 8, y: 1 });
    expect(w.tileOf("hero")).toEqual({ x: 8, y: 1 });

    expect(await run(w, walking)).toBe(false);
    expect(w.tileOf("hero")).toEqual({ x: 8, y: 1 });
  });

  it("settles the walk of an actor removed mid-walk", async () => {
    const w = new World(game);
    w.start();
    const walking = w.walk("npc", { x: 2, y: 1 });
    w.update(16);
    await Promise.resolve();

    w.removeActor("npc");
    expect(await run(w, walking)).toBe(false);
    expect(w.state.actors.npc).toBeUndefined();
  });

  it("can walk again after a teleport", async () => {
    const w = new World(game);
    w.start();
    const first = w.walk("hero", { x: 5, y: 1 });
    w.update(16);
    await Promise.resolve();
    w.place("hero", { x: 8, y: 1 });
    await run(w, first);

    expect(await run(w, w.walk("hero", { x: 6, y: 1 }))).toBe(true);
    expect(w.tileOf("hero")).toEqual({ x: 6, y: 1 });
  });

  it("leaves placing an idle actor unchanged", async () => {
    const w = new World(game);
    w.start();
    w.place("hero", { x: 3, y: 2 });
    expect(w.tileOf("hero")).toEqual({ x: 3, y: 2 });
    expect(await run(w, w.walk("hero", { x: 4, y: 2 }))).toBe(true);
  });
});
