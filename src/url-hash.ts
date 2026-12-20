import LZString from "lz-string";

/** Compress Mermaid source for the URL hash (without the leading `#`). */
export function encodeSource(source: string): string {
  return LZString.compressToEncodedURIComponent(source);
}

/** Inverse of encodeSource. Returns null if the hash is empty or corrupt. */
export function decodeSource(hash: string): string | null {
  if (!hash) return null;
  try {
    const decoded = LZString.decompressFromEncodedURIComponent(hash);
    return decoded?.trim() && encodeSource(decoded) === hash ? decoded : null;
  } catch {
    return null;
  }
}
