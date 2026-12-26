import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";
import { InkRunner } from "../src/story/index";
import { compileInk } from "../src/story/vite";

const source = `
VAR mood = false

=== visit ===
{mood:seen again|fresh visit}
~ mood = true
-> END

=== slow ===
Hero: first
Hero: stale after the load
>>> set stale_cmd true
-> END
`;

const game = defineGame({
  title: "ink reset on load",
  resolution: { width: 160, height: 80 },
  player: "hero",
  startRoom: "r",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8 },
    moth: { name: "Moth", sprite: "moth" },
  },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["...."],
      entries: { start: { at: { x: 0, y: 0 } } },
      hotspots: [],
    },
  },
  flags: { mood: false },
});

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe("loading a state without a script blob", () => {
  it("resets Ink globals when loading a new-game state", async () => {
    const world = new World(game);
    world.start();
    const runner = new InkRunner(world, compileInk(source), { syncFlags: false });
    const lines: string[] = [];
    world.ui.subscribe(() => {
      const line = world.ui.get().line;
      if (line) lines.push(line.text);
    });

    const firstVisit = world.runHandler("visit", { world, target: "moth", verb: "talk" });
    await flush();
    expect(world.ui.get().line?.text).toBe("fresh visit");
    world.advance();
    await firstVisit;
    expect(runner.story.variablesState["mood"]).toBe(true);

    world.load(World.initialState(game));
    expect(runner.story.variablesState["mood"]).toBe(false);

    const secondVisit = world.runHandler("visit", { world, target: "moth", verb: "talk" });
    await flush();
    expect(world.ui.get().line?.text).toBe("fresh visit");
    world.advance();
    await secondVisit;
    expect(lines).toEqual(["fresh visit", "fresh visit"]);
  });

  it("ends a pending Ink run instead of advancing the loaded game", async () => {
    const world = new World(game);
    world.start();
    new InkRunner(world, compileInk(source), { syncFlags: false });
    const lines: string[] = [];
    const errors: unknown[] = [];
    world.ui.subscribe(() => {
      const line = world.ui.get().line;
      if (line) lines.push(line.text);
    });
    world.events.on("error", ({ error }) => errors.push(error));

    const slow = world.runHandler("slow", { world, target: "moth", verb: "talk" });
    await flush();
    expect(world.ui.get().line?.text).toBe("first");

    world.load(World.initialState(game));
    expect(world.ui.get().line).toBeNull();
    await flush();

    expect(world.ui.get().line).toBeNull();
    expect(world.flag("stale_cmd")).toBeUndefined();
    expect(lines).toEqual(["first"]);
    expect(errors).toEqual([]);
    await slow;

    const fresh = world.runHandler("visit", { world, target: "moth", verb: "talk" });
    await flush();
    expect(world.ui.get().line?.text).toBe("fresh visit");
    world.advance();
    await fresh;
  });

  it("seeds declared Ink globals from the loaded world flags on reset", async () => {
    const world = new World(game);
    world.start();
    new InkRunner(world, compileInk(source));

    world.load({ ...World.initialState(game), flags: { mood: true } });
    expect(world.flag("mood")).toBe(true);

    const visit = world.runHandler("visit", { world, target: "moth", verb: "talk" });
    await flush();
    expect(world.ui.get().line?.text).toBe("seen again");
    world.advance();
    await visit;
  });
});
