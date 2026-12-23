/** npm packages that uploaded components may import: the preview bundles these, and its type bundle has their declarations. */
export const SYSTEM_PACKAGES = [
  "react", "react/jsx-runtime", "react-dom", "lucide-react", "sonner", "radix-ui", "@base-ui/react", "class-variance-authority", "clsx", "tailwind-merge",
  "cmdk", "vaul", "recharts", "react-day-picker", "react-hook-form", "react-resizable-panels", "next-themes", "input-otp", "embla-carousel-react", "@shadcn/react/message-scroller",
];

/** Key of the package resolutions in the type bundle (`${PACKAGES_FILE}|<specifier>`). */
export const PACKAGES_FILE = "/packages.ts";

/** What a package import loads in the preview: a module, or one namespace of it. */
export interface PackageRef {
  package: string;
  member?: string;
}

const pascal = (s: string) => s.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("");

/** `@radix-ui/react-dialog` is the same module as `Dialog` from "radix-ui"; `@base-ui/react/dialog` is part of "@base-ui/react". */
export function packageRef(specifier: string): PackageRef | undefined {
  if (SYSTEM_PACKAGES.includes(specifier)) return { package: specifier };
  const radix = specifier.match(/^@radix-ui\/react-([a-z]+(?:-[a-z]+)*)$/);
  if (radix) return { package: "radix-ui", member: pascal(radix[1]) };
  if (/^@base-ui\/react\/[a-z-]+$/.test(specifier)) return { package: "@base-ui/react" };
}
