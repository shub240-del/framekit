import { randomUUID } from "node:crypto";
import { sql } from "./db";
import type { Kit, KitDraft } from "./kit-format";

export function listKits(email: string) {
  return sql<Kit>("SELECT id,name,prefix,outputs FROM export_kits WHERE buyer=$1 ORDER BY name,id", [email]);
}

export async function findKit(email: string, id: string) {
  const [kit] = await sql<Kit>("SELECT id,name,prefix,outputs FROM export_kits WHERE buyer=$1 AND id=$2", [email,id]);
  return kit;
}

export async function saveKit(email: string, draft: KitDraft, id?: string) {
  const [kit] = id
    ? await sql<Kit>(`UPDATE export_kits SET name=$3,prefix=$4,outputs=$5::jsonb
       WHERE buyer=$1 AND id=$2 RETURNING id,name,prefix,outputs`, [email,id,draft.name,draft.prefix,JSON.stringify(draft.outputs)])
    : await sql<Kit>(`INSERT INTO export_kits (buyer,id,name,prefix,outputs) VALUES ($1,$2,$3,$4,$5::jsonb)
       ON CONFLICT (buyer,name) DO NOTHING RETURNING id,name,prefix,outputs`, [email,randomUUID(),draft.name,draft.prefix,JSON.stringify(draft.outputs)]);
  return kit;
}
