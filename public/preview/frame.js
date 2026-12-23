// Runs generated code inside the sandboxed preview iframe. Messages:
//   in:  { type: "render", id, code, state? }  |  { type: "theme", dark }  |  { type: "hello" }  |  { type: "select-mode", on }
//        | { type: "brand", brand }   (a FrameBrand from lib/brand/frame.ts, or null: theme overrides and the @/brand assets)
//        | { type: "system", system }   (uploaded components: a FrameSystem from lib/system/system.ts; frame-system.html only)
//   out: { type: "ready" } | { type: "rendered", id, violations } | { type: "error", id, phase: "compile" | "runtime", message }
//        | { type: "select", line, name, props, text }   (an element the user clicked in select mode, to mention in the chat)
// `violations` are axe-core accessibility results for the rendered UI.
(function () {
  "use strict";
  var modules = window.__previewModules;
  var React = modules.react;
  var ReactDOMClient = modules["react-dom/client"];
  var parent = window.parent;
  var current = 0;
  var esbuildReady = window.esbuild.initialize({ wasmURL: new URL("build/esbuild.wasm", location.href).href, worker: false });

  function post(msg) {
    parent.postMessage(msg, "*"); // The parent checks event.source; the payload holds no secrets.
  }
  function fail(id, phase, err) {
    var message = err && err.message ? err.message : String(err);
    post({ type: "error", id: id, phase: phase, message: message.slice(0, 4000) });
  }

  // Uploaded components: compiled modules, each run on first import.
  var system = null;
  var systemLoaded = {};
  var packages = {};
  // Compiled components read a package's default export through this flag; bundled namespaces don't carry it.
  function packageModule(ref) {
    var key = ref.package + "#" + (ref.member || "");
    if (!packages[key]) {
      var m = ref.member ? modules[ref.package][ref.member] : modules[ref.package];
      packages[key] = m.__esModule || !("default" in m) ? m : Object.assign({}, m, { __esModule: true });
    }
    return packages[key];
  }
  function systemModule(path) {
    if (systemLoaded[path]) return systemLoaded[path].exports;
    if (/\.css$/.test(path)) return {};
    var source = system.modules[path];
    var mod = (systemLoaded[path] = { exports: {} });
    function require(name) {
      var to = source.imports[name];
      if (!to) throw new Error(path + " needs \"" + name + "\", which the preview doesn't have.");
      return to.module ? systemModule(to.module) : packageModule(to);
    }
    try {
      new Function("require", "module", "exports", "process", source.code)(require, mod, mod.exports, { env: { NODE_ENV: "production" } });
    } catch (e) {
      delete systemLoaded[path];
      throw e;
    }
    return mod.exports;
  }
  var systemStyle = null;
  var dropped = {};
  // One unknown class in an @apply (say, from a Tailwind plugin) makes Tailwind fail, and it stays failed. Drop the class and start a new Tailwind.
  function dropUnknownClass(message) {
    var m = systemStyle && /unknown utility class `([^`]+)`/.exec(message);
    if (!m) return false;
    if (dropped[m[1]]) return true; // the failed instance repeats its error on every change
    var css = systemStyle.textContent.replace(/@apply[^;}]*/g, function (rule) {
      var classes = rule.split(/\s+/).filter(function (c) { return c !== m[1]; });
      return classes.length > 1 ? classes.join(" ") : "";
    });
    if (css === systemStyle.textContent) return false;
    dropped[m[1]] = true;
    systemStyle.textContent = css;
    var script = document.createElement("script");
    script.src = "build/tailwind.js";
    document.head.appendChild(script);
    return true;
  }
  function applySystem(s) {
    system = s;
    var style = (systemStyle = document.createElement("style"));
    style.type = "text/tailwindcss";
    style.textContent = s.css;
    document.head.appendChild(style); // After the default theme, so the library's tokens win.
  }

  function requireModule(name) {
    if (system && Object.prototype.hasOwnProperty.call(system.entries, name)) return systemModule(system.entries[name]);
    if (Object.prototype.hasOwnProperty.call(modules, name)) return modules[name];
    throw new Error("Cannot import \"" + name + "\" in the preview. Allowed: " + Object.keys(modules).join(", "));
  }

  var Boundary = (function () {
    function B(props) {
      React.Component.call(this, props);
      this.state = { error: null };
    }
    B.prototype = Object.create(React.Component.prototype);
    B.getDerivedStateFromError = function (error) {
      return { error: error };
    };
    B.prototype.componentDidCatch = function (error) {
      fail(this.props.id, "runtime", error);
    };
    B.prototype.componentDidMount = function () {
      if (!this.state.error) audit(this.props.id);
    };
    B.prototype.render = function () {
      return this.state.error ? null : this.props.children;
    };
    return B;
  })();

  var reactRoot = null;
  var dark = false;
  var brand = null; // FrameBrand or null; @/brand components read it at render time.
  var brandTheme; // Mantine theme built from brand.mantine.
  var brandVersion = 0;

  // @/brand: always importable, so code using it renders (with placeholders) with or without a kit.
  var h = React.createElement;
  function without(props, keys) {
    var out = {};
    for (var k in props) if (keys.indexOf(k) < 0) out[k] = props[k];
    return out;
  }
  // Neutral placeholder: colors come from the surrounding text, not from a palette.
  function placeholder(tag, props, text, style) {
    var p = without(props, ["src", "alt", "name", "children"]);
    p.role = "img";
    p["aria-label"] = text;
    p.style = Object.assign({ display: "flex", alignItems: "center", justifyContent: "center", border: "1px dashed currentColor",
      borderRadius: "var(--radius, 0.5rem)", opacity: 0.6, font: "inherit", fontSize: "0.875rem" }, style, props.style);
    return h(tag, p, text);
  }
  function Logo(props) {
    if (brand && brand.logo) return h("img", Object.assign(without(props, ["children"]), { src: brand.logo.src, alt: brand.logo.alt }));
    if (brand && brand.name) return h("span", Object.assign(without(props, ["src", "alt"]), { style: Object.assign({ fontWeight: 700 }, props.style) }), brand.name);
    return placeholder("span", props, "Logo", { display: "inline-flex", padding: "0.25rem 0.75rem" });
  }
  function BrandImage(props) {
    var img = brand && Object.prototype.hasOwnProperty.call(brand.images, props.name) ? brand.images[props.name] : null;
    if (img) return h("img", Object.assign(without(props, ["name", "children"]), { src: img.src, alt: props.alt != null ? props.alt : img.label }));
    return placeholder("div", props, String(props.name), { minHeight: "8rem", background: "color-mix(in srgb, currentColor 8%, transparent)" });
  }
  modules["@/brand"] = { Logo: Logo, BrandImage: BrandImage };

  function applyBrand(b) {
    if (!b && !brand) return; // No kit before or after: keep the frame exactly as without the feature.
    brand = b;
    brandVersion++;
    var Mantine = modules["@mantine/core"];
    brandTheme = b && Mantine ? Mantine.createTheme(b.mantine) : undefined;
    var style = document.getElementById("brand-style");
    if (!style) {
      style = document.createElement("style");
      style.id = "brand-style";
    }
    // Mantine takes colors and radius from the theme; shadcn from the CSS variables.
    style.textContent = b ? (Mantine ? "" : b.css) + b.fontFaces : "";
    document.head.appendChild(style); // Last in <head>, after the theme, so its :root tokens win.
    mount();
  }
  var last = null; // { id, Component, props }: re-rendered when the theme changes (Mantine reads it from a prop).

  // Rules about whole pages, not components rendered into a frame.
  var AXE_OFF = { region: { enabled: false }, "page-has-heading-one": { enabled: false }, "landmark-one-main": { enabled: false } };

  var audited = Promise.resolve(); // axe throws if a run starts during another, so each run waits for the one before.
  function audit(id) {
    // Let effects settle and the Tailwind compiler apply styles (color contrast depends on them).
    setTimeout(function () {
      audited = audited
        .then(function () {
          if (id !== current) return;
          return window.axe.run(document.getElementById("root"), { rules: AXE_OFF, resultTypes: ["violations"] });
        })
        .then(function (r) {
          if (id !== current) return;
          var violations = r.violations.map(function (v) {
            return {
              id: v.id,
              impact: v.impact,
              help: v.help,
              targets: v.nodes.slice(0, 3).map(function (n) { return n.target.join(" "); }),
            };
          });
          post({ type: "rendered", id: id, violations: violations });
        })
        .catch(function (e) {
          post({ type: "rendered", id: id, violations: [], axeError: String(e && e.message ? e.message : e) });
        });
    }, 150);
  }

  async function render(id, code, state) {
    current = id;
    var js;
    try {
      await esbuildReady;
      js = (await window.esbuild.transform(code, { loader: "tsx", jsx: "automatic", format: "cjs", target: "es2020" })).code;
    } catch (e) {
      var errs = e && e.errors ? e.errors.map(function (x) { return (x.location ? "line " + x.location.line + ": " : "") + x.text; }).join("\n") : e;
      return fail(id, "compile", errs && errs.message ? errs : { message: String(errs) });
    }
    var mod = { exports: {} };
    try {
      new Function("require", "module", "exports", "React", js)(requireModule, mod, mod.exports, React);
    } catch (e) {
      return fail(id, "runtime", e);
    }
    var Component = mod.exports.default;
    if (typeof Component !== "function") return fail(id, "runtime", new Error("The code has no default-exported component."));
    last = { id: id, Component: Component, props: state ? { state: state } : {} };
    mount();
  }

  function mount() {
    if (!last) return;
    if (!reactRoot) reactRoot = ReactDOMClient.createRoot(document.getElementById("root"));
    // A new key remounts the boundary so a previous error doesn't stick.
    var app = React.createElement(Boundary, { id: last.id, key: last.id + ":" + brandVersion }, React.createElement(last.Component, last.props));
    // The app-level providers each library expects (its docs app mounts these once).
    var Mantine = modules["@mantine/core"];
    if (Mantine) {
      reactRoot.render(React.createElement(Mantine.MantineProvider, { forceColorScheme: dark ? "dark" : "light", theme: brandTheme }, app));
      return;
    }
    var Tooltip = modules["@/components/ui/tooltip"] || { TooltipProvider: modules["radix-ui"].Tooltip.Provider };
    var Sonner = modules["@/components/ui/sonner"] || modules.sonner;
    reactRoot.render(React.createElement(Tooltip.TooltipProvider, null, app, React.createElement(Sonner.Toaster)));
  }

  // Hovering any element with a source line outlines it and labels it (component, line, props).
  // In select mode a click mentions it in the chat instead of reaching the app.
  var selecting = false;
  var hovered = null;
  var label = document.createElement("div");
  label.setAttribute("aria-hidden", "true");
  label.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;display:none;max-width:320px;" +
    "padding:2px 6px;border-radius:4px;background:#1d4ed8;color:#fff;font:12px/1.4 ui-monospace,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
  function target(e) {
    return e.target && e.target.closest ? e.target.closest("[data-dso-line]") : null;
  }
  function describe(el) {
    return {
      line: Number(el.getAttribute("data-dso-line")),
      name: el.getAttribute("data-dso-name") || el.tagName.toLowerCase(),
      props: el.getAttribute("data-dso-props") || "",
      text: (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 80),
    };
  }
  function unhover() {
    if (hovered) hovered.style.outline = hovered.__dsoOutline || "";
    hovered = null;
    label.style.display = "none";
  }
  document.addEventListener("mouseover", function (e) {
    var el = target(e);
    if (el === hovered) return;
    unhover();
    if (!el) return;
    hovered = el;
    el.__dsoOutline = el.style.outline;
    el.style.outline = selecting ? "2px solid #2563eb" : "1px dashed #2563eb";
    var d = describe(el);
    label.textContent = d.name + " · line " + d.line + (d.props ? " · " + d.props : "");
    var r = el.getBoundingClientRect();
    label.style.left = Math.max(0, Math.min(r.left, innerWidth - 320)) + "px";
    label.style.top = (r.top >= 22 ? r.top - 22 : r.bottom + 2) + "px";
    label.style.display = "block";
    if (!label.isConnected) document.body.appendChild(label);
  }, true);
  document.documentElement.addEventListener("mouseleave", unhover);
  document.addEventListener("scroll", unhover, true);
  document.addEventListener("click", function (e) {
    if (!selecting) return;
    var el = target(e);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    var d = describe(el);
    d.type = "select";
    post(d);
  }, true);

  window.addEventListener("message", function (e) {
    if (e.source !== parent || !e.data || typeof e.data !== "object") return;
    if (e.data.type === "render" && typeof e.data.code === "string") render(e.data.id, e.data.code, typeof e.data.state === "string" ? e.data.state : undefined);
    // The parent may attach its listener after our first "ready" (hydration race), so it can ask again.
    if (e.data.type === "hello") post({ type: "ready" });
    if (e.data.type === "select-mode") {
      selecting = Boolean(e.data.on);
      unhover();
    }
    if (e.data.type === "theme") {
      dark = Boolean(e.data.dark);
      document.documentElement.classList.toggle("dark", dark);
      if (modules["@mantine/core"]) mount();
    }
    if (e.data.type === "system" && !system && e.data.system && typeof e.data.system === "object") applySystem(e.data.system);
    if (e.data.type === "brand") applyBrand(e.data.brand && typeof e.data.brand === "object" ? e.data.brand : null);
  });
  // Errors from event handlers and async code after the first render.
  window.addEventListener("error", function (e) {
    fail(current, "runtime", e.error || e.message);
  });
  window.addEventListener("unhandledrejection", function (e) {
    if (dropUnknownClass(String(e.reason && e.reason.message))) return e.preventDefault();
    fail(current, "runtime", e.reason);
  });

  post({ type: "ready" });
})();
