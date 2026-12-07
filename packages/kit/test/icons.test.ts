import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ico, manifest, writeIcons } from "../src/icons/icons.ts";

let dir = "";
let out = "";

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "astro-kit-icons-"));
  out = join(dir, "dist");
  await mkdir(out);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** A fully transparent square PNG, so the apple-touch icon's background shows. */
const png = (width: number, height = width) =>
  sharp({
    create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .png()
    .toBuffer();

const COLORS = { name: "Example Co", themeColor: "#123456", backgroundColor: "#ff0000" };

describe("ico", () => {
  // Browsers that still fetch /favicon.ico reject a file whose header doesn't match the image.
  it("wraps one PNG in a valid ICO header and directory entry", async () => {
    const image = await png(32);
    const file = ico(image, 32);
    expect(file.readUInt16LE(0)).toBe(0);
    expect(file.readUInt16LE(2)).toBe(1);
    expect(file.readUInt16LE(4)).toBe(1);
    expect([file.readUInt8(6), file.readUInt8(7)]).toEqual([32, 32]);
    expect(file.readUInt16LE(12)).toBe(32);
    expect(file.readUInt32LE(14)).toBe(image.length);
    expect(file.readUInt32LE(18)).toBe(22);
    expect(file.subarray(22).equals(image)).toBe(true);
    // 256px and up is written as 0: the byte can't hold 256.
    const big = ico(image, 256);
    expect([big.readUInt8(6), big.readUInt8(7)]).toEqual([0, 0]);
  });
});

describe("manifest", () => {
  it("lists the 192 and 512 icons, with the short name defaulting to the name", () => {
    expect(JSON.parse(manifest(COLORS))).toEqual({
      name: "Example Co",
      short_name: "Example Co",
      start_url: "/",
      display: "browser",
      theme_color: "#123456",
      background_color: "#ff0000",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    });
    expect(JSON.parse(manifest({ ...COLORS, shortName: "Ex" })).short_name).toBe("Ex");
  });
});

describe("writeIcons", () => {
  const size = async (file: string) => {
    const m = await sharp(await readFile(join(out, file))).metadata();
    return [m.width, m.height];
  };

  // Each file is linked from every page's head; a missing or wrong-sized one is a broken
  // icon on some device. iOS fills a transparent touch icon with black.
  it("writes every icon at its size from a PNG, the touch icon opaque on the background", async () => {
    const source = join(dir, "logo.png");
    await writeFile(source, await png(512));
    const written = await writeIcons(out, source, COLORS);
    expect(written.sort()).toEqual(
      [
        "favicon.ico",
        "apple-touch-icon.png",
        "icon-192.png",
        "icon-512.png",
        "manifest.webmanifest",
      ].sort(),
    );
    expect((await readdir(out)).sort()).toEqual(written.sort());

    expect(await size("apple-touch-icon.png")).toEqual([180, 180]);
    expect(await size("icon-192.png")).toEqual([192, 192]);
    expect(await size("icon-512.png")).toEqual([512, 512]);
    const favicon = await readFile(join(out, "favicon.ico"));
    expect(favicon.readUInt8(6)).toBe(32);
    const inner = await sharp(favicon.subarray(22)).metadata();
    expect([inner.width, inner.height]).toEqual([32, 32]);

    const touch = await sharp(await readFile(join(out, "apple-touch-icon.png")))
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(touch.info.channels).toBe(3);
    expect([...touch.data.subarray(0, 3)]).toEqual([255, 0, 0]);
    expect(JSON.parse(await readFile(join(out, "manifest.webmanifest"), "utf8")).theme_color).toBe(
      "#123456",
    );
  });

  it("also copies an SVG source as icon.svg", async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#0a0"/></svg>';
    const source = join(dir, "logo.svg");
    await writeFile(source, svg);
    const written = await writeIcons(out, source, COLORS);
    expect(written).toContain("icon.svg");
    expect(await readFile(join(out, "icon.svg"), "utf8")).toBe(svg);
    expect(await size("icon-512.png")).toEqual([512, 512]);
  });

  // A small or stretched source gives blurry or distorted icons on every device.
  it("throws for a PNG that isn't square or is under 512px, naming the file and its size", async () => {
    for (const [w, h] of [
      [600, 500],
      [256, 256],
    ] as const) {
      const source = join(dir, `logo-${w}.png`);
      await writeFile(source, await png(w, h));
      await expect(writeIcons(out, source, COLORS)).rejects.toThrow(`${source} is ${w}x${h}`);
    }
  });
});
