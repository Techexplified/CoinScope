import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "coinscope:favorite_ids";

async function readIds(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeIds(ids: string[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
}

/** All favorited record IDs. */
export async function getFavoriteIds(): Promise<string[]> {
  return readIds();
}

export async function isFavorite(id: string): Promise<boolean> {
  const ids = await readIds();
  return ids.includes(id);
}

export async function addFavorite(id: string): Promise<void> {
  const ids = await readIds();
  if (!ids.includes(id)) {
    await writeIds([...ids, id]);
  }
}

export async function removeFavorite(id: string): Promise<void> {
  const ids = await readIds();
  await writeIds(ids.filter((existing) => existing !== id));
}

/** Toggles favorite status for `id` and returns the new state. */
export async function toggleFavorite(id: string): Promise<boolean> {
  const ids = await readIds();
  const isCurrentlyFavorite = ids.includes(id);
  await writeIds(
    isCurrentlyFavorite
      ? ids.filter((existing) => existing !== id)
      : [...ids, id],
  );
  return !isCurrentlyFavorite;
}


/** Replace the saved favorite IDs after importing a collection backup. */
export async function setFavoriteIds(ids: string[]): Promise<void> {
  await writeIds([...new Set(ids)]);
}
