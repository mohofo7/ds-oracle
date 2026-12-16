/** The component libraries the app can generate for. Client-safe: no file system access. */
export const LIBRARY_IDS = ["shadcn", "mantine"] as const;
export type LibraryId = (typeof LIBRARY_IDS)[number];

export interface LibraryInfo {
  id: LibraryId;
  title: string;
  /** Imports generated code may use besides the library's components. */
  extraImports: string[];
  /** The sandboxed preview page for this library (public/preview/). */
  frame: string;
}

export const LIBRARIES: Record<LibraryId, LibraryInfo> = {
  shadcn: { id: "shadcn", title: "shadcn/ui", extraImports: ["react", "lucide-react", "sonner"], frame: "frame.html" },
  mantine: { id: "mantine", title: "Mantine", extraImports: ["react", "lucide-react", "@mantine/hooks"], frame: "frame-mantine.html" },
};

export const isLibraryId = (v: unknown): v is LibraryId => typeof v === "string" && (LIBRARY_IDS as readonly string[]).includes(v);
