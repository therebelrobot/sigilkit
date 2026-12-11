import { defineGame, World } from "../src/core/index";
import { describe, expect, it } from "vitest";
import { InkRunner } from "../src/story/index";
import { compileInk } from "../src/story/vite";

const source = `
EXTERNAL target()

=== slow_scene ===
Hero: first
>>> wait 40
Hero: second
-> END

=== quick_scene ===
Hero: interrupt
-> END

=== slow_target ===
Hero: start {target()}
>>> wait 40
Hero: end {target()}
-> END

=== other_target ===
Hero: other {target()}
-> END
`;

const game = defineGame({
  title: "t",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  rooms: {
    r: {
      id: "r",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["...."],
      hotspots: [],
    },
  },
});

async function drive(world: World, done: () => boolean) {
  for (let i = 0; i < 2000 && !done(); i++) {
    world.update(16);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("InkRunner overlapping handlers", () => {
  it("keeps each knot's lines when a second knot starts mid-scene", async () => {
    const w = new World(game, { autoAdvanceMs: 1 });
    w.start();
    new InkRunner(w, compileInk(source));
    const said: string[] = [];
    w.ui.subscribe(() => {
      const line = w.ui.get().line;
      if (line && said.at(-1) !== `${line.speaker}|${line.text}`) said.push(`${line.speaker}|${line.text}`);
    });
    const ctx = { world: w, target: "lamp", verb: "look" };
    let firstDone = false;
    void w.runHandler("slow_scene", ctx).then(() => (firstDone = true));
    await drive(w, () => said.includes("hero|first"));
    expect(said).toEqual(["hero|first"]);

    let secondDone = false;
    void w.runHandler("quick_scene", ctx).then(() => (secondDone = true));
    await drive(w, () => firstDone && secondDone);
    expect(firstDone).toBe(true);
    expect(secondDone).toBe(true);
    expect(said).toEqual(["hero|first", "hero|second", "hero|interrupt"]);
  });

  it("keeps each knot's script context while another knot is waiting", async () => {
    const w = new World(game, { autoAdvanceMs: 1 });
    w.start();
    new InkRunner(w, compileInk(source));
    const said: string[] = [];
    w.ui.subscribe(() => {
      const line = w.ui.get().line;
      if (line && said.at(-1) !== `${line.speaker}|${line.text}`) said.push(`${line.speaker}|${line.text}`);
    });
    let firstDone = false;
    void w.runHandler("slow_target", { world: w, target: "lamp", verb: "look" }).then(() => (firstDone = true));
    await drive(w, () => said.includes("hero|start lamp"));

    let secondDone = false;
    void w.runHandler("other_target", { world: w, target: "door", verb: "open" }).then(() => (secondDone = true));
    await drive(w, () => firstDone && secondDone);
    expect(said).toEqual(["hero|start lamp", "hero|end lamp", "hero|other door"]);
  });
});
