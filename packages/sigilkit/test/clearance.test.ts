import { describe, expect, it } from "vitest";
import { defineGame, RoomLayout, World, type RoomDef } from "../src/core/index";

const room: RoomDef = {
  id: "loft",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: [".......", ".......", ".......", "......."],
  levels: [{ id: "loft", elevation: 24, walkmap: ["        ", "        ", "   .  . ", "        "] }],
  stairs: [{ to: "loft", steps: [{ x: 6, y: 3 }], top: { x: 6, y: 2 } }],
  entries: { start: { at: { x: 3, y: 3 } } },
  hotspots: [],
};

const withDoor = (): RoomDef => ({
  ...room,
  doors: [{ id: "trapdoor", level: "loft", tiles: [{ x: 3, y: 2 }], openWhen: "trapdoor_open" }],
});

const makeWorld = (definition: RoomDef = withDoor()): World => {
  const game = defineGame({
    title: "clearance",
    resolution: { width: 320, height: 180 },
    player: "hero",
    startRoom: definition.id,
    actors: {
      hero: { name: "Hero", sprite: "hero", speed: 8, height: 32 },
      mouse: { name: "Mouse", sprite: "mouse", speed: 8, height: 16 },
    },
    rooms: { [definition.id]: definition },
  });
  const world = new World(game);
  world.start();
  return world;
};

describe("clearance under a raised floor", () => {
  it("is unchanged by a door on that floor being shut", () => {
    const world = makeWorld();
    expect(world.isDoorOpen("trapdoor")).toBe(false);
    expect(world.layout.walkable("loft", 3, 2)).toBe(false);
    expect(world.layout.clearanceAt("ground", 3, 2)).toBe(24);
  });

  it("blocks a two-block actor from the tile below, whether the door is shut or open", () => {
    const world = makeWorld();
    expect(world.fits("hero", { x: 3, y: 2 }, "ground")).toBe(false);
    world.setFlag("trapdoor_open", true);
    expect(world.fits("hero", { x: 3, y: 2 }, "ground")).toBe(false);
  });

  it("still lets a one-block actor under the floor", () => {
    const world = makeWorld();
    expect(world.fits("mouse", { x: 3, y: 2 }, "ground")).toBe(true);
  });

  it("keeps the tile out of a tall actor's stick-step when the door is shut", () => {
    const world = makeWorld();
    world.place("hero", { x: 3, y: 3 });
    const below = world.screenOf({ x: 3, y: 2 });
    const here = world.screenOf({ x: 3, y: 3 });
    expect(world.stepToward("hero", { x: below.x - here.x, y: below.y - here.y })).toBeNull();
  });

  it("is unchanged by setWalkable blocking a tile on that floor", () => {
    const layout = new RoomLayout(room);
    expect(layout.clearanceAt("ground", 3, 2)).toBe(24);
    layout.setWalkable("loft", 3, 2, false);
    expect(layout.clearanceAt("ground", 3, 2)).toBe(24);
  });
});
