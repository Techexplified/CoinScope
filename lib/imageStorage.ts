import { Directory, File, Paths } from "expo-file-system";

export async function saveImagePermanently(sourceUri: string): Promise<string> {
  // Create coin-images directory inside the app's Documents folder
  const imagesDir = new Directory(Paths.document, "coin-images");

  if (!imagesDir.exists) {
    imagesDir.create({ intermediates: true });
  }

  // Create destination file
  const destination = new File(imagesDir, `${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`);

  // Copy the picked image to permanent storage
  const source = new File(sourceUri);

  source.copy(destination);

  // Return the permanent URI
  return destination.uri;
}
