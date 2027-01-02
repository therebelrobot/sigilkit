import { World, type ActorPlacement } from "../core/index";

/** Query parameters a client sends so a reconnect can place it where its own world left it. */
export function arrivalQuery(world: World): Record<string, string> {
  const at = world.tileOf(world.player);
  return { x: String(at.x), y: String(at.y), level: world.levelOf(world.player) };
}

/**
 * Resolve a reconnect query to an arrival placement. A tile is used when it is
 * walkable and has the headroom for a player on the requested level; otherwise
 * fall back to an entry on that level, then the room's entries as before.
 */
export function resolveArrival(world: World, params: URLSearchParams): ActorPlacement {
  const baseLevel = world.layout.baseLevel;
  const template = world.game.actors[world.game.player];
  const height = template?.height ?? world.room.tile.height * 2;
  const fits = (level: string, x: number, y: number) =>
    world.layout.walkable(level, x, y) && world.layout.clearanceAt(level, x, y) >= height;

  const requested = params.get("level");
  const level = requested && world.layout.hasLevel(requested) ? requested : null;
  const x = Number(params.get("x"));
  const y = Number(params.get("y"));
  if (Number.isInteger(x) && Number.isInteger(y)) {
    if (level) {
      if (fits(level, x, y)) return { at: { x, y }, ...(level !== baseLevel ? { level } : {}) };
    } else if (fits(baseLevel, x, y)) {
      return { at: { x, y } };
    }
  }

  const named = params.get("entry") ?? undefined;
  if (level) {
    const onRequestedLevel = (placement: ActorPlacement) => (placement.level ?? baseLevel) === level;
    const namedEntry = named ? world.room.entries?.[named] : undefined;
    if (namedEntry && onRequestedLevel(namedEntry)) return namedEntry;
    const entry = Object.values(world.room.entries ?? {}).find(onRequestedLevel);
    if (entry) return entry;
    if (namedEntry) return namedEntry;
  }
  return World.entryFor(world.room, named);
}
