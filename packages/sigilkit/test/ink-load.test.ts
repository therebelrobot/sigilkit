import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";
import { InkRunner } from "../src/story/index";
import { compileInk } from "../src/story/vite";

const source = `
VAR door_open = false

=== scene ===
Moth: first
Moth: second
~ door_open = true
Hero: third
-> END

=== talk ===
Moth: Well?
* [Ask about the lamp] Moth: It used to be brighter.
* [Open the door]
  ~ door_open = true
  Hero: Done.
- -> END

=== after ===
Hero: after
-> END
`;

const game = defineGame({
  title: "ink load",
  resolution: { width: 160, height: 16 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 }, moth: { name: "Moth", sprite: "moth" } },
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
});

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe("loading a save during Ink dialog", () => {
  it("does not let the replaced handler advance the loaded story", async () => {
    const w = new World(game);
    w.start();
    const runner = new InkRunner(w, compileInk(source));
    let settled = false;
    void w.runHandler("scene", { world: w, target: "moth", verb: "talk" }).then(() => (settled = true));
    await flush();
    expect(w.ui.get().line?.text).toBe("first");

    w.load(w.serialize());
    await flush();

    expect(settled).toBe(true);
    expect(w.ui.get().line).toBeNull();
    expect(w.flag("door_open")).toBeUndefined();
    expect(runner.story.variablesState["door_open" as never]).toBe(false);

    let fresh = false;
    void w.runHandler("after", { world: w, target: "moth", verb: "talk" }).then(() => (fresh = true));
    await flush();
    expect(w.ui.get().line?.text).toBe("after");
    w.advance();
    await flush();
    expect(fresh).toBe(true);
    expect(w.ui.get().line).toBeNull();
  });

  it("settles a pending Ink choice without choosing an invalid index", async () => {
    const w = new World(game);
    w.start();
    const runner = new InkRunner(w, compileInk(source));
    const errors: string[] = [];
    w.events.on("error", ({ error }) => errors.push(error instanceof Error ? error.message : String(error)));

    void w.runHandler("talk", { world: w, target: "moth", verb: "talk" });
    await flush();
    expect(w.ui.get().line?.text).toBe("Well?");
    w.advance();
    await flush();
    expect(w.ui.get().choices.map((c) => c.text)).toEqual(["Ask about the lamp", "Open the door"]);

    w.load(w.serialize());
    await flush();

    expect(errors).toEqual([]);
    expect(w.ui.get().choices).toEqual([]);
    expect(runner.story.currentChoices.map((c) => c.text)).toEqual(["Ask about the lamp", "Open the door"]);
  });
});
