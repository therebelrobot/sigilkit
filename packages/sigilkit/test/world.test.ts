import { describe, expect, it } from "vitest";
import { defineGame, isometric, orthogonal, tokenize, World } from "../src/core/index";

const game = defineGame({
  title: "test",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "cabin",
  actors: {
    hero: { name: "Hero", sprite: "hero", speed: 8 },
    moth: { name: "Moth", sprite: "moth", verbs: { talk: async ({ world }) => world.say("moth", "hi") } },
  },
  items: { key: { name: "Key", icon: "key", with: { door: async ({ world }) => world.setFlag("door_open", true) } } },
  rooms: {
    cabin: {
      id: "cabin",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["......", ".##...", "......"],
      entries: { start: { at: { x: 0, y: 0 } } },
      actors: { moth: { at: { x: 5, y: 2 } } },
      hotspots: [
        {
          id: "door",
          name: "Door",
          shape: { rect: [80, 0, 16, 16] },
          standAt: { x: 4, y: 0 },
          verbs: { look: async ({ world }) => world.setFlag("looked", true), walk: async ({ world }) => world.goto("meadow") },
        },
      ],
    },
    meadow: {
      id: "meadow",
      projection: "isometric",
      tile: { width: 32, height: 16 },
      walkmap: ["....", "....", "...."],
      entries: { door: { at: { x: 1, y: 1 }, facing: "down" } },
      hotspots: [],
    },
  },
});

/** Step world time until a promise settles. */
async function run<T>(world: World, p: Promise<T>, maxMs = 10_000): Promise<T> {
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

describe("projection", () => {
  it("round-trips orthogonal tiles", () => {
    const p = orthogonal(16, 16, { x: 8, y: 4 });
    const s = p.tileToScreen(3, 2);
    expect(p.screenToTile(s.x, s.y)).toEqual({ x: 3, y: 2 });
  });

  it("round-trips isometric tiles across the grid", () => {
    const p = isometric(32, 16, { x: 100, y: 10 });
    for (let x = 0; x < 6; x++)
      for (let y = 0; y < 6; y++) {
        const s = p.tileToScreen(x, y);
        expect(p.screenToTile(s.x, s.y)).toEqual({ x, y });
      }
    expect(p.depth(2, 3)).toBeGreaterThan(p.depth(2, 2));
  });
});

describe("commands", () => {
  it("keeps quoted text together", () => {
    expect(tokenize('say moth "the door is stuck"')).toEqual(["say", "moth", "the door is stuck"]);
  });
});

describe("face", () => {
  it("rejects an unknown facing from the command without changing the actor", async () => {
    const w = new World(game);
    w.start();
    w.face("hero", "up");
    await expect(w.command("face hero sideways")).rejects.toThrow(/unknown facing "sideways"/);
    expect(w.state.actors.hero?.facing).toBe("up");
    expect(() => w.actorViews()).not.toThrow();
  });

  it("rejects an unknown facing passed directly", () => {
    const w = new World(game);
    w.start();
    expect(() => w.face("hero", "sideways" as never)).toThrow(/unknown facing/);
    expect(w.state.actors.hero?.facing).toBe("down");
  });

  it("does not accept inherited object property names as facings", () => {
    const w = new World(game);
    w.start();
    expect(() => w.face("hero", "toString" as never)).toThrow(/unknown facing/);
    expect(w.state.actors.hero?.facing).toBe("down");
  });

  it("keeps all eight documented facings working", () => {
    const w = new World(game);
    w.start();
    const facings = ["up", "down", "left", "right", "up-left", "up-right", "down-left", "down-right"] as const;
    for (const facing of facings) {
      w.face("hero", facing);
      expect(w.state.actors.hero?.facing).toBe(facing);
      expect(() => w.actorViews()).not.toThrow();
    }
  });

  it("leaves an unknown actor alone", () => {
    const w = new World(game);
    w.start();
    expect(() => w.face("ghost", "up")).not.toThrow();
  });
});

describe("world", () => {
  it("pathfinds around blocked tiles", async () => {
    const w = new World(game);
    w.start();
    expect(await run(w, w.walk("hero", { x: 2, y: 2 }))).toBe(true);
    expect(w.tileOf("hero")).toEqual({ x: 2, y: 2 });
  });

  it("walks to a hotspot's stand point before running its verb", async () => {
    const w = new World(game);
    w.start();
    await run(w, w.activate({ x: 85, y: 5 }, "look"));
    expect(w.tileOf("hero")).toEqual({ x: 4, y: 0 });
    expect(w.flag("looked")).toBe(true);
  });

  it("falls back to a spoken line when a verb has no handler", async () => {
    const w = new World(game, { autoAdvanceMs: 100 });
    w.start();
    const lines: string[] = [];
    w.ui.subscribe(() => {
      const l = w.ui.get().line;
      if (l) lines.push(l.text);
    });
    await run(w, w.interact("door", "take"));
    expect(lines).toEqual(["I can't do that."]);
  });

  it("uses an inventory item on a hotspot", async () => {
    const w = new World(game);
    w.start();
    w.give("key");
    w.holdItem("key");
    await run(w, w.activate({ x: 85, y: 5 }));
    expect(w.flag("door_open")).toBe(true);
    expect(w.ui.get().heldItem).toBeNull();
  });

  it("changes rooms and switches projection", async () => {
    const w = new World(game);
    w.start();
    await run(w, w.command("goto meadow door"));
    expect(w.room.id).toBe("meadow");
    expect(w.projection.kind).toBe("isometric");
    expect(w.tileOf("hero")).toEqual({ x: 1, y: 1 });
    expect(w.actorsInRoom()).toEqual(["hero"]);
  });

  it("round-trips through serialize/load", async () => {
    const w = new World(game);
    w.start();
    await run(w, w.walk("hero", { x: 3, y: 2 }));
    w.give("key");
    const saved = JSON.parse(JSON.stringify(w.serialize()));
    const w2 = new World(game);
    w2.load(saved);
    expect(w2.tileOf("hero")).toEqual({ x: 3, y: 2 });
    expect(w2.has("key")).toBe(true);
  });

  it("cancels pending wait timers when loading a save", async () => {
    const w = new World(game);
    w.start();
    let fired = false;
    void w.wait(100).then(() => {
      fired = true;
      w.setFlag("stale_fired", true);
    });
    w.update(16);
    w.update(16);
    const saved = w.serialize();
    w.load(saved);
    for (let i = 0; i < 20; i++) {
      w.update(16);
      await Promise.resolve();
    }
    expect(fired).toBe(false);
    expect(w.flag("stale_fired")).toBeUndefined();
  });

  it("still resolves waits scheduled after load", async () => {
    const w = new World(game);
    w.start();
    w.load(w.serialize());
    let done = false;
    void w.wait(32).then(() => {
      done = true;
    });
    for (let i = 0; i < 4 && !done; i++) {
      w.update(16);
      await Promise.resolve();
    }
    expect(done).toBe(true);
  });

  it("settles a pending say() line and clears it when loading a save", async () => {
    const w = new World(game, { autoAdvanceMs: 50 });
    w.start();
    let settled = false;
    void w.say(null, "orphan me").then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(w.ui.get().line?.text).toBe("orphan me");
    w.load(w.serialize());
    for (let i = 0; i < 20 && !settled; i++) {
      w.update(16);
      await Promise.resolve();
    }
    expect(settled).toBe(true);
    expect(w.ui.get().line).toBeNull();
  });

  it("settles a pending ask() question and clears choices when loading a save", async () => {
    const w = new World(game);
    w.start();
    let answer: number | null = null;
    void w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }]).then((i) => {
      answer = i;
    });
    await Promise.resolve();
    expect(w.ui.get().choices).toHaveLength(2);
    w.load(w.serialize());
    await Promise.resolve();
    expect(answer).toBe(-1);
    expect(w.ui.get().choices).toEqual([]);
  });

  it("produces smooth, depth-sorted actor views", () => {
    const w = new World(game);
    w.start();
    void w.walk("hero", { x: 1, y: 0 });
    w.update(60);
    const hero = w.actorViews().find((v) => v.id === "hero")!;
    expect(hero.moving).toBe(true);
    expect(hero.screen.x).toBeGreaterThan(8);
    expect(hero.screen.x).toBeLessThan(24);
    const depths = w.actorViews().map((v) => v.depth);
    expect([...depths].sort((a, b) => a - b)).toEqual(depths);
  });
});

describe("inventory selection", () => {
  it("puts away an item that is taken while held", () => {
    const w = new World(game);
    w.start();
    w.give("key");
    w.holdItem("key");
    expect(w.ui.get().heldItem).toBe("key");
    expect(w.ui.get().verb).toBe("use");
    w.take("key");
    expect(w.has("key")).toBe(false);
    expect(w.ui.get().inventory).toEqual([]);
    expect(w.ui.get().heldItem).toBeNull();
    expect(w.ui.get().verb).toBe("walk");
  });

  it("keeps an unrelated held item selected when another item is taken", () => {
    const w = new World(game);
    w.start();
    w.give("key");
    w.give("coin");
    w.holdItem("key");
    w.take("coin");
    expect(w.has("coin")).toBe(false);
    expect(w.has("key")).toBe(true);
    expect(w.ui.get().heldItem).toBe("key");
    expect(w.ui.get().verb).toBe("use");
  });

  it("does not change the selection when taking an item that is not owned or held", () => {
    const w = new World(game);
    w.start();
    w.give("key");
    w.holdItem("key");
    let uiWrites = 0;
    w.ui.subscribe(() => uiWrites++);
    w.take("ghost");
    expect(uiWrites).toBe(0);
    expect(w.ui.get().heldItem).toBe("key");
    expect(w.ui.get().verb).toBe("use");
  });

  it("cannot use an item that was taken away while held", async () => {
    const w = new World(game);
    w.start();
    w.give("key");
    w.holdItem("key");
    w.take("key");
    await run(w, w.activate({ x: 85, y: 5 }));
    expect(w.flag("door_open")).toBeUndefined();
    expect(w.flag("looked")).toBe(true);
  });

  it("clears a held item when loading a save whose inventory lacks it", async () => {
    const w = new World(game);
    w.start();
    const beforeKey = w.serialize();
    w.give("key");
    w.holdItem("key");
    w.load(beforeKey);
    expect(w.has("key")).toBe(false);
    expect(w.ui.get().heldItem).toBeNull();
    expect(w.ui.get().verb).toBe("walk");
    await run(w, w.activate({ x: 85, y: 5 }));
    expect(w.flag("door_open")).toBeUndefined();
    expect(w.flag("looked")).toBe(true);
  });

  it("clears a held item when loading a save whose inventory contains it", async () => {
    const w = new World(game);
    w.start();
    w.give("key");
    const saved = w.serialize();
    w.holdItem("key");
    w.load(saved);
    expect(w.has("key")).toBe(true);
    expect(w.ui.get().heldItem).toBeNull();
    expect(w.ui.get().verb).toBe("walk");
    await run(w, w.activate({ x: 85, y: 5 }));
    expect(w.flag("door_open")).toBeUndefined();
    expect(w.flag("looked")).toBe(true);
  });
});

describe("tileArea", () => {
  it("covers the tiles it names in both projections", async () => {
    const { pointInShape, projectionFor, tileArea } = await import("../src/core/index");
    for (const room of Object.values(game.rooms)) {
      const shape = tileArea(room, 1, 1, 2, 1, 8);
      const p = projectionFor(room);
      const inside = p.tileToScreen(2, 1);
      const outside = p.tileToScreen(0, 0);
      expect(pointInShape(shape, inside)).toBe(true);
      expect(pointInShape(shape, outside)).toBe(false);
      expect(pointInShape(shape, { x: inside.x, y: inside.y - 6 - room.tile.height / 2 })).toBe(true); // lifted part
    }
  });
});

describe("non-pointer input", () => {
  it("steps toward a screen direction, diagonally in 8-direction iso rooms", async () => {
    const iso = defineGame({
      ...game,
      startRoom: "plaza",
      startEntry: undefined,
      rooms: {
        plaza: {
          id: "plaza",
          projection: "isometric",
          directions: 8,
          tile: { width: 32, height: 16 },
          walkmap: ["....", "....", "....", "...."],
          entries: { mid: { at: { x: 2, y: 2 } } },
          hotspots: [],
        },
      },
    });
    const w = new World(iso);
    w.start();
    // Screen-up in a diamond iso room is the grid diagonal (-1, -1).
    await run(w, w.stepToward("hero", { x: 0, y: -1 })!);
    expect(w.tileOf("hero")).toEqual({ x: 1, y: 1 });
    // Screen-right is (+1, -1).
    await run(w, w.stepToward("hero", { x: 1, y: 0 })!);
    expect(w.tileOf("hero")).toEqual({ x: 2, y: 0 });
    // Off the edge: nowhere to go.
    expect(w.stepToward("hero", { x: 0, y: -1 })).toBeNull();
  });

  it("lists targets nearest first and cycles focus", () => {
    const w = new World(game);
    w.start();
    const ids = w.targetsNear().map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining(["door", "moth"]));
    const first = w.focusNext();
    expect(first).toBe(ids[0]);
    expect(w.focusNext()).toBe(ids[1]);
    expect(w.focusNext()).toBe(ids[0]);
  });

  it("cycles backward from no focus to the last target, never leaving focus undefined", () => {
    const w = new World(game);
    w.start();
    const ids = w.targetsNear().map((t) => t.id);
    expect(ids.length).toBeGreaterThan(1);

    expect(w.ui.get().focus).toBeNull();
    expect(w.focusNext(-1)).toBe(ids[ids.length - 1]);
    expect(w.ui.get().focus).toBe(ids[ids.length - 1]);

    w.setFocus(null);
    expect(w.focusNext(-2)).toBe(ids[ids.length - 2]);
    expect(w.ui.get().focus).toBe(ids[ids.length - 2]);

    w.setFocus(null);
    expect(w.focusNext(1)).toBe(ids[0]);
    expect(w.focusNext(1)).toBe(ids[1]);
  });

  it("activates the focused target with its default verb", async () => {
    const w = new World(game);
    w.start();
    w.setFocus("door");
    await run(w, w.activateFocus("look"));
    expect(w.flag("looked")).toBe(true);
  });

  const focusGame = (withPlanter: boolean) =>
    defineGame({
      title: "focus verbs",
      resolution: { width: 320, height: 180 },
      player: "hero",
      startRoom: "room",
      actors: { hero: { name: "Hero", sprite: "hero", speed: 8 } },
      items: {
        can: {
          name: "Can",
          icon: "can",
          with: withPlanter ? { planter: ({ world }) => world.setFlag("ran", "with") } : {},
        },
      },
      rooms: {
        room: {
          id: "room",
          projection: "orthogonal",
          tile: { width: 16, height: 16 },
          walkmap: ["......", "......"],
          entries: { start: { at: { x: 0, y: 0 } } },
          hotspots: [
            {
              id: "planter",
              name: "Planter",
              shape: { rect: [48, 0, 16, 16] },
              standAt: { x: 3, y: 0 },
              verbs: {
                look: ({ world }) => world.setFlag("ran", "look"),
                use: ({ world }) => world.setFlag("ran", "use"),
              },
            },
          ],
        },
      },
    });

  it("uses the selected item's verb on a focused target", async () => {
    const w = new World(focusGame(false));
    w.start();
    w.give("can");
    w.holdItem("can");
    w.setFocus("planter");
    await run(w, w.activateFocus());
    expect(w.flag("ran")).toBe("use");
    expect(w.ui.get().heldItem).toBeNull();
  });

  it("matches the pointer path for a focused target with a held item", async () => {
    const w = new World(focusGame(false));
    w.start();
    w.give("can");
    w.holdItem("can");
    await run(w, w.activate({ x: 55, y: 5 }));
    expect(w.flag("ran")).toBe("use");
  });

  it("still uses the target's default verb when no item is held", async () => {
    const w = new World(focusGame(false));
    w.start();
    w.setFocus("planter");
    await run(w, w.activateFocus());
    expect(w.flag("ran")).toBe("look");
  });

  it("lets an explicit verb override the selected item", async () => {
    const w = new World(focusGame(false));
    w.start();
    w.give("can");
    w.holdItem("can");
    w.setFocus("planter");
    await run(w, w.activateFocus("look"));
    expect(w.flag("ran")).toBe("look");
  });

  it("lets an explicit verb bypass an item's with-handler", async () => {
    const w = new World(focusGame(true));
    w.start();
    w.give("can");
    w.holdItem("can");
    w.setFocus("planter");
    await run(w, w.activateFocus("look"));
    expect(w.flag("ran")).toBe("look");
  });

  it("uses a verb selected without an item on a focused target", async () => {
    const w = new World(focusGame(false));
    w.start();
    w.setVerb("use");
    w.setFocus("planter");
    await run(w, w.activateFocus());
    expect(w.flag("ran")).toBe("use");
  });

  it("moves a choice cursor and confirms", async () => {
    const w = new World(game);
    w.start();
    const picked = w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }, { index: 2, text: "c" }]);
    w.moveChoice(-1);
    expect(w.ui.get().choiceIndex).toBe(2);
    w.confirmChoice();
    expect(await picked).toBe(2);
  });

  it("wraps a negative step larger than the menu into a valid cursor", async () => {
    const w = new World(game);
    w.start();
    const picked = w.ask([{ index: 0, text: "Yes" }, { index: 1, text: "No" }]);
    w.moveChoice(-3);
    expect(w.ui.get().choiceIndex).toBe(1);
    w.confirmChoice();
    expect(await picked).toBe(1);
    expect(w.ui.get().choices).toEqual([]);
  });

  it("wraps steps of any magnitude into the menu's range", () => {
    const w = new World(game);
    w.start();
    w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }, { index: 2, text: "c" }]);
    for (const [delta, expected] of [[-7, 2], [7, 1], [-4, 2], [4, 1]] as const) {
      w.ui.set({ choiceIndex: 0 });
      w.moveChoice(delta);
      expect(w.ui.get().choiceIndex).toBe(expected);
    }
  });
});

describe("actor interaction", () => {
  it("doesn't hang when already standing next to the actor", async () => {
    const w = new World(game);
    w.start();
    w.place("hero", { x: 4, y: 2 }); // moth is at (5, 2)
    let talked = false;
    w.game.actors.moth!.verbs = { talk: () => void (talked = true) };
    await run(w, w.interact("moth", "talk"), 2000);
    expect(talked).toBe(true);
  });

  it("walks to a free tile beside an actor across the room", async () => {
    const w = new World(game);
    w.start();
    expect(await run(w, w.walk("hero", { x: 5, y: 2 }))).toBe(true);
    const at = w.tileOf("hero");
    expect(Math.abs(at.x - 5) + Math.abs(at.y - 2)).toBe(1);
  });
});

describe("isometric movement", () => {
  const iso = defineGame({
    ...game,
    startRoom: "plaza",
    startEntry: undefined,
    rooms: {
      plaza: {
        id: "plaza",
        projection: "isometric",
        directions: 8,
        tile: { width: 32, height: 16 },
        walkmap: [".....", ".....", ".....", ".....", "....."],
        entries: { mid: { at: { x: 2, y: 2 } } },
        hotspots: [],
      },
    },
  });

  /** Every frame of a walk, the drawn position must lie on the segment between the step's tiles. */
  async function trace(w: World, to: { x: number; y: number }) {
    const from = w.tileOf("hero");
    const a = w.projection.tileToScreen(from.x, from.y);
    const b = w.projection.tileToScreen(to.x, to.y);
    const p = w.walk("hero", to);
    let worst = 0;
    const facings = new Set<string>();
    for (let i = 0; i < 200; i++) {
      w.update(8);
      const v = w.actorViews().find((v) => v.id === "hero")!;
      // Distance from the a-b line segment.
      const t = Math.max(0, Math.min(1, ((v.screen.x - a.x) * (b.x - a.x) + (v.screen.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)));
      worst = Math.max(worst, Math.hypot(v.screen.x - (a.x + t * (b.x - a.x)), v.screen.y - (a.y + t * (b.y - a.y))));
      if (v.moving) facings.add(`${v.facing}/${v.screenFacing}`);
      await Promise.resolve();
    }
    await p;
    return { worst, facings: [...facings] };
  }

  it("draws each step along its real path, for every direction", async () => {
    const w = new World(iso);
    w.start();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
      w.place("hero", { x: 2, y: 2 });
      const { worst } = await trace(w, { x: 2 + dx, y: 2 + dy });
      expect(worst, `step ${dx},${dy}`).toBeLessThan(0.01);
      expect(w.tileOf("hero")).toEqual({ x: 2 + dx, y: 2 + dy });
    }
  });

  it("reports grid facing and the matching on-screen facing", async () => {
    const w = new World(iso);
    w.start();
    // Grid-right travels down-right on an isometric screen.
    expect((await trace(w, { x: 3, y: 2 })).facings).toEqual(["right/down-right"]);
    // Grid up-right travels straight right on screen.
    w.place("hero", { x: 2, y: 2 });
    expect((await trace(w, { x: 3, y: 1 })).facings).toEqual(["up-right/right"]);
  });

  it("keeps orthogonal facings unchanged on screen", () => {
    const w = new World(game);
    w.start();
    w.face("hero", "left");
    const v = w.actorViews().find((v) => v.id === "hero")!;
    expect([v.facing, v.screenFacing]).toEqual(["left", "left"]);
  });
});

describe("dialog lines", () => {
  it("shows lines said in quick succession, in order, and settles every promise", async () => {
    const w = new World(game);
    w.start();
    const first = w.say("moth", "first");
    const second = w.say("hero", "second");
    let firstDone = false;
    let secondDone = false;
    void first.then(() => (firstDone = true));
    void second.then(() => (secondDone = true));

    expect(w.ui.get().line?.text).toBe("first");
    w.advance();
    await Promise.resolve();
    expect(firstDone).toBe(true);
    expect(secondDone).toBe(false);
    expect(w.ui.get().line?.text).toBe("second");
    w.advance();
    await Promise.resolve();
    expect(secondDone).toBe(true);
    expect(w.ui.get().line).toBeNull();
  });

  it("never orphans a line when a room line and an area line overlap", async () => {
    const overlap = defineGame({
      ...game,
      startRoom: "overlap",
      rooms: {
        overlap: {
          id: "overlap",
          projection: "orthogonal",
          tile: { width: 16, height: 16 },
          walkmap: [".....", "....."],
          areamap: ["  AAA", "     "],
          areas: [{ id: "nook", key: "A", onEnter: ({ world }) => world.say(null, "cozy") }],
          entries: { start: { at: { x: 0, y: 1 } } },
          onEnter: ({ world }) => world.say(null, "arrived"),
          hotspots: [],
        },
      },
    });
    const w = new World(overlap);
    w.start();
    expect(w.ui.get().line?.text).toBe("arrived");

    const walking = w.walk("hero", { x: 3, y: 0 });
    await run(w, walking, 2000);
    expect(w.ui.get().line?.text).toBe("arrived");
    w.advance();
    await Promise.resolve();
    expect(w.ui.get().line?.text).toBe("cozy");
    w.advance();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(w.ui.get().line).toBeNull();
    expect(w.ui.get().busy).toBe(false);
  });

  it("settles a pending line when choices take over the dialog", async () => {
    const w = new World(game);
    w.start();
    const line = w.say("moth", "before");
    let done = false;
    void line.then(() => (done = true));
    const picked = w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }]);
    w.choose(1);
    expect(await picked).toBe(1);
    await Promise.resolve();
    expect(done).toBe(true);
    expect(w.ui.get().line).toBeNull();
  });

  it("settles every queued line when choices take over the dialog", async () => {
    const w = new World(game);
    w.start();
    const first = w.say("moth", "first");
    const second = w.say("moth", "second");
    let firstDone = false;
    let secondDone = false;
    void first.then(() => (firstDone = true));
    void second.then(() => (secondDone = true));
    expect(w.ui.get().line?.text).toBe("first");

    const picked = w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }]);
    expect(w.ui.get().choices).toHaveLength(2);
    w.choose(1);
    expect(await picked).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(firstDone).toBe(true);
    expect(secondDone).toBe(true);
    expect(w.ui.get().line).toBeNull();
    expect(w.ui.get().choices).toEqual([]);
  });

  it("settles every queued line when loading a save", async () => {
    const w = new World(game);
    w.start();
    let firstDone = false;
    let secondDone = false;
    void w.say("moth", "first").then(() => (firstDone = true));
    void w.say("moth", "second").then(() => (secondDone = true));
    w.load(w.serialize());
    await Promise.resolve();
    await Promise.resolve();
    expect(firstDone).toBe(true);
    expect(secondDone).toBe(true);
    expect(w.ui.get().line).toBeNull();
  });

  it("settles a line queued behind a choice when loading a save", async () => {
    const w = new World(game);
    w.start();
    const picked = w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }]);
    let lineDone = false;
    void w.say("moth", "queued").then(() => (lineDone = true));
    w.load(w.serialize());
    await Promise.resolve();
    expect(lineDone).toBe(true);
    expect(await picked).toBe(-1);
    expect(w.ui.get().line).toBeNull();
    expect(w.ui.get().choices).toEqual([]);
  });

  it("queues lines said while a choice menu is open and shows them in order after a pick", async () => {
    const w = new World(game);
    w.start();
    const picked = w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }]);
    const first = w.say("moth", "one");
    const second = w.say("moth", "two");
    let firstDone = false;
    let secondDone = false;
    void first.then(() => (firstDone = true));
    void second.then(() => (secondDone = true));

    expect(w.ui.get().choices.map((c) => c.text)).toEqual(["a", "b"]);
    expect(w.ui.get().line).toBeNull();

    w.choose(1);
    expect(await picked).toBe(1);
    await Promise.resolve();
    expect(w.ui.get().choices).toEqual([]);
    expect(w.ui.get().line?.text).toBe("one");
    expect(firstDone).toBe(false);
    expect(secondDone).toBe(false);

    w.advance();
    await Promise.resolve();
    expect(firstDone).toBe(true);
    expect(w.ui.get().line?.text).toBe("two");
    w.advance();
    await Promise.resolve();
    expect(secondDone).toBe(true);
    expect(w.ui.get().line).toBeNull();
  });

  it("keeps choices intact when an area onEnter line arrives mid-question", async () => {
    const overlap = defineGame({
      ...game,
      startRoom: "overlap",
      rooms: {
        overlap: {
          id: "overlap",
          projection: "orthogonal",
          tile: { width: 16, height: 16 },
          walkmap: [".....", "....."],
          areamap: ["  AAA", "     "],
          areas: [{ id: "nook", key: "A", onEnter: ({ world }) => world.say(null, "cozy") }],
          entries: { start: { at: { x: 0, y: 1 } } },
          hotspots: [],
        },
      },
    });
    const w = new World(overlap, { autoAdvanceMs: 1000 });
    w.start();
    const picked = w.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }]);
    void w.walk("hero", { x: 3, y: 0 });
    for (let t = 0; t < 2000; t += 16) {
      const at = w.tileOf("hero");
      if (at.x === 3 && at.y === 0) break;
      w.update(16);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(w.tileOf("hero")).toEqual({ x: 3, y: 0 });
    expect(w.ui.get().choices.map((c) => c.text)).toEqual(["a", "b"]);
    expect(w.ui.get().line).toBeNull();

    let settled = false;
    void picked.then(() => (settled = true));
    w.choose(1);
    await Promise.resolve();
    expect(settled).toBe(true);
    expect(await picked).toBe(1);
    expect(w.ui.get().choices).toEqual([]);
    expect(w.ui.get().line?.text).toBe("cozy");

    w.advance();
    await Promise.resolve();
    expect(w.ui.get().line).toBeNull();
  });

  it("keeps an autoAdvance timer from advancing a later line early", async () => {
    const w = new World(game, { autoAdvanceMs: 100 });
    w.start();
    const first = w.say("moth", "first");
    w.update(50);
    await Promise.resolve();
    w.advance();
    await Promise.resolve();
    await first;

    const second = w.say("moth", "second");
    let done = false;
    void second.then(() => (done = true));
    w.update(64);
    await Promise.resolve();
    expect(done).toBe(false);
    expect(w.ui.get().line?.text).toBe("second");
    w.update(64);
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toBe(true);
  });
});

describe("room changes during a walk", () => {
  const corridor = defineGame({
    ...game,
    startRoom: "hall",
    rooms: {
      hall: {
        id: "hall",
        projection: "orthogonal",
        tile: { width: 16, height: 16 },
        walkmap: [".........."],
        entries: { start: { at: { x: 0, y: 0 } } },
        hotspots: [],
      },
      attic: { ...game.rooms.meadow!, id: "attic" },
    },
  });

  it("settles an in-flight walk when goto changes the room", async () => {
    const w = new World(corridor);
    w.start();
    const walking = w.walk("hero", { x: 8, y: 0 });
    w.update(16);
    await w.goto("attic");
    expect(await run(w, walking, 2000)).toBe(false);
    expect(w.state.room).toBe("attic");
  });

  it("clears busy when an area's onEnter changes rooms mid-interaction", async () => {
    let w: World;
    const transition = defineGame({
      ...game,
      startRoom: "hall",
      rooms: {
        hall: {
          id: "hall",
          projection: "orthogonal",
          tile: { width: 16, height: 16 },
          walkmap: [".........."],
          areamap: ["  AA      "],
          areas: [{ id: "trap", key: "A", onEnter: async () => { await w.goto("attic"); } }],
          entries: { start: { at: { x: 0, y: 0 } } },
          hotspots: [
            {
              id: "spot",
              name: "spot",
              shape: { rect: [64, 0, 16, 16] },
              standAt: { x: 5, y: 0 },
              verbs: { look: () => {} },
            },
          ],
        },
        attic: { ...game.rooms.meadow!, id: "attic" },
      },
    });
    w = new World(transition);
    w.start();
    let settled = false;
    void w.interact("spot", "look").then(() => { settled = true; });
    for (let t = 0; t < 2000 && !settled; t += 16) {
      w.update(16);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(settled).toBe(true);
    expect(w.state.room).toBe("attic");
    expect(w.ui.get().busy).toBe(false);
  });
});

describe("room entry busy", () => {
  const entryGame = defineGame({
    ...game,
    startRoom: "entry-a",
    rooms: {
      ...game.rooms,
      "entry-a": {
        id: "entry-a",
        projection: "orthogonal",
        tile: { width: 16, height: 16 },
        walkmap: ["...."],
        entries: { start: { at: { x: 0, y: 0 } } },
        hotspots: [],
      },
      "entry-b": {
        id: "entry-b",
        projection: "orthogonal",
        tile: { width: 16, height: 16 },
        walkmap: ["...."],
        entries: { start: { at: { x: 0, y: 0 } } },
        onEnter: async ({ world }) => {
          await world.wait(100);
          world.setFlag("entry_done", true);
        },
        hotspots: [
          {
            id: "lever",
            name: "Lever",
            shape: { rect: [0, 0, 16, 16] },
            verbs: { look: ({ world }) => world.setFlag("early_click", true) },
          },
        ],
      },
    },
  });

  it("keeps the world busy while a goto entry handler runs", async () => {
    const w = new World(entryGame, { autoAdvanceMs: 10 });
    w.start();
    let done = false;
    const entered = w.goto("entry-b");
    void entered.then(() => (done = true));

    w.update(16);
    await Promise.resolve();
    expect(w.room.id).toBe("entry-b");
    expect(w.ui.get().busy).toBe(true);
    expect(w.flag("early_click")).toBeUndefined();

    void w.activate({ x: 4, y: 4 }, "look");
    await Promise.resolve();
    expect(w.flag("early_click")).toBeUndefined();

    for (let t = 0; t < 2000 && !done; t += 16) {
      w.update(16);
      await Promise.resolve();
      await Promise.resolve();
    }
    await entered;
    expect(w.flag("entry_done")).toBe(true);
    expect(w.ui.get().busy).toBe(false);

    await run(w, w.activate({ x: 4, y: 4 }, "look"));
    expect(w.flag("early_click")).toBe(true);
  });

  it("does not clear a pending choice when goto nests a busy guard", async () => {
    let w: World;
    const nested = defineGame({
      ...entryGame,
      startRoom: "entry-a",
      rooms: {
        ...entryGame.rooms,
        "entry-a": {
          ...entryGame.rooms["entry-a"]!,
          hotspots: [
            {
              id: "portal",
              name: "Portal",
              shape: { rect: [0, 0, 16, 16] },
              verbs: {
                look: async ({ world }) => {
                  const picked = world.ask([{ index: 0, text: "a" }, { index: 1, text: "b" }]);
                  await world.goto("entry-b");
                  world.setFlag("picked", await picked);
                },
              },
            },
          ],
        },
      },
    });
    w = new World(nested);
    w.start();

    let settled = false;
    void w.activate({ x: 4, y: 4 }, "look").then(() => (settled = true));
    for (let t = 0; t < 2000 && !settled; t += 16) {
      w.update(16);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(w.room.id).toBe("entry-b");
    expect(w.ui.get().choices.length).toBe(2);
    w.choose(1);
    for (let t = 0; t < 2000 && !settled; t += 16) {
      w.update(16);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(settled).toBe(true);
    expect(w.flag("picked")).toBe(1);
    expect(w.ui.get().busy).toBe(false);
  });
});
