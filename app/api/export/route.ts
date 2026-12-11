import { buyer, status } from "../../../lib/accounts";
import { canExport } from "../../../lib/access";
import { findKit } from "../../../lib/kits";
import { exportImages } from "../../../lib/export";

export const runtime = "nodejs";
const maxImage = 4_000_000;
const error = (message: string, status: number) => Response.json({error: message}, {status});

export async function POST(request: Request) {
  const email = await buyer();
  if (!email) return error("Sign in to export your crops.", 401);
  if (!canExport(await status(email))) return error("An active Framekit licence is required to export.", 403);
  if (Number(request.headers.get("content-length")) > maxImage + 8192) return error("Choose an image smaller than 4 MB.", 413);
  try {
    const form = await request.formData();
    const image = form.get("image");
    const x = Number(form.get("x") ?? 0.5);
    const y = Number(form.get("y") ?? 0.5);
    if (!(image instanceof File) || !image.size || image.size > maxImage) return error("Choose a JPEG, PNG, or WebP under 4 MB.", 400);
    if (![x,y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return error("Invalid crop position.", 400);
    const kitId = form.get("kit");
    const kit = typeof kitId === "string" && kitId ? await findKit(email,kitId) : undefined;
    if (kitId && !kit) return error("That client kit is unavailable.",404);
    const zip = await exportImages(Buffer.from(await image.arrayBuffer()),x,y,kit?.outputs,kit?.prefix);
    if (zip.byteLength > 4_000_000) return error("This ZIP exceeds the download limit. Choose smaller output dimensions and retry.",422);
    return new Response(new Uint8Array(zip), {headers:{"Content-Type":"application/zip","Content-Disposition":'attachment; filename="framekit-crops.zip"',"Cache-Control":"private, no-store"}});
  } catch {
    return error("This image couldn’t be exported. Try a still JPEG, PNG, or WebP under 24 megapixels.", 422);
  }
}
