import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Compiler, CompilerOptions } from "inkjs/full";
import type { Plugin } from "vite";

/** Compile Ink source to the JSON InkRunner loads. Throws with all compiler errors. */
export function compileInk(source: string, file?: string): string {
  const errors: string[] = [];
  const options = new CompilerOptions(
    file ?? null,
    [],
    false,
    (message, type) => {
      // type 2 = error in inkjs's ErrorType enum; warnings and author TODOs pass through.
      if (type === 2) errors.push(message);
    },
    file ? includeHandler(dirname(file)) : null,
  );
  const compiler = new Compiler(source, options);
  let story: ReturnType<Compiler["Compile"]> | undefined;
  let compileFailure: unknown;
  try {
    story = compiler.Compile();
  } catch (error) {
    compileFailure = error;
  }
  const all = [...new Set([...errors, ...compiler.errors])];
  if (all.length || !story) {
    const detail = all.length
      ? all.join("\n")
      : compileFailure instanceof Error
        ? compileFailure.message
        : String(compileFailure ?? "unknown error");
    throw new Error(`Ink compile failed${file ? ` (${file})` : ""}:\n${detail}`);
  }
  return story.ToJson() ?? "";
}

/** Resolves INCLUDE lines relative to the root .ink file. */
function includeHandler(root: string) {
  return {
    ResolveInkFilename: (name: string) => resolve(root, name),
    LoadInkFileContents: (path: string) => readFileSync(path, "utf8"),
  };
}

/** Register every .ink file reachable through INCLUDE statements, relative to the root file. */
function watchInkIncludes(
  source: string,
  root: string,
  addWatchFile: (file: string) => void,
  visited: Set<string>,
): void {
  for (const m of source.matchAll(/^\s*INCLUDE\s+(.+?)\s*$/gm)) {
    const included = resolve(root, m[1]!);
    if (visited.has(included)) continue;
    visited.add(included);
    addWatchFile(included);
    let includedSource: string;
    try {
      includedSource = readFileSync(included, "utf8");
    } catch {
      continue;
    }
    watchInkIncludes(includedSource, root, addWatchFile, visited);
  }
}

/**
 * `import story from "./main.ink"` gives you compiled Ink JSON.
 * INCLUDEd files are resolved relative to the root .ink file, and every file pulled in by INCLUDE is watched for changes.
 */
export function ink(): Plugin {
  return {
    name: "sigilkit:ink",
    transform(code, id) {
      if (!id.endsWith(".ink")) return null;
      watchInkIncludes(code, dirname(id), (file) => this.addWatchFile(file), new Set([resolve(id)]));
      return { code: `export default ${JSON.stringify(compileInk(code, id))};`, map: null };
    },
  };
}
