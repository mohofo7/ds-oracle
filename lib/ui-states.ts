/** What a screen shows besides its normal content. Generated files take one as the optional `state` prop. */
export const UI_STATES = ["loading", "empty", "error"] as const;
export type UiState = (typeof UI_STATES)[number];
