import { buyer } from "../../../lib/accounts";
import { parseKit } from "../../../lib/kit-format";
import { listKits, saveKit } from "../../../lib/kits";

const response = (body: unknown, status = 200) => Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});

export async function GET() {
  const email = await buyer();
  if (!email) return response({error:"Sign in to view your client kits."},401);
  return response({kits:await listKits(email)});
}

export async function POST(request: Request) {
  const email = await buyer();
  if (!email) return response({error:"Sign in to save a client kit."},401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return response({error:"Expected JSON."},415);
  if (Number(request.headers.get("content-length")) > 8192) return response({error:"The kit is too large."},413);
  const body = await request.json().catch(() => null);
  const draft = parseKit(body);
  if (!draft || (body.id !== undefined && (typeof body.id !== "string" || !/^[a-f0-9-]{36}$/.test(body.id)))) {
    return response({error:"Use a kit name, a filename prefix, and up to three uniquely named outputs sized 128–2048 px."},400);
  }
  try {
    const kit = await saveKit(email,draft,body.id);
    if (!kit) return response({error:body.id ? "That kit is unavailable." : "A kit with this name already exists."},body.id ? 404 : 409);
    return response({kit});
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") {
      return response({error:"A kit with this name already exists."},409);
    }
    throw error;
  }
}
