import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";

const nookRoom: RoomDef = {
  id: "room",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["....."],
  areamap: ["  AA "],
  areas: [
    {
      id: "nook",
      key: "A",
      onEnter: async ({ world }) => {
        await world.wait(50);
        world.setFlag("entered", true);
      },
    },
  ],
  entries: { start: { at: { x: 0, y: 0 } } },
  hotspots: [
    {
      id: "btn",
      name: "Button",
      shape: { rect: [0, 0, 16, 16] },
      verbs: { look: ({ world }) => world.setFlag("clicked", true) },
    },
  ],
};

const game = defineGame({
  title: "area onEnter busy",
  resolution: { width: 160, height: 16 },
  player: "hero",
  startRoom: "room",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  rooms: { room: nookRoom },
});

async function tick(world: World, count = 1): Promise<void> {
  for (let i = 0; i < count; i++) {
    world.update(16);
    for (let j = 0; j < 10; j++) await Promise.resolve();
  }
}

describe("area onEnter busy guard", () => {
  it("keeps the world busy while an area's async onEnter runs and blocks input", async () => {
    const world = new World(game);
    world.start();

    void world.walk("hero", { x: 3, y: 0 });
    for (let i = 0; i < 100 && world.areaOf()?.id !== "nook"; i++) await tick(world);

    expect(world.areaOf()?.id).toBe("nook");
    expect(world.ui.get().busy).toBe(true);
    expect(world.flag("entered")).toBeUndefined();

    await world.activate({ x: 4, y: 4 }, "look");
    expect(world.flag("clicked")).toBeUndefined();

    await tick(world, 3);
    expect(world.ui.get().busy).toBe(true);

    await tick(world, 2);
    expect(world.flag("entered")).toBe(true);
    expect(world.ui.get().busy).toBe(false);

    await world.activate({ x: 4, y: 4 }, "look");
    expect(world.flag("clicked")).toBe(true);
  });

  it("does not clear busy early when an area onEnter changes rooms", async () => {
    let world: World;
    const targetRoom: RoomDef = {
      id: "next",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["....."],
      entries: { start: { at: { x: 0, y: 0 } } },
      hotspots: [
        {
          id: "lever",
          name: "Lever",
          shape: { rect: [0, 0, 16, 16] },
          verbs: { look: ({ world }) => world.setFlag("early_click", true) },
        },
      ],
      onEnter: async ({ world }) => {
        await world.wait(50);
        world.setFlag("next_entered", true);
      },
    };
    const portal = defineGame({
      ...game,
      startRoom: "room",
      rooms: {
        room: {
          ...nookRoom,
          areas: [
            {
              id: "nook",
              key: "A",
              onEnter: async () => {
                await world.goto("next");
              },
            },
          ],
        },
        next: targetRoom,
      },
    });
    world = new World(portal);
    world.start();

    void world.walk("hero", { x: 3, y: 0 });
    for (let i = 0; i < 100 && world.room.id !== "next"; i++) await tick(world);

    expect(world.room.id).toBe("next");
    expect(world.ui.get().busy).toBe(true);
    await world.activate({ x: 4, y: 4 }, "look");
    expect(world.flag("early_click")).toBeUndefined();

    await tick(world, 4);
    expect(world.flag("next_entered")).toBe(true);
    expect(world.ui.get().busy).toBe(false);

    await world.activate({ x: 4, y: 4 }, "look");
    expect(world.flag("early_click")).toBe(true);
  });

  it("clears busy and emits error when an area onEnter throws", async () => {
    const failing = defineGame({
      ...game,
      rooms: {
        room: {
          ...nookRoom,
          areas: [
            {
              id: "nook",
              key: "A",
              onEnter: async () => {
                throw new Error("nook failed");
              },
            },
          ],
        },
      },
    });
    const world = new World(failing);
    const errors: unknown[] = [];
    world.events.on("error", ({ error }) => errors.push(error));
    world.start();

    void world.walk("hero", { x: 3, y: 0 });
    for (let i = 0; i < 100 && world.areaOf()?.id !== "nook"; i++) await tick(world);
    await tick(world);

    expect(errors).toHaveLength(1);
    expect(world.ui.get().busy).toBe(false);
  });
});
