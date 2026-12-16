import { describe, expect, it } from "vitest";
import { defineGame, parseValue, World } from "../src/core/index";

describe("parseValue", () => {
  it("parses booleans and ordinary decimal numbers", () => {
    expect(parseValue("true")).toBe(true);
    expect(parseValue("false")).toBe(false);
    expect(parseValue("3")).toBe(3);
    expect(parseValue("3.5")).toBe(3.5);
    expect(parseValue("-3")).toBe(-3);
    expect(parseValue(" 3 ")).toBe(3);
  });

  it("keeps every other string unchanged, including JavaScript numeric literals", () => {
    for (const raw of ["hello", "", "NaN", "0x10", "1e3", "+4", "0b101", "0o17", "Infinity", "1_000"]) {
      expect(parseValue(raw)).toBe(raw);
    }
  });
});

describe("set command", () => {
  it("stores a non-decimal numeral as the string the story wrote", async () => {
    const game = defineGame({
      title: "test",
      resolution: { width: 320, height: 180 },
      player: "hero",
      startRoom: "cabin",
      actors: { hero: { name: "Hero", sprite: "hero" } },
      rooms: {
        cabin: {
          id: "cabin",
          projection: "orthogonal",
          tile: { width: 16, height: 16 },
          walkmap: ["......"],
          entries: { start: { at: { x: 0, y: 0 } } },
          hotspots: [],
        },
      },
    });
    const world = new World(game);
    world.start();

    await world.command("set code 0x10");
    expect(world.flag("code")).toBe("0x10");
  });
});
