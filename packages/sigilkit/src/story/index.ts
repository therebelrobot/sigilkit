import type { ScriptContext, ScriptRunner, World } from "../core/index";
import { Story } from "inkjs";

export interface InkRunnerOptions {
  /** Lines starting with this run as engine commands. Default ">>>". */
  commandPrefix?: string;
  /** Mirror Ink global variables <-> world flags. Default true. */
  syncFlags?: boolean;
  /** Map a "Name:" prefix to an actor id. Default: actor id or display name, case-insensitive. */
  resolveSpeaker?: (name: string) => string | null;
}

/** Compiled Ink: the JSON from inklecate/Inky, or what the Vite plugin produces. */
export type InkJson = string | Record<string, unknown>;

/**
 * Runs Ink knots as hotspot/actor handlers.
 *
 * Authoring conventions inside a knot:
 *   Moth: The lamp's been out for days.        -> a spoken line by actor "moth"
 *   >>> walk hero 4 6                          -> engine command (awaited)
 *   * [Ask about the lamp] ...                 -> choices go to the UI
 *   {has_item("oil"): ...}                     -> external functions read the world
 *   ~ door_open = true                         -> globals mirror world flags
 * Lines without a speaker prefix are narration (speaker null).
 */
export class InkRunner implements ScriptRunner {
  readonly story: Story;
  #world: World;
  #prefix: string;
  #resolveSpeaker: (name: string) => string | null;
  #ctx: ScriptContext | null = null;
  #runQueue: Promise<void> = Promise.resolve();
  /** True while a command is being invoked synchronously, so a handler it starts can run re-entrantly. */
  #dispatchingCommand = false;
  /** Bumped by load() and reset(), so a run from the replaced session stops when its pending line/question settles. */
  #generation = 0;
  /** Settles the command a run is awaiting when load() or reset() replaces the session. */
  #cancelCommand: (() => void) | null = null;
  /** Story state before any knot runs, restored by reset() for a new game. */
  #initialState: string;
  #syncFlagsEnabled: boolean;

  constructor(world: World, json: InkJson, options: InkRunnerOptions = {}) {
    this.#world = world;
    this.story = new Story(typeof json === "string" ? json : JSON.stringify(json));
    this.#initialState = this.story.state.ToJson();
    this.#prefix = options.commandPrefix ?? ">>>";
    this.#resolveSpeaker = options.resolveSpeaker ?? ((name) => this.#defaultSpeaker(name));
    this.#syncFlagsEnabled = options.syncFlags ?? true;

    const bind = (name: string, fn: (...args: never[]) => unknown) =>
      this.story.BindExternalFunction(name, fn as never, true);
    bind("has_item", (id: string) => world.has(id));
    bind("flag", (name: string) => world.flag(name) ?? false);
    bind("target", () => this.#ctx?.target ?? "");
    bind("verb", () => this.#ctx?.verb ?? "");
    bind("held_item", () => this.#ctx?.item ?? "");

    if (this.#syncFlagsEnabled) this.#syncFlags();
    world.useScriptRunner(this);
  }

  async run(path: string, ctx: ScriptContext): Promise<void> {
    const generation = this.#generation;
    // A command can start another Ink handler (a room's Ink onEnter from `>>> goto`, or
    // a custom command that runs a handler) while this run waits for the command. Waiting
    // on the run queue would deadlock on ourselves, so run it nested and restore our place
    // in the story afterwards.
    if (this.#dispatchingCommand) {
      if (generation !== this.#generation) return;
      const outerState = JSON.parse(this.story.state.ToJson()) as Record<string, unknown>;
      const outerContext = this.#ctx;
      try {
        await this.#runStory(path, ctx, generation);
      } finally {
        if (generation === this.#generation) {
          const nestedState = JSON.parse(this.story.state.ToJson()) as Record<string, unknown>;
          // Keep the outer knot's callstack and output, but not the globals and visit counts it changed.
          for (const key of ["variablesState", "visitCounts", "turnIndices", "turnIdx", "storySeed", "previousRandom"])
            outerState[key] = nestedState[key];
          this.story.state.LoadJson(JSON.stringify(outerState));
        }
        this.#ctx = outerContext;
      }
      return;
    }
    const previous = this.#runQueue;
    let release!: () => void;
    this.#runQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      if (generation !== this.#generation) return;
      await this.#runStory(path, ctx, generation);
    } finally {
      this.#ctx = null;
      release();
    }
  }

  async #runStory(path: string, ctx: ScriptContext, generation: number): Promise<void> {
    this.#ctx = ctx;
    this.story.ChoosePathString(path);
    for (;;) {
      while (this.story.canContinue) {
        const raw = this.story.Continue() ?? "";
        const tags = this.story.currentTags ?? [];
        if (generation !== this.#generation) return;
        await this.#line(raw.trim(), tags, generation);
        if (generation !== this.#generation) return;
      }
      const choices = this.story.currentChoices;
      if (!choices.length) break;
      const i = await this.#world.ask(choices.map((c) => ({ index: c.index, text: c.text })));
      if (generation !== this.#generation || i < 0) return;
      this.story.ChooseChoiceIndex(i);
    }
  }

  save(): string {
    return this.story.state.ToJson();
  }

  load(blob: string): void {
    this.#generation++;
    this.#cancelCommand?.();
    this.#cancelCommand = null;
    this.story.state.LoadJson(blob);
  }

  /** Restart from the compiled initial story (a new game), ending any run from the replaced session. */
  reset(): void {
    this.#generation++;
    this.#cancelCommand?.();
    this.#cancelCommand = null;
    this.story.state.LoadJson(this.#initialState);
    if (this.#syncFlagsEnabled) this.#seedFlagsFromWorld();
  }

  async #line(line: string, tags: string[], generation: number): Promise<void> {
    if (!line) return;
    if (line.startsWith(this.#prefix)) {
      await this.#command(line.slice(this.#prefix.length), generation);
      return;
    }
    const m = /^([^:\s][^:]{0,40}):\s+(.+)$/.exec(line);
    const speaker = m ? this.#resolveSpeaker(m[1]!.trim()) : null;
    // Only treat "X:" as a speaker if X is a known actor, so "Note: ..." stays narration.
    if (m && speaker) await this.#world.say(speaker, m[2]!, tags);
    else await this.#world.say(null, line, tags);
  }

  /** Await a command, but stop waiting if load() replaces the session first. */
  async #command(line: string, generation: number): Promise<void> {
    const wasDispatching = this.#dispatchingCommand;
    this.#dispatchingCommand = true;
    let command: Promise<void>;
    try {
      command = this.#world.command(line);
    } finally {
      this.#dispatchingCommand = wasDispatching;
    }
    let cancel!: () => void;
    const cancelled = new Promise<"cancelled">((resolve) => {
      cancel = () => resolve("cancelled");
      if (generation !== this.#generation) resolve("cancelled");
      else this.#cancelCommand = cancel;
    });
    // Watch both outcomes so a command that rejects after cancellation isn't an unhandled rejection.
    const outcome = command.then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    try {
      const result = await Promise.race([outcome, cancelled]);
      if (result === "cancelled") return;
      if (!result.ok) throw result.error;
    } finally {
      if (this.#cancelCommand === cancel) this.#cancelCommand = null;
    }
  }

  #defaultSpeaker(name: string): string | null {
    const lower = name.toLowerCase();
    for (const [id, def] of Object.entries(this.#world.game.actors)) {
      if (id.toLowerCase() === lower || def.name.toLowerCase() === lower) return id;
    }
    return null;
  }

  #syncFlags(): void {
    const vars = this.story.variablesState as unknown as Record<string, unknown> & {
      GetVariableWithName(name: string): unknown;
      ObserveVariableChange(cb: (name: string, value: unknown) => void): void;
    };
    // World -> Ink, for globals the story declares.
    this.#world.events.on("flag", ({ name, value }) => {
      if (vars.GetVariableWithName(name) !== null && vars[name] !== value) vars[name] = value;
    });
    // Ink -> World. Ink hands back runtime value objects; unwrap to plain values.
    vars.ObserveVariableChange((name, value) => {
      const plain = (value as { value?: unknown })?.value ?? value;
      if (typeof plain === "string" || typeof plain === "number" || typeof plain === "boolean")
        this.#world.setFlag(name, plain);
    });
    // Seed Ink from flags the game already has.
    this.#seedFlagsFromWorld();
  }

  #seedFlagsFromWorld(): void {
    const vars = this.story.variablesState as unknown as Record<string, unknown> & {
      GetVariableWithName(name: string): unknown;
    };
    for (const [name, value] of Object.entries(this.#world.state.flags)) {
      if (vars.GetVariableWithName(name) !== null) vars[name] = value;
    }
  }
}
