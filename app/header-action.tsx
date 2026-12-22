"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

/** The landing page's main action: a plain link over the hero, a filled button once the hero has scrolled past. */
export function HeaderAction() {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const bar = ref.current?.closest("header");
    const hero = document.querySelector("[data-hero]");
    if (!bar || !hero) return;
    const io = new IntersectionObserver(([e]) => bar.toggleAttribute("data-past", !e.isIntersecting), { rootMargin: "-66px 0px 0px 0px" });
    io.observe(hero);
    return () => io.disconnect();
  }, []);
  return <Link ref={ref} href="/studio" className="nav-cta">Open studio</Link>;
}
