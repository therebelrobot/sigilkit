import { describe, expect, it } from "vitest";
import { defineGame, World, type RoomDef } from "../src/core/index";
import { InkRunner } from "../src/story/index";
import { compileInk } from "../src/story/vite";

const source = `
=== slow ===
Hero: first
>>> wait 500
Hero: stale after wait
-> END

=== stuck ===
>>> stall
Hero: stale after stall
-> END

=== late_fail ===
>>> failLate
Hero: stale after fail
-> END

=== bad_command ===
>>> nope
-> END

=== quick ===
Hero: quick
-> END
`;

const room: RoomDef = {
  id: "r",
  projection: "orthogonal",
  tile: { width: 16, height: 16 },
  walkmap: ["...."],
  entries: { start: { at: { x: 0, y: 0 } } },
  hotspots: [
    { id: "slow", name: "Slow", shape: { rect: [0, 0, 16, 16] }, verbs: { look: "slow" } },
    { id: "quick", name: "Quick", shape: { rect: [0, 0, 16, 16] }, verbs: { look: "quick" } },
  ],
};

const game = defineGame({
  title: "ink load commands",
  resolution: { width: 160, height: 16 },
  player: "hero",
  startRoom: "r",
  actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
  rooms: { r: room },
});

const flush = async (count = 20) => {
  for (let i = 0; i < count; i++) await Promise.resolve();
};

function startedWorld() {
  const world = new World(game);
  world.start();
  const runner = new InkRunner(world, compileInk(source), { syncFlags: false });
  const errors: string[] = [];
  world.events.on("error", ({ error }) => errors.push(error instanceof Error ? error.message : String(error)));
  const lines: string[] = [];
  world.ui.subscribe(() => {
    const line = world.ui.get().line;
    if (line && lines.at(-1) !== line.text) lines.push(line.text);
  });
  return { world, runner, errors, lines };
}

describe("loading while an Ink command is pending", () => {
  it("releases the queue after loading during >>> wait, so a new handler runs", async () => {
    const { world, errors, lines } = startedWorld();
    let slowSettled = false;
    const slow = world.interact("slow", "look").then(() => (slowSettled = true));
    await flush();
    expect(world.ui.get().line?.text).toBe("first");

    world.advance();
    await flush();
    expect(world.ui.get().line).toBeNull();
    expect(world.ui.get().busy).toBe(true);

    world.load(world.serialize());
    expect(world.ui.get().busy).toBe(false);
    await flush();
    expect(slowSettled).toBe(true);

    const quick = world.interact("quick", "look");
    await flush();
    expect(world.ui.get().line?.text).toBe("quick");
    expect(world.ui.get().busy).toBe(true);

    world.advance();
    await flush();
    await quick;
    expect(world.ui.get().busy).toBe(false);
    expect(errors).toEqual([]);
    expect(lines).toEqual(["first", "quick"]);
    expect(lines).not.toContain("stale after wait");
    await slow;
  });

  it("releases the queue after loading during a never-settling custom command", async () => {
    const { world, errors, lines } = startedWorld();
    world.commands.set("stall", () => new Promise<void>(() => {}));
    let stuckSettled = false;
    const stuck = world.runHandler("stuck", { world, target: "t", verb: "look" }).then(() => (stuckSettled = true));
    await flush();
    expect(stuckSettled).toBe(false);

    world.load(world.serialize());
    await flush();
    expect(stuckSettled).toBe(true);

    const quick = world.runHandler("quick", { world, target: "t", verb: "look" });
    await flush();
    expect(world.ui.get().line?.text).toBe("quick");
    world.advance();
    await flush();
    await quick;
    expect(errors).toEqual([]);
    expect(lines).toEqual(["quick"]);
    await stuck;
  });

  it("drops a replaced command's late rejection without an error event", async () => {
    const { world, errors } = startedWorld();
    let fail!: (error: Error) => void;
    world.commands.set("failLate", () => new Promise<void>((_, reject) => (fail = reject)));
    const run = world.runHandler("late_fail", { world, target: "t", verb: "look" });
    await flush();
    expect(fail).toBeTypeOf("function");

    world.load(world.serialize());
    await flush();
    fail(new Error("late failure"));
    await flush();
    await run;
    expect(errors).toEqual([]);
  });

  it("still reports an ordinary command error in the current session", async () => {
    const { world, errors } = startedWorld();
    await world.runHandler("bad_command", { world, target: "t", verb: "look" });
    await flush();
    expect(errors).toEqual(['unknown command "nope"']);
  });
});
