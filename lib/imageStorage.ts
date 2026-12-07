import { Directory, File, Paths } from "expo-file-system";

export async function saveImagePermanently(sourceUri: string): Promise<string> {
  // Both sides may be saved back-to-back, so make directory creation idempotent
  // and each destination filename unique.
  const imagesDir = new Directory(Paths.document, "coin-images");
  imagesDir.create({ intermediates: true, idempotent: true });

  const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
  const destination = new File(imagesDir, uniqueName);
  const source = new File(sourceUri);

  source.copy(destination);

  if (!destination.exists) {
    throw new Error("The coin photo could not be saved permanently.");
  }

  return destination.uri;
}
