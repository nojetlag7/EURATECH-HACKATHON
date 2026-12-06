/** Cached extractions for fictional sample files, keyed by SHA-256 of the original bytes. */
import demo from "@content/cache/demo.json";
import { Extraction, LetterAnalysis } from "../contracts";
import { z } from "zod";

export const SampleEntry = z.object({
  fileName: z.string(),
  hash: z.string(),
  docType: z.string(),
  set: z.enum(["first", "fixed", "letter"]),
  slot: z.string(),
  packId: z.string(),
  extraction: Extraction.optional(),
  letter: LetterAnalysis.optional(),
});
export type SampleEntry = z.infer<typeof SampleEntry>;
export const sampleManifest: SampleEntry[] = z.array(SampleEntry).parse(demo);

export function cachedByHash(hash: string): SampleEntry | undefined {
  return sampleManifest.find((s) => s.hash === hash);
}
export function isSampleHash(hash: string): boolean {
  return sampleManifest.some((s) => s.hash === hash);
}
export function samplesFor(packId: string, set: "first" | "fixed"): SampleEntry[] {
  return sampleManifest.filter((s) => s.packId === packId && s.set === set);
}
