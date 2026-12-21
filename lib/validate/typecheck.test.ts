import path from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";
import { buildTypeBundle } from "./types-bundle";
import { brandDts } from "../brand/module";
import { createTypechecker } from "./typecheck";

// Needs vendor/ (pnpm vendor). Building the bundle takes a few seconds.
describe("typecheck against the library's .d.ts", () => {
  let check: ReturnType<typeof createTypechecker>;
  beforeAll(() => {
    check = createTypechecker(ts, buildTypeBundle(path.resolve(".")));
  }, 60_000);

  it("accepts valid code", () => {
    const code = `import { useState } from "react"
import { Mail } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle } from "@/components/ui/card"
export default function A() {
  const [n, setN] = useState(0)
  return <Card><CardHeader><CardTitle>{n}</CardTitle></CardHeader><Button variant="outline" size="sm" onClick={() => { setN(n + 1); toast("hi") }}><Mail />Go</Button></Card>
}`;
    expect(check(code)).toEqual([]);
  }, 60_000);

  it("reports wrong props, missing exports and unknown modules with line numbers", () => {
    const code = `import { Button } from "@/components/ui/button"
import { CardBody } from "@/components/ui/card"
import axios from "axios"
export default function A() {
  return <Button variant="huge">x</Button>
}`;
    const problems = check(code);
    const text = problems.map((p) => `${p.line}: ${p.message}`).join("\n");
    expect(text).toMatch(/2: TS2305.*CardBody/);
    expect(text).toMatch(/3: TS2307.*axios/);
    expect(text).toMatch(/5: TS2322.*huge/);
  });

  it("types @/brand from the kit's image names", () => {
    const code = `import { BrandImage } from "@/brand"
export default () => <BrandImage name="hero" alt="" />`;
    expect(check(code)).toEqual([]);
    const problems = check(code, { brandDts: brandDts(["team"]) });
    expect(problems).toHaveLength(1);
    expect(problems[0].source).toBe("typecheck");
    expect(problems[0].message).toContain('"hero"');
    expect(check(code)).toEqual([]);
  });
});

describe("typecheck against Mantine's .d.ts", () => {
  let check: ReturnType<typeof createTypechecker>;
  beforeAll(() => {
    check = createTypechecker(ts, buildTypeBundle(path.resolve("."), "mantine"));
  }, 60_000);

  it("accepts valid code and reports wrong props", () => {
    expect(
      check(`import { useDisclosure } from "@mantine/hooks"
import { Mail } from "lucide-react"
import { Button, Card, Stack, TextInput } from "@mantine/core"
export default function A() {
  const [opened, { toggle }] = useDisclosure(false)
  return <Card withBorder><Stack gap="md"><TextInput label="Name" /><Button leftSection={<Mail size={16} />} onClick={toggle}>{opened ? "a" : "b"}</Button></Stack></Card>
}`),
    ).toEqual([]);
    const text = check(`import { Button } from "@mantine/core"
export default function A() { return <Button variant={42}>x</Button> }`).map((p) => `${p.line}: ${p.message}`).join("\n");
    expect(text).toMatch(/2: TS2322/);
  }, 60_000);
});
