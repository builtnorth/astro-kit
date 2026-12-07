/**
 * The site's icons from one source image, written into the build: favicon.ico (32px), the SVG
 * itself when the source is one, apple-touch-icon.png (180px, on the background colour: iOS
 * fills transparency with black), 192px and 512px icons and the web manifest that lists them.
 * Head.astro links them.
 */
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

export const ICON_FILES = [
  "favicon.ico",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "manifest.webmanifest",
] as const;

/** An .ico holding one PNG, which every browser that still asks for /favicon.ico reads. */
export function ico(png: Buffer, size: number): Buffer {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(1, 4); // one image
  header.writeUInt8(size >= 256 ? 0 : size, 6);
  header.writeUInt8(size >= 256 ? 0 : size, 7);
  header.writeUInt16LE(1, 10); // colour planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18); // image offset
  return Buffer.concat([header, png]);
}

export function manifest(o: {
  name: string;
  shortName?: string;
  themeColor: string;
  backgroundColor: string;
}): string {
  return `${JSON.stringify(
    {
      name: o.name,
      short_name: o.shortName ?? o.name,
      start_url: "/",
      display: "browser",
      theme_color: o.themeColor,
      background_color: o.backgroundColor,
      icons: [192, 512].map((s) => ({
        src: `/icon-${s}.png`,
        sizes: `${s}x${s}`,
        type: "image/png",
      })),
    },
    null,
    2,
  )}\n`;
}

/** Writes the icons into the build folder; returns the file names written. */
export async function writeIcons(
  root: string,
  source: string,
  o: { name: string; shortName?: string; themeColor: string; backgroundColor: string },
): Promise<string[]> {
  const svg = source.toLowerCase().endsWith(".svg");
  const input = await readFile(source);
  if (!svg) {
    const { width = 0, height = 0 } = await sharp(input).metadata();
    if (width !== height || width < 512)
      throw new Error(
        `@siratik/astro-kit icons: ${source} is ${width}x${height}; use a square SVG, or a square PNG of 512px or more`,
      );
  }
  // SVGs are drawn at a density that gives a sharp 512px image before resizing.
  const image = () => sharp(input, svg ? { density: 1200 } : {});
  const png = (size: number) => image().resize(size, size).png().toBuffer();

  await writeFile(join(root, "favicon.ico"), ico(await png(32), 32));
  await writeFile(
    join(root, "apple-touch-icon.png"),
    await image().resize(180, 180).flatten({ background: o.backgroundColor }).png().toBuffer(),
  );
  for (const size of [192, 512]) await writeFile(join(root, `icon-${size}.png`), await png(size));
  await writeFile(join(root, "manifest.webmanifest"), manifest(o));
  if (svg) await copyFile(source, join(root, "icon.svg"));
  return [...ICON_FILES, ...(svg ? ["icon.svg"] : [])];
}
