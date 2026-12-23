import { z } from "zod";

export const PlanSchema = z.object({
  summary: z.string().describe("One sentence describing the UI."),
  parts: z
    .array(
      z.object({
        name: z.string().describe("Short name of the UI part, e.g. 'Profile form'."),
        purpose: z.string().describe("What this part does for the user."),
        components: z.array(z.string()).describe("Candidate component names from the catalog, best first."),
        reason: z.string().describe("Why these components fit this part."),
      }),
    )
    .min(1),
});
export type Plan = z.infer<typeof PlanSchema>;
