import type { LibraryId } from "./libraries";

/** Shapes of the files written by `pnpm ingest` and read at runtime. */

export interface PropInfo {
  name: string;
  type: string;
  required: boolean;
  default?: string;
}

export interface Example {
  title: string;
  code: string;
}

export interface ComponentRecord {
  /** Registry name, e.g. "alert-dialog". */
  name: string;
  /** Display name, e.g. "Alert Dialog". */
  title: string;
  description: string;
  /** Search terms from the library's docs, when it has them. */
  keywords?: string[];
  /** Import path generated code must use. */
  importPath: string;
  /** Every export, main component first. */
  exports: string[];
  /** Exported components other than the main one, e.g. CardHeader. */
  subComponents: string[];
  /** Radix primitive it wraps (shadcn/ui only), e.g. "Dialog" (from `import { Dialog as DialogPrimitive } from "radix-ui"`). */
  radixPrimitive: string | null;
  /** Props per exported component. HTML attributes inherited from React are left out. */
  props: Record<string, PropInfo[]>;
  /** How props were extracted. */
  propsSource: "docgen" | "ts";
  examples: Example[];
  docsUrl: string;
}

export interface Catalog {
  /** Which library (lib/libraries.ts); catalogs written before Mantine was added have none and are shadcn. */
  id?: LibraryId;
  /** Display name, e.g. "shadcn/ui". */
  library: string;
  commit: string;
  components: ComponentRecord[];
}

export interface VectorIndex {
  provider: { id: string; dimensions: number };
  /** One vector per component, same order as the catalog. */
  items: { name: string; vector: number[] }[];
}

export interface Tokens {
  light: Record<string, string>;
  dark: Record<string, string>;
}
