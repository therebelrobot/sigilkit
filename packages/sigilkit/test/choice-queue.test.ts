import { describe, expect, it } from "vitest";
import { defineGame, World } from "../src/core/index";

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
      entries: { start: { at: { x: 0, y: 0 } } },
      hotspots: [],
    },
  },
});

const hotspotGame = defineGame({
  ...game,
  rooms: {
    r: {
      ...game.rooms.r,
      hotspots: [
        {
          id: "radio",
          name: "Radio",
          shape: { rect: [0, 0, 16, 16] },
          verbs: {
            look: async ({ world }) => {
              await world.ask([{ index: 0, text: "Tune" }, { index: 1, text: "Stop" }]);
            },
          },
        },
      ],
    },
  },
});

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("overlapping choice prompts", () => {
  it("shows two overlapping questions in ask order and settles both handlers", async () => {
    const w = new World(game);
    w.start();
    const events: string[] = [];
    const area = w.runHandler(
      async ({ world }) => {
        const i = await world.ask([{ index: 0, text: "Stay" }, { index: 1, text: "Leave" }]);
        events.push(`area:${i}`);
      },
      { world: w, target: "nook", verb: "enter" },
    );
    const radio = w.runHandler(
      async ({ world }) => {
        const i = await world.ask([{ index: 0, text: "Look closer" }, { index: 1, text: "Leave it" }]);
        events.push(`radio:${i}`);
      },
      { world: w, target: "radio", verb: "look" },
    );

    await flush();
    expect(w.ui.get().choices.map((c) => c.text)).toEqual(["Stay", "Leave"]);

    w.choose(1);
    await flush();
    expect(events).toEqual(["area:1"]);
    expect(w.ui.get().choices.map((c) => c.text)).toEqual(["Look closer", "Leave it"]);

    w.choose(0);
    await flush();
    expect(events).toEqual(["area:1", "radio:0"]);
    expect(w.ui.get().choices).toEqual([]);
    await area;
    await radio;
  });

  it("shows a line said under queued questions after the last answer", async () => {
    const w = new World(game);
    w.start();
    const first = w.ask([{ index: 0, text: "one" }, { index: 1, text: "two" }]);
    const second = w.ask([{ index: 0, text: "three" }, { index: 1, text: "four" }]);
    const line = w.say(null, "after both");
    await flush();

    expect(w.ui.get().choices.map((c) => c.text)).toEqual(["one", "two"]);
    w.choose(1);
    await flush();
    expect(w.ui.get().choices.map((c) => c.text)).toEqual(["three", "four"]);
    expect(w.ui.get().line).toBeNull();

    w.choose(0);
    await flush();
    expect(await first).toBe(1);
    expect(await second).toBe(0);
    expect(w.ui.get().choices).toEqual([]);
    expect(w.ui.get().line?.text).toBe("after both");
    w.advance();
    await flush();
    await line;
    expect(w.ui.get().line).toBeNull();
  });

  it("keeps a queued question when an interaction's busy guard ends", async () => {
    const w = new World(hotspotGame);
    w.start();
    let picked: number | null = null;
    const interaction = w.interact("radio", "look");
    const other = w.runHandler(
      async ({ world }) => {
        picked = await world.ask([{ index: 0, text: "Other" }]);
      },
      { world: w, target: "nook", verb: "enter" },
    );
    await flush();
    expect(w.ui.get().choices.map((c) => c.text)).toEqual(["Tune", "Stop"]);

    w.choose(1);
    await interaction;
    await flush();
    expect(w.ui.get().busy).toBe(false);
    expect(w.ui.get().choices.map((c) => c.text)).toEqual(["Other"]);

    w.choose(0);
    await other;
    expect(picked).toBe(0);
    expect(w.ui.get().choices).toEqual([]);
  });
});
