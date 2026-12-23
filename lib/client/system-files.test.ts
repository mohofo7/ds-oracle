import { describe, expect, it } from "vitest";
import { guessBase, systemFromFiles } from "./system-files";

const file = (path: string, text = "") => Object.defineProperty(new File([text], path.split("/").at(-1)!), "webkitRelativePath", { value: path.includes("/") ? path : "" });

describe("guessBase", () => {
  it("finds the path the files import each other by", () => {
    expect(guessBase({ "button.tsx": "", "card.tsx": `import { Button } from "@/components/ui/button"\nimport { x } from "radix-ui"` }, "ui")).toBe("@/components/ui");
    expect(guessBase({ "components/button.tsx": "", "components/card.tsx": `import { Button } from "@workspace/ui/components/button"` }, "src")).toBe("@workspace/ui");
    expect(guessBase({ "components/ui/button.tsx": "", "a.tsx": `import { Button } from "@/components/ui/button"` }, "src")).toBe("@");
  });
  it("falls back to the folder name", () => {
    expect(guessBase({ "button.tsx": `import * as React from "react"` }, "ui")).toBe("@/components/ui");
    expect(guessBase({ "button.tsx": `import { Button } from "@base-ui/button"` }, "kit")).toBe("@/kit");
  });
});

describe("systemFromFiles", () => {
  it("keeps source files only, then adds a stylesheet to them", async () => {
    const s = await systemFromFiles([file("acme/button.tsx", "x"), file("acme/button.test.tsx"), file("acme/button.stories.tsx"), file("acme/node_modules/a/b.ts"), file("acme/logo.svg")]);
    expect(s).toMatchObject({ name: "acme", base: "@/acme", files: { "button.tsx": "x" } });
    const more = await systemFromFiles([file("globals.css", ":root{}")], { ...s, name: "Acme" });
    expect(more).toMatchObject({ name: "Acme", base: "@/acme", files: { "button.tsx": "x", "globals.css": ":root{}" } });
    expect(more.id).not.toBe(s.id);
  });
  it("refuses a pick without source files or with too many", async () => {
    await expect(systemFromFiles([file("a/logo.svg")])).rejects.toThrow("No .tsx");
    await expect(systemFromFiles(Array.from({ length: 301 }, (_, i) => file(`a/${i}.tsx`)))).rejects.toThrow("the limit is 300");
  });
});
