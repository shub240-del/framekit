import sharp from "sharp";
import { zipSync } from "fflate";

import { formats, type Output } from "./kit-format";
export { formats } from "./kit-format";

export function crop(width: number, height: number, ratio: number, x: number, y: number) {
  const cropWidth = Math.max(1, Math.min(width, Math.round(height * ratio)));
  const cropHeight = Math.max(1, Math.min(height, Math.round(width / ratio)));
  const clamp = (value: number, max: number) => Math.round(Math.max(0, Math.min(value, max)));
  return {width:cropWidth, height:cropHeight, left:clamp(x*width-cropWidth/2,width-cropWidth), top:clamp(y*height-cropHeight/2,height-cropHeight)};
}

export async function exportImages(bytes: Buffer, x: number, y: number, outputs: Output[] = formats, prefix = "framekit") {
  const input = sharp(bytes, {limitInputPixels: 24000000});
  const metadata = await input.metadata();
  if (!["jpeg","png","webp"].includes(metadata.format ?? "") || (metadata.pages ?? 1) > 1) throw new Error("Use a still JPEG, PNG, or WebP image.");
  const { data, info } = await input.autoOrient().flatten({background:"#fff"}).toBuffer({resolveWithObject:true});
  const files: Record<string, Uint8Array> = {};
  for (const {name,width,height} of outputs) {
    files[`${prefix}-${name}-${width}x${height}.jpg`] = await sharp(data)
      .extract(crop(info.width,info.height,width/height,x,y))
      .resize(width,height,{fit:"fill"}).jpeg({quality:90}).toBuffer();
  }
  return zipSync(files, {level:0});
}
