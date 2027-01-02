import type { Preferences } from "../preferences";
import { SimulationError } from "../simulation/errors";
import { FORMAT_VERSION } from "../storage/schema";
import type { Storage } from "../storage/types";
import type { Character, Persona, Story } from "../stories/schema";
import { BackupError } from "./errors";
import { BACKUP_APP, BACKUP_MAX_BYTES } from "./format";
import type { Backup, StoryContents } from "./format";

/** A file ready to save. */
export interface Export {
  file: Blob;
  /** How many records could not be read, and are not in it. */
  leftOut: number;
}

type Library = Pick<Storage, "characters" | "personas" | "stories" | "branches" | "messages" | "memory" | "uses">;

/**
 * Writes a story to a file with its branches, messages, and memory, and the cast and persona it plays with. The key is
 * never read.
 *
 * @param maxBytes - The largest file to write.
 * @throws {@link SimulationError} `simulation.story-missing` when the story no longer exists, and
 * {@link BackupError} `backup.export-too-large` for a file no import would read.
 */
export async function exportStory(
  storage: Library,
  storyId: string,
  maxBytes: number = BACKUP_MAX_BYTES,
): Promise<Export> {
  const read = await readStory(storage, storyId);
  if (!read) {
    throw new SimulationError("simulation.story-missing");
  }
  const { story, branches = [] } = read.contents;
  const cast = await pickRecords<Character>(
    storage.characters,
    [story, ...branches].flatMap(({ cast: members }) => members.map(({ characterId }) => characterId)),
  );
  const personas = await pickRecords<Persona>(storage.personas, [story.personaId]);
  const file = createFile(maxBytes);
  file.addStory(read.contents);
  return {
    file: file.finish({
      characters: cast.records,
      personas: personas.records,
      uses: [],
      preferences: { favoriteModelIds: [] },
    }),
    leftOut: read.leftOut + cast.leftOut + personas.leftOut,
  };
}

/**
 * Writes every character, persona, and story to a file, with the preferences and what each model did. The key
 * is never read.
 *
 * @param maxBytes - The largest file to write.
 * @throws {@link BackupError} `backup.export-too-large` for a file no import would read.
 */
export async function exportEverything(
  { storage, preferences }: { storage: Library; preferences: Preferences },
  maxBytes: number = BACKUP_MAX_BYTES,
): Promise<Export> {
  const file = createFile(maxBytes);
  const unreadable = await Promise.all([
    storage.stories.listUnreadable(),
    storage.characters.listUnreadable(),
    storage.personas.listUnreadable(),
    storage.uses.listUnreadable(),
  ]);
  let leftOut = unreadable.flat().length;
  for (const { id } of await storage.stories.list()) {
    // One after another, so the vectors of only one story are ever in memory.
    // oxlint-disable-next-line no-await-in-loop
    const read = await readStory(storage, id);
    // One deleted since the list was read is not missing from the file.
    if (read) {
      file.addStory(read.contents);
      leftOut += read.leftOut;
    }
  }
  // Read after the stories, so that who a story made meanwhile is played by is there too.
  const [characters, personas, uses, nextModelId, favoriteModelIds] = await Promise.all([
    storage.characters.list(),
    storage.personas.list(),
    storage.uses.list(),
    preferences.getNextModelId(),
    preferences.getFavoriteModelIds(),
  ]);
  return { file: file.finish({ characters, personas, uses, preferences: { nextModelId, favoriteModelIds } }), leftOut };
}

async function readStory(
  storage: Library,
  id: string,
): Promise<{ contents: StoryContents; leftOut: number } | undefined> {
  // Memory first: when a reply arrives in between, the file misses its memory, which the story catches up on,
  // and never holds memory of a message it does not have.
  const memory = await storage.memory.listAll(id);
  const messages = await storage.messages.listAll(id);
  const branches = await storage.branches.list(id);
  const unreadable = await Promise.all([
    storage.memory.listUnreadable(id),
    storage.messages.listUnreadable(id),
    storage.branches.listUnreadable(id),
  ]);
  const story: Story | undefined = await storage.stories.get(id);
  return (
    story && {
      contents: { story, branches, messages, memory: memory.map(({ embedding: _, ...version }) => version) },
      leftOut: unreadable.flat().length,
    }
  );
}

/** Those of the records with these ids that can be read, and how many cannot. */
async function pickRecords<T extends { id: string }>(
  records: { list(): Promise<T[]>; listUnreadable(): Promise<string[]> },
  ids: readonly string[],
): Promise<{ records: T[]; leftOut: number }> {
  const [readable, unreadable] = await Promise.all([records.list(), records.listUnreadable()]);
  return {
    records: readable.filter(({ id }) => ids.includes(id)),
    leftOut: unreadable.filter((id) => ids.includes(id)).length,
  };
}

/** A file written in parts, which stops as soon as it is over the limit rather than once all of it is in memory. */
function createFile(maxBytes: number) {
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  let hasStory = false;

  function add(text: string) {
    const part = encoder.encode(text);
    size += part.byteLength;
    if (size > maxBytes) {
      throw new BackupError("backup.export-too-large");
    }
    parts.push(part);
  }

  add(`{"app":${JSON.stringify(BACKUP_APP)},"version":${FORMAT_VERSION},"stories":[`);
  return {
    addStory(contents: StoryContents) {
      add(`${hasStory ? "," : ""}${JSON.stringify(contents)}`);
      hasStory = true;
    },
    finish(rest: Omit<Backup, "stories">): Blob {
      add(`],${JSON.stringify(rest).slice(1)}`);
      return new Blob(parts, { type: "application/json" });
    },
  };
}
