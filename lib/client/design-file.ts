import { z } from "zod";
import { ImageSchema } from "../generate/image";
import { PlanSchema } from "../generate/plan";
import { CORPUS_IDS, SOURCE_LABELS, type GuidelineSource } from "../guidelines/types";
import { LIBRARY_IDS } from "../libraries";
import { SystemSchema } from "../system/system";
import type { SavedDesign } from "./designs";

/** Room for a 3 MB screenshot and a long version history. */
const MAX_BYTES = 20_000_000;

/** What an exported file holds: a saved design without the id and date, which belong to one browser. */
export type DesignContent = Omit<SavedDesign, "id" | "updated">;

const count = z.number().int().nonnegative();
const DesignFileSchema: z.ZodType<DesignContent & { version: 1 }> = z.object({
  version: z.literal(1),
  title: z.string().max(80),
  library: z.enum(LIBRARY_IDS),
  provider: z.string().max(200),
  request: z.string(),
  instructions: z.array(z.string()),
  plan: PlanSchema.nullable(),
  code: z.string().min(1),
  turns: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    text: z.string(),
    image: z.boolean().optional(),
    attempts: z.array(count).optional(),
    guidelineAttempts: z.array(count).optional(),
  })),
  versions: z.array(z.object({ id: count, label: z.string(), code: z.string() })),
  usedGuidelines: z.array(z.object({
    id: z.string(),
    source: z.enum(Object.keys(SOURCE_LABELS) as [GuidelineSource, ...GuidelineSource[]]),
    page: z.string(),
    heading: z.string(),
    url: z.string().regex(/^(https:\/\/|$)/, "must be an https link"),
  })),
  guidelines: z.object({ builtin: z.boolean(), sources: z.array(z.enum(CORPUS_IDS)) }).optional(),
  image: ImageSchema.optional(),
  system: SystemSchema.optional(),
});

export const designFile = (design: DesignContent): string => JSON.stringify({ version: 1, ...design });

/** Read an exported design. The file can come from anyone, so everything in it is checked. */
export async function parseDesignFile(file: Blob): Promise<DesignContent> {
  if (file.size > MAX_BYTES) throw new Error("This design file is larger than 20 MB.");
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    throw new Error("This is not a design file (invalid JSON).");
  }
  const r = DesignFileSchema.safeParse(json);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new Error(`Design file: ${i.path.join(".") || "file"} ${i.message}`);
  }
  return r.data;
}
