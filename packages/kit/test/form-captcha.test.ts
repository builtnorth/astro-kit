// The captcha loader inside Form.astro: when the third-party script is fetched (it sets
// cookies, so "interact" must never fetch it just because the form scrolled into view) and
// which colour theme the widget gets. The kit has no DOM in its tests, so the inline script is
// taken from the component and run against small stand-ins for the browser objects it uses.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../src/forms/Form.astro", import.meta.url), "utf8");
const match = /<script define:vars=\{\{ ([^}]+) \}\}>([\s\S]*?)<\/script>/.exec(source);
if (!match?.[1] || !match[2]) throw new Error("Form.astro: captcha loader script not found");
const varNames = match[1].split(",").map((s) => s.trim());
const body = match[2];

type Widget = { attrs: Map<string, string> };

function run(o: {
  load?: "near" | "interact";
  theme?: "light" | "dark" | "auto";
  dark?: boolean;
  widgets?: Widget[];
}) {
  const appended: string[] = [];
  const observed: unknown[] = [];
  const focusHandlers: Array<() => void> = [];
  let observerCallback: (entries: { isIntersecting: boolean }[]) => void = () => {};
  const form = {
    dataset: o.load ? { captchaLoad: o.load } : {},
    addEventListener: (type: string, fn: () => void) => {
      if (type === "focusin") focusHandlers.push(fn);
    },
  };
  const widgets = (o.widgets ?? []).map((w) => ({
    hasAttribute: (n: string) => w.attrs.has(n),
    setAttribute: (n: string, v: string) => void w.attrs.set(n, v),
  }));
  const document = {
    querySelectorAll: (sel: string) => (sel.startsWith("form") ? [form] : widgets),
    createElement: () => ({ src: "", async: false }),
    head: { append: (s: { src: string }) => appended.push(s.src) },
  };
  class IntersectionObserver {
    constructor(cb: typeof observerCallback) {
      observerCallback = cb;
    }
    observe(el: unknown) {
      observed.push(el);
    }
    disconnect() {}
  }
  const matchMedia = () => ({ matches: o.dark ?? false });
  const values: Record<string, unknown> = {
    captchaScript: "https://js.hcaptcha.com/1/api.js",
    captchaTheme: o.theme,
  };
  new Function("document", "IntersectionObserver", "matchMedia", ...varNames, body)(
    document,
    IntersectionObserver,
    matchMedia,
    ...varNames.map((n) => values[n]),
  );
  return {
    appended,
    observed,
    scrollIntoView: () => observed.length && observerCallback([{ isIntersecting: true }]),
    focus: () => focusHandlers.forEach((fn) => fn()),
  };
}

describe("Form captcha loading", () => {
  it('"interact" waits for focus inside the form, never just for it being on screen', () => {
    const page = run({ load: "interact" });
    expect(page.observed).toHaveLength(0);
    page.scrollIntoView();
    expect(page.appended).toHaveLength(0);
    page.focus();
    expect(page.appended).toEqual(["https://js.hcaptcha.com/1/api.js"]);
  });

  it('"near" (the default) still loads once the form comes close to the screen', () => {
    const page = run({ load: "near" });
    page.scrollIntoView();
    expect(page.appended).toEqual(["https://js.hcaptcha.com/1/api.js"]);
  });
});

describe("Form captcha theme", () => {
  it('"auto" follows the device at load time and keeps a theme the site already set', () => {
    const plain: Widget = { attrs: new Map() };
    const siteSet: Widget = { attrs: new Map([["data-theme", "light"]]) };
    run({ theme: "auto", dark: true, widgets: [plain, siteSet] }).focus();
    expect(plain.attrs.get("data-theme")).toBe("dark");
    expect(siteSet.attrs.get("data-theme")).toBe("light");

    const fixed: Widget = { attrs: new Map() };
    run({ theme: "light", dark: true, widgets: [fixed] }).focus();
    expect(fixed.attrs.get("data-theme")).toBe("light");
  });

  it("leaves the widget without a theme when none is set", () => {
    const widget: Widget = { attrs: new Map() };
    run({ widgets: [widget] }).focus();
    expect(widget.attrs.has("data-theme")).toBe(false);
  });
});
