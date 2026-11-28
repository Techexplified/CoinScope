import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, File, Paths } from "expo-file-system";

const PROFILE_KEY = "coinscope:user_profile";
const PROFILE_DIR = "profile";

export type CollectorLevel = "Beginner" | "Hobbyist" | "Expert";

export interface UserProfile {
  fullName: string;
  username: string;
  country: string;
  level: CollectorLevel;
  /** Optional contact number. */
  phone?: string;
  /** Original profile creation time; preserved when the profile is edited. */
  createdAt?: number;
  /** Permanent file:// URI of the profile photo, or null. */
  photoUri: string | null;
  updatedAt: number;
}

export async function getProfile(): Promise<UserProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as UserProfile)
      : null;
  } catch {
    return null;
  }
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

/**
 * Copies a picked/captured image into the app's Documents folder so it
 * survives cache clears, and removes the previous profile photo if replaced.
 */
export async function saveProfilePhotoPermanently(
  sourceUri: string,
  previousUri?: string | null,
): Promise<string> {
  const dir = new Directory(Paths.document, PROFILE_DIR);
  if (!dir.exists) {
    dir.create({ intermediates: true });
  }

  // Already stored permanently (e.g. user didn't change the photo).
  if (sourceUri.startsWith(dir.uri)) return sourceUri;

  const destination = new File(dir, `avatar-${Date.now()}.jpg`);
  new File(sourceUri).copy(destination);

  if (previousUri && previousUri !== destination.uri) {
    try {
      const old = new File(previousUri);
      if (old.exists) old.delete();
    } catch {
      // Non-critical.
    }
  }
  return destination.uri;
}

/** Removes the locally stored profile and its app-managed photo. */
export async function deleteProfile(): Promise<void> {
  const current = await getProfile();
  await AsyncStorage.removeItem(PROFILE_KEY);

  if (current?.photoUri) {
    try {
      const dir = new Directory(Paths.document, PROFILE_DIR);
      if (current.photoUri.startsWith(dir.uri)) {
        const photo = new File(current.photoUri);
        if (photo.exists) photo.delete();
      }
    } catch {
      // Removing the profile record is the important operation.
    }
  }
}
