import { describe, expect, it } from "vitest";
import type { LibraryId } from "../libraries";
import { uxLint } from "./ux-lint";

const wrap = (body: string) => `export default function X() { return (${body}); }`;
const rule = (code: string, lib: LibraryId, id: string) => uxLint(code, lib).filter((p) => p.message.startsWith(`${id}:`));

describe("ux-one-primary", () => {
  it("flags two primary buttons in one container", () => {
    const s = rule(wrap(`<CardFooter><Button>Save</Button><Button>Send</Button></CardFooter>`), "shadcn", "ux-one-primary");
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ source: "ux", guideline: "builtin/ux-one-primary", line: 1 });
    expect(rule(wrap(`<Group><Button>A</Button><Button variant="filled">B</Button></Group>`), "mantine", "ux-one-primary")).toHaveLength(1);
  });
  it("allows one primary plus a secondary", () => {
    expect(rule(wrap(`<CardFooter><Button>Save</Button><Button variant="outline">Cancel</Button></CardFooter>`), "shadcn", "ux-one-primary")).toHaveLength(0);
    expect(rule(wrap(`<Group><Button>Save</Button><Button variant="default">Cancel</Button></Group>`), "mantine", "ux-one-primary")).toHaveLength(0);
  });
  it("allows primaries in different containers", () => {
    const code = wrap(`<div><CardFooter><Button>A</Button></CardFooter><CardFooter><Button>B</Button></CardFooter></div>`);
    expect(rule(code, "shadcn", "ux-one-primary")).toHaveLength(0);
    expect(rule(code.replace(/CardFooter/g, "Group"), "mantine", "ux-one-primary")).toHaveLength(0);
  });
});

describe("ux-confirm-destructive", () => {
  it("flags a bare destructive button", () => {
    expect(rule(wrap(`<Button variant="destructive" onClick={del}>Delete</Button>`), "shadcn", "ux-confirm-destructive")).toHaveLength(1);
    expect(rule(wrap(`<Button color="red">Delete</Button>`), "mantine", "ux-confirm-destructive")).toHaveLength(1);
    expect(rule(wrap(`<Button color="red.8">Delete</Button>`), "mantine", "ux-confirm-destructive")).toHaveLength(1);
  });
  it("allows it inside an AlertDialog", () => {
    for (const tag of ["AlertDialogTrigger asChild", "AlertDialogContent", "AlertDialogAction"]) {
      const close = tag.split(" ")[0];
      expect(rule(wrap(`<${tag}><Button variant="destructive">Delete</Button></${close}>`), "shadcn", "ux-confirm-destructive")).toHaveLength(0);
    }
  });
  it("allows it in a Modal or when it opens one", () => {
    expect(rule(wrap(`<Modal opened onClose={c}><Button color="red">Delete</Button></Modal>`), "mantine", "ux-confirm-destructive")).toHaveLength(0);
    expect(rule(wrap(`<Button color="red" onClick={open}>Delete</Button>`), "mantine", "ux-confirm-destructive")).toHaveLength(0);
    expect(rule(wrap(`<Button color="red" onClick={() => openDelete()}>Delete</Button>`), "mantine", "ux-confirm-destructive")).toHaveLength(0);
  });
});

describe("ux-placeholder-label", () => {
  it("flags placeholder-only inputs", () => {
    expect(rule(wrap(`<Input placeholder="Email" />`), "shadcn", "ux-placeholder-label")).toHaveLength(1);
    expect(rule(wrap(`<TextInput placeholder="Email" />`), "mantine", "ux-placeholder-label")).toHaveLength(1);
  });
  it("accepts a label", () => {
    expect(rule(wrap(`<div><Label htmlFor="email">Email</Label><Input id="email" placeholder="you@x.com" /></div>`), "shadcn", "ux-placeholder-label")).toHaveLength(0);
    expect(rule(wrap(`<Input aria-label="Email" placeholder="Email" />`), "shadcn", "ux-placeholder-label")).toHaveLength(0);
    expect(rule(wrap(`<TextInput label="Email" placeholder="you@x.com" />`), "mantine", "ux-placeholder-label")).toHaveLength(0);
  });
});
