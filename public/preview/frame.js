// Runs generated code inside the sandboxed preview iframe. Messages:
//   in:  { type: "render", id, code }  |  { type: "theme", dark }  |  { type: "hello" }  |  { type: "select-mode", on }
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

  function requireModule(name) {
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
  var last = null; // { id, Component }: re-rendered when the theme changes (Mantine reads it from a prop).

  // Rules about whole pages, not components rendered into a frame.
  var AXE_OFF = { region: { enabled: false }, "page-has-heading-one": { enabled: false }, "landmark-one-main": { enabled: false } };

  function audit(id) {
    // Let effects settle and the Tailwind compiler apply styles (color contrast depends on them).
    setTimeout(function () {
      if (id !== current) return;
      window.axe
        .run(document.getElementById("root"), { rules: AXE_OFF, resultTypes: ["violations"] })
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

  async function render(id, code) {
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
    last = { id: id, Component: Component };
    mount();
  }

  function mount() {
    if (!last) return;
    if (!reactRoot) reactRoot = ReactDOMClient.createRoot(document.getElementById("root"));
    // A new key remounts the boundary so a previous error doesn't stick.
    var app = React.createElement(Boundary, { id: last.id, key: last.id }, React.createElement(last.Component));
    // The app-level providers each library expects (its docs app mounts these once).
    var Mantine = modules["@mantine/core"];
    if (Mantine) {
      reactRoot.render(React.createElement(Mantine.MantineProvider, { forceColorScheme: dark ? "dark" : "light" }, app));
      return;
    }
    var Tooltip = modules["@/components/ui/tooltip"];
    var Sonner = modules["@/components/ui/sonner"];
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
    if (e.data.type === "render" && typeof e.data.code === "string") render(e.data.id, e.data.code);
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
  });
  // Errors from event handlers and async code after the first render.
  window.addEventListener("error", function (e) {
    fail(current, "runtime", e.error || e.message);
  });
  window.addEventListener("unhandledrejection", function (e) {
    fail(current, "runtime", e.reason);
  });

  post({ type: "ready" });
})();
