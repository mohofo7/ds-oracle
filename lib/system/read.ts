import type * as TS from "typescript";
import type { PropInfo } from "../catalog";
import { toTitle } from "../ingest/extract";
import { createBundleHost, USER_FILE, type TypeBundle } from "../validate/typecheck";
import { cleanCss, colorNames } from "./css";
import { MAX_COLORS, MAX_COMPONENTS, MAX_EXAMPLE, MAX_EXPORTS, MAX_PROPS, MAX_TEXT } from "./limits";
import { packageRef, PACKAGES_FILE } from "./packages";
import type { FrameSystem, System, SystemInfo, SystemSummary } from "./system";

/** Files every shadcn project has outside its components folder. Used only when the upload doesn't include them. */
const FALLBACKS: [RegExp, string, string][] = [
  [/(^|\/)lib\/utils$/, "__fallback/utils.ts", `import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)) }`],
  [/(^|\/)hooks\/use-mobile$/, "__fallback/use-mobile.ts", `import * as React from "react"
export function useIsMobile() {
  const [mobile, setMobile] = React.useState(false)
  React.useEffect(() => {
    const q = window.matchMedia("(max-width: 767px)")
    const on = () => setMobile(q.matches)
    on()
    q.addEventListener("change", on)
    return () => q.removeEventListener("change", on)
  }, [])
  return mobile
}`],
];

const virtual = (path: string) => `/system/${path}`;
const cut = (s: string, max = MAX_TEXT) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
const isComponentName = (n: string) => /^[A-Z]/.test(n) || n === "default";
/** App pages use the components, they aren't part of the library. */
const isPage = (path: string) => /(^|\/)(app|pages|routes)\//.test(path);

/** `./a/../b` from a file's folder, as a path in the upload; undefined when it leaves the folder. */
function join(from: string, rel: string): string | undefined {
  const out = from.split("/").slice(0, -1);
  for (const part of rel.split("/")) {
    if (part === "..") {
      if (!out.length) return undefined;
      out.pop();
    } else if (part && part !== ".") out.push(part);
  }
  return out.join("/");
}

/** Import path of a file: no extension, and a folder for its index file. */
const entryOf = (base: string, path: string) => `${base}/${path.replace(/\.tsx?$/, "")}`.replace(/\/index$/, "");

/**
 * Read an uploaded component library: what it exports, its props and colors, and compiled modules for the preview.
 * Only parses and typechecks the code, never runs it. `bundle` is shadcn's type bundle, which has the declarations of
 * every package the components may import. Also returns a bundle to typecheck generated code against the library.
 */
export function readSystem(ts: typeof TS, system: System, bundle: TypeBundle): SystemInfo & { bundle: TypeBundle } {
  const files: Record<string, string> = Object.assign(Object.create(null), system.files);
  const { base } = system;

  const find = (path: string): string | undefined => {
    const noJs = path.replace(/\.jsx?$/, "");
    return [path, `${noJs}.tsx`, `${noJs}.ts`, ...(path ? [`${path}/index.tsx`, `${path}/index.ts`] : ["index.tsx", "index.ts"])].find((p) => p in files);
  };
  const resolve = (specifier: string, from: string): string | undefined => {
    const inside = specifier.startsWith(".") ? join(from, specifier) : specifier === base ? "" : specifier.startsWith(`${base}/`) ? specifier.slice(base.length + 1) : undefined;
    const found = inside === undefined ? undefined : find(inside);
    if (found) return found;
    const fallback = FALLBACKS.find(([re]) => re.test(specifier));
    if (fallback) files[fallback[1]] = fallback[2];
    return fallback?.[1];
  };

  // Compile every file and follow its imports. Compiling drops the type-only ones, which the preview doesn't need.
  const modules: FrameSystem["modules"] = {};
  const missing: Record<string, string[]> = {};
  const resolutions: Record<string, string> = {};
  const compile = (path: string) => {
    if (modules[path] || path.endsWith(".css")) return;
    const text = files[path];
    const code = ts.transpileModule(text, {
      fileName: path,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const mod = (modules[path] = { code, imports: {} as FrameSystem["modules"][string]["imports"] });
    missing[path] = [];
    const target = (specifier: string) => {
      const file = resolve(specifier, path);
      return file ? { module: file } : packageRef(specifier);
    };
    for (const [, specifier] of code.matchAll(/\brequire\("([^"]+)"\)/g)) {
      const to = target(specifier);
      if (to && "package" in to && !(`${PACKAGES_FILE}|${specifier}` in bundle.resolutions)) missing[path].push(specifier);
      else if (to) mod.imports[specifier] = to;
      else missing[path].push(specifier);
    }
    for (const { fileName: specifier } of [...ts.preProcessFile(text, true, true).importedFiles, { fileName: "react/jsx-runtime" }]) {
      const to = target(specifier);
      const file = to && ("module" in to ? virtual(to.module) : bundle.resolutions[`${PACKAGES_FILE}|${specifier}`]);
      if (file) resolutions[`${virtual(path)}|${specifier}`] = file;
      if (to && "module" in to) compile(to.module);
    }
  };
  const sources = Object.keys(system.files).filter((p) => /\.tsx?$/.test(p)).sort();
  sources.forEach(compile);

  const entries = Object.fromEntries(sources.map((p) => [entryOf(base, p), p]));
  for (const [entry, path] of Object.entries(entries)) resolutions[`${USER_FILE}|${entry}`] = virtual(path);
  const own: TypeBundle = {
    ...bundle,
    files: { ...bundle.files, ...Object.fromEntries(Object.keys(modules).map((p) => [virtual(p), files[p]])) },
    // Generated code can't fall back to shadcn's own components.
    resolutions: { ...Object.fromEntries(Object.entries(bundle.resolutions).filter(([k]) => !k.startsWith(`${USER_FILE}|@/components/ui/`))), ...resolutions },
  };

  const { host, options } = createBundleHost(ts, own);
  const program = ts.createProgram({ rootNames: sources.map(virtual), options, host });
  const checker = program.getTypeChecker();

  /** Exports that another major version of a package doesn't have: the component would fail in the preview. */
  const wrongVersion = (path: string): string | undefined => {
    for (const d of program.getSemanticDiagnostics(program.getSourceFile(virtual(path)))) {
      const message = ts.flattenDiagnosticMessageText(d.messageText, " ");
      const named = [2305, 2614, 2724].includes(d.code) && message.match(/^(?:Module )?'"([^"]+)"' has no exported member (?:named )?'([^']+)'/);
      const member = d.code === 2339 && message.match(/^Property '([^']+)' does not exist on type 'typeof import\("([^"]+)"\)'/);
      const [pkg, name] = named ? [named[1], named[2]] : member ? [member[2], member[1]] : [];
      if (pkg && !pkg.startsWith("/system/") && !pkg.startsWith(".")) return `the preview's version of ${pkg.replace(/^.*\/node_modules\/((?:@[^/]+\/)?[^/]+).*$/, "$1")} has no "${name}"`;
    }
  };
  /** Why a file can't run in the preview, looking through everything it imports. */
  const problems = new Map<string, string | undefined>();
  const ownProblem = (path: string) => {
    if (!problems.has(path)) problems.set(path, missing[path]?.length ? `needs ${[...new Set(missing[path])].map((m) => `"${m}"`).join(", ")}` : path in modules ? wrongVersion(path) : undefined);
    return problems.get(path);
  };
  const problemOf = (path: string): string | undefined => {
    const seen = new Set<string>();
    const queue = [path];
    for (let p = queue.pop(); p !== undefined; p = queue.pop()) {
      if (seen.has(p)) continue;
      seen.add(p);
      const problem = ownProblem(p);
      if (problem) return p === path ? problem : `imports ${p}, which ${problem}`;
      for (const to of Object.values(modules[p]?.imports ?? {})) if ("module" in to) queue.push(to.module);
    }
  };

  const exportsOf = (path: string) => {
    const symbol = checker.getSymbolAtLocation(program.getSourceFile(virtual(path))!);
    return (symbol ? checker.getExportsOfModule(symbol) : []).flatMap((s) => {
      const real = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
      return real.flags & ts.SymbolFlags.Value ? [{ name: s.name, symbol: real }] : [];
    });
  };
  const typeOf = (s: TS.Symbol) => checker.getTypeOfSymbol(s);
  const isComponent = (e: { name: string; symbol: TS.Symbol }) => isComponentName(e.name) && (typeOf(e.symbol).getCallSignatures().length > 0 || typeOf(e.symbol).getConstructSignatures().length > 0);

  /** Defaults written in the component's parameters: `({ size = "md" })`, also inside forwardRef or memo. */
  const defaultsOf = (s: TS.Symbol): Map<string, string> => {
    const out = new Map<string, string>();
    let node: TS.Node | undefined = s.valueDeclaration ?? s.declarations?.[0];
    if (node && ts.isVariableDeclaration(node)) node = node.initializer;
    if (node && ts.isExportAssignment(node)) node = node.expression;
    while (node && ts.isCallExpression(node)) node = node.arguments[0];
    const binding = node && ts.isFunctionLike(node) ? node.parameters[0]?.name : undefined;
    if (binding && ts.isObjectBindingPattern(binding)) for (const el of binding.elements) if (el.initializer) out.set((el.propertyName ?? el.name).getText(), el.initializer.getText());
    return out;
  };
  /** A union of literals is written out: its alias name alone tells the model nothing. */
  const typeText = (t: TS.Type) => (t.isUnion() && t.types.every((m) => m.flags & ts.TypeFlags.Literal) ? t.types.map((m) => checker.typeToString(m)).join(" | ").replace("false | true", "boolean") : checker.typeToString(t, undefined, ts.TypeFormatFlags.NoTruncation));
  /** The component's own props: HTML attributes from React's types are left out. */
  const propsOf = (s: TS.Symbol): PropInfo[] => {
    const param = typeOf(s).getCallSignatures()[0]?.getParameters()[0];
    if (!param) return [];
    const defaults = defaultsOf(s);
    return checker.getPropertiesOfType(checker.getNonNullableType(typeOf(param)))
      .filter((p) => p.name !== "className" && p.name !== "key" && p.name !== "ref" && !(p.declarations?.length && p.declarations.every((d) => d.getSourceFile().fileName.includes("/@types/react/"))))
      .slice(0, MAX_PROPS)
      .map((p) => {
        const optional = !!(p.flags & ts.SymbolFlags.Optional);
        const type = typeOf(p);
        const value = defaults.get(p.name);
        return { name: cut(p.name), type: cut(typeText(optional ? checker.getNonNullableType(type) : type)), required: !optional && value === undefined, ...(value !== undefined && { default: cut(value) }) };
      });
  };

  // A root index file is the library's public entry: what it exports is imported from there.
  const barrel = find("");
  const viaBarrel = barrel && !problemOf(barrel) ? exportsOf(barrel) : [];

  const skipped: SystemInfo["skipped"] = [];
  const components: SystemSummary["components"] = [];
  const names = new Set<string>();
  for (const path of sources.filter((p) => p.endsWith(".tsx") && !isPage(p) && p !== barrel)) {
    const direct = exportsOf(path);
    if (!direct.some(isComponent)) continue;
    const reason = problemOf(path);
    if (reason) {
      skipped.push({ file: path, reason });
      continue;
    }
    const listed = viaBarrel.filter((e) => (e.symbol.valueDeclaration ?? e.symbol.declarations?.[0])?.getSourceFile().fileName === virtual(path));
    const found = listed.some(isComponent) ? listed : direct;
    if (components.length >= MAX_COMPONENTS) {
      skipped.push({ file: path, reason: `only the first ${MAX_COMPONENTS} components are used` });
      continue;
    }
    const parts = path.replace(/\.tsx$/, "").replace(/\/index$/, "").split("/");
    let name = kebab(parts.at(-1)!) || "component";
    if (names.has(name)) name = kebab(parts.join("-"));
    for (let n = 2, plain = name; names.has(name); n++) name = `${plain}-${n}`;
    names.add(name);
    const title = toTitle(name);
    const main = found.find((e) => isComponent(e) && e.name.toLowerCase() === name.replace(/-/g, "")) ?? found.find((e) => e.name === "default" && isComponent(e)) ?? found.find(isComponent)!;
    const ordered = [main, ...found.filter((e) => e !== main)].slice(0, MAX_EXPORTS);
    const example = main.symbol.getJsDocTags(checker).find((t) => t.name === "example");
    const code = example && ts.displayPartsToString(example.text).replace(/^```\w*\n|\n?```$/g, "").trim();
    components.push({
      name,
      title,
      description: cut(ts.displayPartsToString(main.symbol.getDocumentationComment(checker)).replace(/\s+/g, " ").trim()),
      importPath: found === listed ? base : entryOf(base, path),
      exports: ordered.map((e) => e.name),
      props: Object.fromEntries(ordered.filter(isComponent).map((e) => [e.name === "default" ? title.replace(/ /g, "") : e.name, propsOf(e.symbol)])),
      examples: code ? [{ title: "From its docs", code: code.slice(0, MAX_EXAMPLE) }] : [],
    });
  }

  const css = cleanCss(Object.entries(system.files).filter(([p]) => p.endsWith(".css")).map(([, text]) => text).join("\n"));
  return {
    summary: { name: system.name, components, colors: colorNames(css).slice(0, MAX_COLORS) },
    frame: { id: system.id, modules, entries, css },
    skipped,
    bundle: own,
  };
}
