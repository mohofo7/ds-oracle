"use client";

import { useRef, useState } from "react";
import { BUILTIN_FONTS, emptyKit, MAX_IMAGES, MAX_KIT_BYTES, parseKit, type BrandKit, type BuiltinFontId, type FontRef, type Radius } from "@/lib/brand/kit";
import { deriveTheme } from "@/lib/brand/theme";
import { prepareBrandImage, prepareFont, slugify } from "@/lib/client/brand-assets";
import { downloadFile } from "@/lib/client/download";
import { IMAGE_TYPES } from "@/lib/generate/image";
import { button, field, select } from "./studio-ui";

const RADII: Record<Radius, string> = { none: "None", sm: "Small", md: "Medium", lg: "Large", full: "Full" };
const FONT_IDS = Object.keys(BUILTIN_FONTS) as BuiltinFontId[];
const SAME = "same";
const label = "flex flex-col gap-1 font-bold";
const input = `${field} p-1.5 font-normal`;
const thumb = "block size-10 border-2 border-ink object-contain";
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const fontValue = (f?: FontRef) => (!f ? SAME : f.kind === "builtin" ? f.id : "file");

interface Props {
  kit: BrandKit | null;
  onChange(kit: BrandKit | null): void;
  disabled?: boolean;
}

/** Builds, imports and exports the brand kit. Only kits that pass the schema reach `onChange`. */
export function BrandPanel({ kit, onChange, disabled }: Props) {
  const k = kit ?? emptyKit();
  const [error, setError] = useState<string | null>(null);
  // The hex text while it isn't a full #rrggbb yet.
  const [hex, setHex] = useState<string | null>(null);
  const [fontTarget, setFontTarget] = useState<"fontBody" | "fontHeading">("fontBody");
  const fontFile = useRef<HTMLInputElement>(null);
  const logoFile = useRef<HTMLInputElement>(null);
  const imageFile = useRef<HTMLInputElement>(null);
  const kitFile = useRef<HTMLInputElement>(null);

  // A rejected edit (too large, bad name…) shows why and keeps the previous kit.
  function commit(next: BrandKit) {
    try {
      onChange(parseKit(JSON.stringify(next)));
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }
  const theme = (t: Partial<BrandKit["theme"]>) => commit({ ...k, theme: { ...k.theme, ...t } });
  const setImage = (i: number, patch: Partial<BrandKit["images"][number]>) => commit({ ...k, images: k.images.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  /** Run a file input's handler, then reset it so the same file can be picked again. */
  const onFile = (f: (file: File) => Promise<void>) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) f(file).catch((err: unknown) => setError(message(err)));
  };

  function pickFont(target: "fontBody" | "fontHeading", value: string) {
    if (value === SAME) theme({ fontHeading: undefined });
    else if (value !== "file") theme({ [target]: { kind: "builtin", id: value as BuiltinFontId } });
  }

  const fontSelect = (target: "fontBody" | "fontHeading", text: string) => {
    const f = k.theme[target];
    // Upload is a button, not an option: arrow keys on a closed select fire change and would open the file dialog.
    return (
      <div className="flex items-end gap-2">
        <label className={label}>
          {text}
          <select value={fontValue(f)} onChange={(e) => pickFont(target, e.target.value)} className={select}>
            {target === "fontHeading" && <option value={SAME}>Same as body</option>}
            {FONT_IDS.map((id) => (
              <option key={id} value={id}>
                {BUILTIN_FONTS[id].label}
              </option>
            ))}
            {f?.kind === "file" && <option value="file">{f.family}</option>}
          </select>
        </label>
        <button
          type="button"
          aria-label={`Upload ${text.toLowerCase()}`}
          onClick={() => {
            setFontTarget(target);
            fontFile.current?.click();
          }}
          className={button}
        >
          Upload font
        </button>
      </div>
    );
  };

  const warning = deriveTheme(k.theme).warning;

  return (
    <div id="brand-menu" className="border-2 border-ink bg-white p-3 text-[0.875rem]">
      <fieldset disabled={disabled} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className="sr-only">Brand kit</legend>
        <label className={label}>
          Organization name
          <input value={k.name} maxLength={60} onChange={(e) => commit({ ...k, name: e.target.value })} className={input} />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className={label}>
            Primary color
            <input type="color" value={k.theme.primary} onChange={(e) => theme({ primary: e.target.value })} className="h-9 w-14 cursor-pointer border-2 border-ink bg-white" />
          </label>
          <label className={label}>
            Hex
            <input
              value={hex ?? k.theme.primary}
              maxLength={7}
              spellCheck={false}
              onChange={(e) => {
                const v = e.target.value.trim();
                if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                  setHex(null);
                  theme({ primary: v.toLowerCase() });
                } else setHex(v);
              }}
              onBlur={() => setHex(null)}
              className={`${input} w-24 font-mono`}
            />
          </label>
          <label className={label}>
            Radius
            <select value={k.theme.radius} onChange={(e) => theme({ radius: e.target.value as Radius })} className={select}>
              {(Object.keys(RADII) as Radius[]).map((r) => (
                <option key={r} value={r}>
                  {RADII[r]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p role="status" className="m-0 text-[0.8125rem] font-bold text-danger empty:hidden">
          {warning}
        </p>
        <div className="flex flex-wrap gap-3">
          {fontSelect("fontBody", "Body font")}
          {fontSelect("fontHeading", "Heading font")}
        </div>
        <input
          ref={fontFile}
          type="file"
          accept=".woff2,.woff,.ttf"
          className="sr-only"
          tabIndex={-1}
          aria-label="Font file"
          onChange={onFile(async (file) => theme({ [fontTarget]: { kind: "file", ...(await prepareFont(file)) } }))}
        />

        <div className="flex flex-col gap-1">
          <span className="font-bold">Logo</span>
          <div className="flex flex-wrap items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL from the kit */}
            {k.logo && <img src={k.logo.data} alt="" className={thumb} />}
            <input
              ref={logoFile}
              type="file"
              accept={[...IMAGE_TYPES, "image/svg+xml"].join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-label="Logo file"
              onChange={onFile(async (file) => {
                const data = await prepareBrandImage(file, { allowSvg: true });
                commit({ ...k, logo: { data, alt: k.logo?.alt ?? (k.name ? `${k.name} logo` : "Logo") } });
              })}
            />
            <button type="button" onClick={() => logoFile.current?.click()} className={button}>
              {k.logo ? "Replace logo" : "Upload logo"}
            </button>
            {k.logo && (
              <button type="button" onClick={() => commit({ ...k, logo: undefined })} className={button}>
                Remove logo
              </button>
            )}
          </div>
          {k.logo && (
            <label className={label}>
              Logo alt text
              <input value={k.logo.alt} maxLength={120} onChange={(e) => commit({ ...k, logo: { ...k.logo!, alt: e.target.value } })} className={input} />
            </label>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <span className="font-bold">
            Images ({k.images.length} of {MAX_IMAGES})
          </span>
          {k.images.map((img, i) => (
            <fieldset key={i} className="m-0 flex min-w-0 flex-wrap items-end gap-2 border-t border-ink/15 p-0 pt-2">
              <legend className="sr-only">Image {img.name}</legend>
              {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL from the kit */}
              <img src={img.data} alt="" className={thumb} />
              <label className={label}>
                Name
                <input value={img.name} maxLength={32} spellCheck={false} onChange={(e) => setImage(i, { name: e.target.value.toLowerCase() })} className={`${input} w-32 font-mono`} />
              </label>
              <label className={`${label} min-w-32 flex-1`}>
                Label
                <input value={img.label} maxLength={120} onChange={(e) => setImage(i, { label: e.target.value })} className={input} />
              </label>
              <button type="button" aria-label={`Remove image ${img.name}`} onClick={() => commit({ ...k, images: k.images.filter((_, j) => j !== i) })} className={button}>
                Remove
              </button>
            </fieldset>
          ))}
          <input
            ref={imageFile}
            type="file"
            accept={IMAGE_TYPES.join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-label="Brand image file"
            onChange={onFile(async (file) => {
              const data = await prepareBrandImage(file, { allowSvg: false });
              const stem = file.name.replace(/\.[^.]+$/, "");
              const base = slugify(stem) || "image";
              let name = base;
              for (let n = 2; k.images.some((x) => x.name === name); n++) name = `${base.slice(0, 28)}-${n}`;
              commit({ ...k, images: [...k.images, { name, label: stem.slice(0, 120), data }] });
            })}
          />
          {k.images.length < MAX_IMAGES && (
            <button type="button" onClick={() => imageFile.current?.click()} className={`${button} self-start`}>
              Add image
            </button>
          )}
        </div>

        {error && (
          <p role="alert" className="m-0 border-2 border-danger p-2 text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2 border-t-2 border-ink pt-3">
          <button type="button" disabled={!kit} onClick={() => downloadFile(`${slugify(k.name) || "brand"}-brand-kit.json`, JSON.stringify(k), "application/json")} className={button}>
            Export kit
          </button>
          <input
            ref={kitFile}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            tabIndex={-1}
            aria-label="Kit file"
            onChange={onFile(async (file) => {
              if (file.size > MAX_KIT_BYTES) throw new Error("Brand kit is larger than 2 MB.");
              onChange(parseKit(await file.text()));
              setError(null);
            })}
          />
          <button type="button" onClick={() => kitFile.current?.click()} className={button}>
            Import kit
          </button>
          <button
            type="button"
            disabled={!kit}
            onClick={() => {
              onChange(null);
              setError(null);
            }}
            className={button}
          >
            Clear
          </button>
        </div>
      </fieldset>
    </div>
  );
}
