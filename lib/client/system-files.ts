import { MAX_FILES, MAX_SOURCE_CHARS } from "../system/limits";
import type { System } from "../system/system";

/** Source files that say something about the library: no tests, stories, type stubs, CSS modules or dependencies. */
const wanted = (path: string) =>
  /\.(tsx?|css)$/.test(path) && !/\.(test|spec|stories|story)\.|\.d\.ts$|\.module\.css$/.test(path) && !/(^|\/)(node_modules|dist|build|__tests__|__mocks__|\.[^/]+)\//.test(path);

/** Folder names that say nothing about whose components they are. */
const GENERIC = ["ui", "components", "src", "lib", "app"];

/** The path the files import each other by, e.g. "@/components/ui"; from the folder's name when they only use relative paths. */
export function guessBase(files: Record<string, string>, folder: string): string {
  const paths = new Set(Object.keys(files).map((p) => p.replace(/\.tsx?$/, "").replace(/\/index$/, "")));
  const votes = new Map<string, number>();
  for (const text of Object.values(files)) {
    for (const [, specifier] of text.matchAll(/\bfrom\s+["']([^."'][^"']*)["']/g)) {
      const parts = specifier.split("/");
      // The longest ending that is one of the files. The rest must be more than a package scope.
      for (let i = 1; i < parts.length; i++) {
        const base = parts.slice(0, i).join("/");
        if (!paths.has(parts.slice(i).join("/")) || (base.startsWith("@") && base.length > 1 && i === 1)) continue;
        votes.set(base, (votes.get(base) ?? 0) + 1);
        break;
      }
    }
  }
  const best = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (best) return best;
  return folder === "ui" ? "@/components/ui" : folder === "src" ? "@" : `@/${folder || "components"}`;
}

/** Turn picked files into a component library. `add` puts them next to the files of an earlier pick, such as a global stylesheet. */
export async function systemFromFiles(picked: File[], add?: System): Promise<System> {
  const folder = picked[0]?.webkitRelativePath.split("/")[0] ?? "";
  const list = picked.map((file) => ({ file, path: file.webkitRelativePath ? file.webkitRelativePath.split("/").slice(1).join("/") : file.name })).filter((f) => wanted(f.path));
  if (!list.length) throw new Error("No .tsx, .ts or .css files found there.");
  const count = list.length + Object.keys(add?.files ?? {}).length;
  if (count > MAX_FILES) throw new Error(`That is ${count} files, the limit is ${MAX_FILES}. Pick only the folder with your components.`);
  if (list.reduce((n, f) => n + f.file.size, 0) > MAX_SOURCE_CHARS) throw new Error("These files are larger than 1.5 MB. Pick only the folder with your components.");
  const files = { ...add?.files, ...Object.fromEntries(await Promise.all(list.map(async (f) => [f.path, await f.file.text()] as const))) };
  if (Object.values(files).reduce((n, t) => n + t.length, 0) > MAX_SOURCE_CHARS) throw new Error("These files are larger than 1.5 MB. Pick only the folder with your components.");
  return {
    id: crypto.randomUUID(),
    name: add?.name ?? (GENERIC.includes(folder) || !folder ? "My components" : folder.slice(0, 60)),
    base: add?.base ?? guessBase(files, folder),
    files,
  };
}
