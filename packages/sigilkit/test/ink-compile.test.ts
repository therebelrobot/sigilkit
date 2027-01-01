import { describe, expect, it } from "vitest";
import { compileInk } from "../src/story/vite";

describe("compileInk", () => {
  it("includes Ink compiler diagnostics when compilation fails", () => {
    let thrown: unknown;
    try {
      compileInk("=== start ===\n{ missing_variable }\n-> END\n", "src/story/main.ink");
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    const message = (thrown as Error).message;
    expect(message).toContain("Ink compile failed (src/story/main.ink):");
    expect(message).toContain("Unresolved variable: missing_variable");
    expect(message).toContain("line 2");
  });

  it("still compiles valid Ink to story JSON", () => {
    const story = compileInk("=== start ===\nHello.\n-> END\n");
    expect(typeof story).toBe("string");
    expect(JSON.parse(story)).toBeTypeOf("object");
  });
});
