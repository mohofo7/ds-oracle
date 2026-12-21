import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { Studio } from "@/components/studio";

export const metadata: Metadata = { title: "Studio · Design System Oracle" };

export default function StudioPage() {
  return (
    <div className="poster flex h-dvh flex-col" data-accent="violet">
      <SiteHeader current="/studio" />
      <main className="flex min-h-0 flex-1 flex-col text-[0.9375rem]">
        <Studio />
      </main>
    </div>
  );
}
