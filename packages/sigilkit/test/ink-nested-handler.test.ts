import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";
import { InkRunner } from "../src/story/index";
import { compileInk } from "../src/story/vite";

const source = `
VAR found_chest = false

=== go ===
Hero: before
>>> goto b
{found_chest: Hero: after with chest|Hero: after without chest}
-> END

=== b_enter ===
~ found_chest = true
Hero: In b.
-> END

=== ping_scene ===
Hero: before ping
>>> ping
Hero: after ping
-> END

=== pong ===
Hero: pong
-> END
`;

const game = defineGame({
  title: "nested ink handlers",
  resolution: { width: 160, height: 90 },
  player: "hero",
  startRoom: "a",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  rooms: {
    a: { id: "a", projection: "orthogonal", tile: { width: 16, height: 16 }, walkmap: ["...."], hotspots: [] },
    b: {
      id: "b",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["...."],
      hotspots: [],
      onEnter: "b_enter",
    },
  },
});

async function drive(world: World, done: () => boolean): Promise<void> {
  for (let elapsed = 0; elapsed < 2000 && !done(); elapsed += 16) {
    world.update(16);
    await Promise.resolve();
    await Promise.resolve();
  }
}

describe("Ink handlers started by an Ink command", () => {
  it("runs a room's Ink onEnter knot from an Ink goto without deadlocking and resumes the outer knot", async () => {
    const world = new World(game, { autoAdvanceMs: 1 });
    world.start();
    new InkRunner(world, compileInk(source));
    const said: string[] = [];
    world.ui.subscribe(() => {
      const line = world.ui.get().line;
      if (line && said.at(-1) !== `${line.speaker}|${line.text}`) said.push(`${line.speaker}|${line.text}`);
    });
    let done = false;
    void world.runHandler("go", { world, target: "lamp", verb: "use" }).then(() => (done = true));
    await drive(world, () => done);

    expect(done).toBe(true);
    expect(world.room.id).toBe("b");
    expect(world.flag("found_chest")).toBe(true);
    expect(said).toEqual(["hero|before", "hero|In b.", "hero|after with chest"]);
  });

  it("runs a handler started by a custom command and resumes the outer knot", async () => {
    const world = new World(game, { autoAdvanceMs: 1 });
    world.start();
    new InkRunner(world, compileInk(source));
    world.commands.set("ping", async (_args, w) => {
      await w.runHandler("pong", { world: w, target: "lamp", verb: "use" });
    });
    const said: string[] = [];
    world.ui.subscribe(() => {
      const line = world.ui.get().line;
      if (line && said.at(-1) !== `${line.speaker}|${line.text}`) said.push(`${line.speaker}|${line.text}`);
    });
    let done = false;
    void world.runHandler("ping_scene", { world, target: "lamp", verb: "use" }).then(() => (done = true));
    await drive(world, () => done);

    expect(done).toBe(true);
    expect(said).toEqual(["hero|before ping", "hero|pong", "hero|after ping"]);
  });
});
