import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AudioDirector } from "../src/audio/index";
import { defineGame, World } from "../src/core/index";

/** Just enough of Web Audio for AudioDirector's gain routing; records every scheduled target. */
class FakeGainNode {
  scheduledTargets: number[] = [];
  gain = {
    value: 1,
    setTargetAtTime: (target: number) => {
      this.scheduledTargets.push(target);
    },
  };
  connect<T>(destination: T): T {
    return destination;
  }
}

class FakeBufferSource {
  started = 0;
  stopped = 0;
  buffer: AudioBuffer | null = null;
  loop = false;
  connect<T>(destination: T): T {
    return destination;
  }
  start(): void {
    this.started++;
  }
  stop(): void {
    this.stopped++;
  }
}

class FakeAudioContext {
  static created: FakeAudioContext[] = [];
  currentTime = 0;
  state = "running";
  destination = {};
  gainNodes: FakeGainNode[] = [];
  sources: FakeBufferSource[] = [];
  constructor() {
    FakeAudioContext.created.push(this);
  }
  createGain(): FakeGainNode {
    const gainNode = new FakeGainNode();
    this.gainNodes.push(gainNode);
    return gainNode;
  }
  createBufferSource(): FakeBufferSource {
    const source = new FakeBufferSource();
    this.sources.push(source);
    return source;
  }
  decodeAudioData(): Promise<AudioBuffer> {
    return Promise.resolve({} as AudioBuffer);
  }
  close() {
    return Promise.resolve();
  }
}

const game = defineGame({
  title: "test",
  resolution: { width: 320, height: 180 },
  player: "hero",
  startRoom: "room",
  actors: { hero: { name: "Hero", sprite: "hero" } },
  rooms: {
    room: {
      id: "room",
      projection: "orthogonal",
      tile: { width: 16, height: 16 },
      walkmap: ["..."],
      hotspots: [],
    },
  },
});

describe("AudioDirector music ducking", () => {
  const originalAudioContext = globalThis.AudioContext;

  beforeEach(() => {
    FakeAudioContext.created = [];
    globalThis.AudioContext = FakeAudioContext as unknown as typeof AudioContext;
  });
  afterEach(() => {
    globalThis.AudioContext = originalAudioContext;
  });

  // Gain nodes are created music, sfx, duck, in that order.
  const duckGainOf = () => FakeAudioContext.created[0]!.gainNodes[2]!;

  it("multiplies reasons together and restores when they clear", () => {
    const world = new World(game);
    const audio = new AudioDirector(world, { resolve: (key) => key });
    const duckGain = duckGainOf();

    audio.duckMusic("weave", 0.5);
    audio.duckMusic("cutscene", 0.5);
    expect(duckGain.scheduledTargets.at(-1)).toBeCloseTo(0.25);

    audio.duckMusic("weave", 1);
    expect(duckGain.scheduledTargets.at(-1)).toBeCloseTo(0.5);
    audio.duckMusic("cutscene", 1);
    expect(duckGain.scheduledTargets.at(-1)).toBe(1);
  });

  it("stacks game reasons with dialog ducking", async () => {
    const world = new World(game);
    world.start();
    const audio = new AudioDirector(world, { resolve: (key) => key, duck: 0.5 });
    const duckGain = duckGainOf();

    audio.duckMusic("weave", 0.8);
    void world.say("hero", "hello");
    expect(duckGain.scheduledTargets.at(-1)).toBeCloseTo(0.4);

    world.advance();
    expect(duckGain.scheduledTargets.at(-1)).toBeCloseTo(0.8);
  });

  it("ducks music under a dialog line already showing when constructed, then restores", () => {
    const world = new World(game);
    world.start();
    void world.say("hero", "hello");
    new AudioDirector(world, { resolve: (key) => key, duck: 0.5 });
    const duckGain = duckGainOf();

    expect(duckGain.scheduledTargets.at(-1)).toBeCloseTo(0.5);

    world.advance();
    expect(duckGain.scheduledTargets.at(-1)).toBe(1);
  });

  it("leaves the duck gain alone when constructed with no dialog line showing", () => {
    const world = new World(game);
    world.start();
    new AudioDirector(world, { resolve: (key) => key });
    expect(duckGainOf().scheduledTargets).toEqual([]);
  });

  it("skips rescheduling tiny changes, but always lands exactly on full volume", () => {
    const world = new World(game);
    const audio = new AudioDirector(world, { resolve: (key) => key });
    const duckGain = duckGainOf();

    audio.duckMusic("weave", 0.5);
    const scheduledCount = duckGain.scheduledTargets.length;
    audio.duckMusic("weave", 0.505);
    expect(duckGain.scheduledTargets.length).toBe(scheduledCount);

    audio.duckMusic("weave", 0.995);
    audio.duckMusic("weave", 1);
    expect(duckGain.scheduledTargets.at(-1)).toBe(1);
  });
});

describe("AudioDirector music requests", () => {
  const originalAudioContext = globalThis.AudioContext;
  const originalFetch = globalThis.fetch;
  let pending: Map<string, (response: Response) => void>;

  beforeEach(() => {
    FakeAudioContext.created = [];
    globalThis.AudioContext = FakeAudioContext as unknown as typeof AudioContext;
    pending = new Map();
    globalThis.fetch = ((url: string) => new Promise<Response>((resolve) => pending.set(url, resolve))) as typeof fetch;
  });
  afterEach(() => {
    globalThis.AudioContext = originalAudioContext;
    globalThis.fetch = originalFetch;
  });

  const newAudio = () => {
    const world = new World(game);
    world.start();
    return new AudioDirector(world, { resolve: (key) => `https://audio.test/${key}` });
  };
  const resolveFetch = (url: string) =>
    pending.get(url)?.({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) } as Response);
  const sources = () => FakeAudioContext.created[0]!.sources;
  const started = () => sources().filter((source) => source.started > 0);

  it("starts only the last of two tracks whose buffers load in flight", async () => {
    const audio = newAudio();
    const first = audio.music("a");
    const second = audio.music("b");
    expect(sources()).toHaveLength(0);

    resolveFetch("https://audio.test/a");
    await first;
    expect(started()).toHaveLength(0);

    resolveFetch("https://audio.test/b");
    await second;
    expect(started()).toHaveLength(1);
  });

  it("does not start a pending track after music(null)", async () => {
    const audio = newAudio();
    const pendingTrack = audio.music("a");
    const stop = audio.music(null);

    resolveFetch("https://audio.test/a");
    await pendingTrack;
    await stop;
    expect(started()).toHaveLength(0);
  });

  it("still crossfades and stops the previous track when both buffers are ready", async () => {
    const audio = newAudio();
    const first = audio.music("a");
    resolveFetch("https://audio.test/a");
    await first;
    expect(started()).toHaveLength(1);

    const second = audio.music("b");
    resolveFetch("https://audio.test/b");
    await second;
    expect(started()).toHaveLength(2);
    expect(sources()[0]!.stopped).toBe(1);
    expect(sources()[1]!.started).toBe(1);
  });
});
