// Passing a full base64 image string through expo-router URL params isn't safe
// (there are practical length limits, and it gets serialized/escaped). Since the
// scan flow always does Home -> Scan Results in the same JS session, we just hand
// the picked image off through a plain in-memory slot instead.

export type PendingImage = {
  uri: string;
  base64: string | null;
  mimeType: string;
  // Optional back (reverse) side of the coin.
  backUri?: string | null;
  backBase64?: string | null;
  backMimeType?: string | null;
};

let pendingImage: PendingImage | null = null;

export function setPendingImage(image: PendingImage) {
  pendingImage = image;
}

// Reads and clears the slot so a stale image can't be reused if the user
// navigates back to the results screen some other way.
export function consumePendingImage(): PendingImage | null {
  const image = pendingImage;
  pendingImage = null;
  return image;
}
