import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ink } from "../src/story/vite";

let dir: string | null = null;

function makeProject(files: Record<string, string>): string {
  dir = mkdtempSync(join(tmpdir(), "sigilkit-ink-"));
  for (const [name, contents] of Object.entries(files)) {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  }
  return dir;
}

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

function runTransform(root: string): { watched: string[]; result: unknown; error: unknown } {
  const watched: string[] = [];
  const main = join(root, "main.ink");
  const plugin = ink();
  const transform = plugin.transform as (
    this: { addWatchFile(file: string): void },
    code: string,
    id: string,
  ) => unknown;
  let result: unknown;
  let error: unknown;
  try {
    result = transform.call({ addWatchFile: (file) => watched.push(file) }, readFileSync(main, "utf8"), main);
  } catch (thrown) {
    error = thrown;
  }
  return { watched, result, error };
}

describe("ink() Vite plugin watches INCLUDEd files", () => {
  it("watches every file reachable through nested INCLUDEs", () => {
    const root = makeProject({
      "main.ink": "INCLUDE chapters/one.ink\n=== start ===\n-> one\n",
      "chapters/one.ink": "INCLUDE chapters/two.ink\n",
      "chapters/two.ink": "=== one ===\nHello.\n-> END\n",
    });

    const { watched, result, error } = runTransform(root);
    expect(error).toBeUndefined();
    expect(watched).toEqual([resolve(root, "chapters/one.ink"), resolve(root, "chapters/two.ink")]);
    expect((result as { code: string }).code).toContain("export default");
  });

  it("survives INCLUDE cycles and still watches missing files", () => {
    const root = makeProject({
      "main.ink": "INCLUDE a.ink\nINCLUDE missing.ink\n=== start ===\n-> END\n",
      "a.ink": "INCLUDE main.ink\nINCLUDE b.ink\n",
      "b.ink": "INCLUDE a.ink\n",
    });

    const { watched, error } = runTransform(root);
    expect(error).toBeInstanceOf(Error);
    expect(watched).toEqual([resolve(root, "a.ink"), resolve(root, "b.ink"), resolve(root, "missing.ink")]);
  });
});
