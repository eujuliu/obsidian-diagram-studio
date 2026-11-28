/**
 * Official PlantUML text encoding (https://plantuml.com/text-encoding):
 * UTF-8 -> raw DEFLATE -> base64 with the alphabet below.
 * Verified against the reference vector from the PlantUML docs.
 * Falls back to the documented "~h" hex format when CompressionStream
 * is unavailable (older mobile WebViews).
 */
const ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";

function encode64(data: Uint8Array): string {
  let out = "";
  for (let i = 0; i < data.length; i += 3) {
    const b1 = data[i] ?? 0;
    const b2 = data[i + 1] ?? 0;
    const b3 = data[i + 2] ?? 0;
    out +=
      ALPHABET.charAt(b1 >> 2) +
      ALPHABET.charAt(((b1 & 0x3) << 4) | (b2 >> 4)) +
      ALPHABET.charAt(((b2 & 0xf) << 2) | (b3 >> 6)) +
      ALPHABET.charAt(b3 & 0x3f);
  }
  return out;
}

async function deflateRaw(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new CompressionStream("deflate-raw"));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

export async function encodePlantuml(source: string): Promise<string> {
  const bytes = new TextEncoder().encode(source);
  const deflated = await deflateRaw(bytes);
  if (deflated) return encode64(deflated);
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return "~h" + hex;
}
