/**
 * CSP for the preview frame: generated code can run scripts (and eval, for compiling it) but can't
 * reach the network beyond the frame's own assets, so it can't exfiltrate anything or load remote code.
 */
export const PREVIEW_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");
