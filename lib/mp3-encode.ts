// WAV (AudioBuffer) to MP3, entirely in the visitor's browser. lamejs is a
// pure-JavaScript LAME port; the paid download encodes the same synthesized
// render the visitor just heard — no upload, no server round trip.

import { Mp3Encoder } from "@breezystack/lamejs";

/** Encode one AudioBuffer as a 128 kbps mono MP3 blob. */
export async function encodeWavToMp3(buffer: AudioBuffer): Promise<Blob> {
  const encoder = new Mp3Encoder(1, buffer.sampleRate, 128);
  const source = buffer.getChannelData(0);
  const pcm = new Int16Array(source.length);
  for (let i = 0; i < source.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, source[i]));
    pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  const chunks: Uint8Array[] = [];
  const blockSize = 1152;
  for (let offset = 0; offset < pcm.length; offset += blockSize) {
    const slice = pcm.subarray(offset, Math.min(offset + blockSize, pcm.length));
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) chunks.push(new Uint8Array(encoded));
  }
  const rest = encoder.flush();
  if (rest.length > 0) chunks.push(new Uint8Array(rest));
  return new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
}
