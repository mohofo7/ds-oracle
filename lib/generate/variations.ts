/** Layout directions for "Compare 3 layouts": each draft of the same request gets one, so the drafts really differ. */
export const VARIATIONS = [
  { title: "Focused column", direction: "One focused column. Put the main task first and stack the rest below it in clear sections, with nothing beside it." },
  { title: "Side by side", direction: "Two regions next to each other on wide screens: the main content, and a secondary region (navigation, summary or details) beside it. Stack them on narrow screens." },
  { title: "Overview", direction: "A compact overview. Group the content into a grid of cards, or into tabs, so most of it is in view without scrolling." },
] as const;
