import { describe, expect, it } from "vitest";
import { designFile, parseDesignFile, type DesignContent } from "./design-file";

const design: DesignContent = {
  title: "Inställningar 🎉",
  library: "mantine",
  provider: "anthropic:x",
  request: "Inställningar 🎉",
  instructions: ["Rename it to Update"],
  plan: { summary: "A form", parts: [{ name: "Form", purpose: "Edit", components: ["text-input"], reason: "Labelled" }] },
  code: "export default function A() { return <p>Hej</p> }\n",
  turns: [{ role: "user", text: "Inställningar 🎉", image: true }, { role: "assistant", text: "No problems found.", attempts: [2, 0], guidelineAttempts: [0, 0] }],
  versions: [{ id: 1, label: "First", code: "export default () => null" }],
  usedGuidelines: [{ id: "builtin/x", source: "builtin", page: "Rules", heading: "X", url: "" }],
  guidelines: { builtin: true, sources: ["carbon"] },
  image: { mediaType: "image/png", data: "iVBORw0KGgo=" },
};
const read = (v: unknown) => parseDesignFile(new Blob([typeof v === "string" ? v : JSON.stringify(v)]));
const file = { version: 1, ...design };

describe("design files", () => {
  it("round-trips a whole design", async () => {
    expect(await read(designFile(design))).toEqual(file);
  });

  it("round-trips a hand-written design without a plan or screenshot", async () => {
    const plain: DesignContent = { ...design, request: "", instructions: [], plan: null, turns: [] };
    delete plain.image;
    expect(await read(designFile(plain))).toMatchObject(plain);
  });

  it.each([
    ["not JSON", "nope", "invalid JSON"],
    ["another kind of file", { version: 1, name: "Acme", theme: {} }, "Design file: title"],
    ["a newer version", { ...file, version: 2 }, "Design file: version"],
    ["an unknown library", { ...file, library: "evil" }, "Design file: library"],
    ["a script link", { ...file, usedGuidelines: [{ ...design.usedGuidelines[0], url: "javascript:alert(1)" }] }, "https link"],
    ["an image that is not base64", { ...file, image: { mediaType: "image/png", data: "https://evil.test/x.png" } }, "Design file: image.data"],
  ])("rejects %s", async (_name, content, message) => {
    await expect(read(content)).rejects.toThrow(message);
  });

  it("rejects an oversized file before reading it", async () => {
    await expect(parseDesignFile({ size: 20_000_001 } as Blob)).rejects.toThrow("larger than 20 MB");
  });
});
