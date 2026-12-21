// Poster theme (app/theme): square corners, 2px ink rules, one accent. Focus rings come from the theme.
export const off = "disabled:cursor-not-allowed disabled:opacity-40";
export const button = `inline-flex cursor-pointer items-center gap-1.5 border-2 border-ink bg-paper px-2.5 py-1 text-[0.8125rem] font-bold text-ink transition-colors duration-200 hover:bg-ink hover:text-paper aria-pressed:bg-ink aria-pressed:text-paper disabled:hover:bg-paper disabled:hover:text-ink ${off}`;
export const field = "border-2 border-ink bg-white p-2.5 text-ink placeholder:text-ink/60 focus-visible:outline-offset-0";
export const select = `border-2 border-ink bg-white px-1.5 py-1 font-normal text-ink ${off}`;
