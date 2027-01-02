import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";
import { arrivalQuery, resolveArrival } from "../src/net/arrival";

const tower: RoomDef = {
  id: "tower",
  projection: "isometric",
  directions: 8,
  tile: { width: 32, height: 16 },
  walkmap: ["......", "..####", "......", "......"],
  levels: [
    { id: "upper", elevation: 24, walkmap: ["      ", " ..... ", " ......", "      "] },
  ],
  stairs: [{ to: "upper", steps: [{ x: 5, y: 3 }], top: { x: 5, y: 2 } }],
  entries: {
    start: { at: { x: 0, y: 3 } },
    roof: { at: { x: 3, y: 2 }, level: "upper" },
  },
  hotspots: [],
};

const game = defineGame({
  title: "reconnect level",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "tower",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8, height: 24 },
  },
  rooms: { tower },
});

function startedWorld() {
  const world = new World(game, { autoAdvanceMs: 1 });
  world.start();
  return world;
}

const params = (query: Record<string, string>) => new URLSearchParams(query);

describe("reconnect placement on levels", () => {
  it("query carries the player's tile and level", () => {
    const world = startedWorld();
    world.place("hero", { x: 2, y: 2, level: "upper" });
    expect(arrivalQuery(world)).toEqual({ x: "2", y: "2", level: "upper" });
  });

  it("places a reconnecting upper-level player on that level at the same tile", () => {
    const world = startedWorld();
    expect(resolveArrival(world, params({ x: "2", y: "1", level: "upper" }))).toEqual({
      at: { x: 2, y: 1 },
      level: "upper",
    });
  });

  it("falls back to that level's entry when the tile is invalid there", () => {
    const world = startedWorld();
    expect(resolveArrival(world, params({ x: "99", y: "1", level: "upper" }))).toEqual({
      at: { x: 3, y: 2 },
      level: "upper",
    });
  });

  it("falls back to the base-level tile check for an invalid or missing level", () => {
    const world = startedWorld();
    expect(resolveArrival(world, params({ x: "1", y: "1", level: "attic" }))).toEqual({ at: { x: 1, y: 1 } });
    expect(resolveArrival(world, params({ x: "1", y: "1" }))).toEqual({ at: { x: 1, y: 1 } });
  });

  it("keeps the base-level entry fallback for an invalid level and blocked tile", () => {
    const world = startedWorld();
    expect(resolveArrival(world, params({ x: "2", y: "1", level: "attic" }))).toEqual({ at: { x: 0, y: 3 } });
    expect(resolveArrival(world, params({ x: "2", y: "1" }))).toEqual({ at: { x: 0, y: 3 } });
  });

  it("keeps the existing base-level behaviour for explicit ground coordinates", () => {
    const world = startedWorld();
    expect(resolveArrival(world, params({ x: "1", y: "1", level: "ground" }))).toEqual({ at: { x: 1, y: 1 } });
  });

  it("rejects a tile with too little headroom on that level", () => {
    const low: RoomDef = {
      ...tower,
      id: "low",
      levels: [{ id: "upper", elevation: 16, walkmap: ["      ", " ..... ", " ......", "      "] }],
      entries: { start: { at: { x: 0, y: 3 } } },
    };
    const lowGame = defineGame({
      title: "low clearance",
      resolution: { width: 320, height: 180 },
      player: "hero",
      startRoom: "low",
      actors: { hero: { name: "Hero", sprite: "hero", speed: 8, height: 24 } },
      rooms: { low },
    });
    const world = new World(lowGame, { autoAdvanceMs: 1 });
    world.start();
    expect(resolveArrival(world, params({ x: "2", y: "2", level: "ground" }))).toEqual({ at: { x: 0, y: 3 } });
    expect(resolveArrival(world, params({ x: "2", y: "2", level: "upper" }))).toEqual({
      at: { x: 2, y: 2 },
      level: "upper",
    });
  });
});
