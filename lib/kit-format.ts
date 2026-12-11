export type Output = { name: string; width: number; height: number };
export type KitDraft = { name: string; prefix: string; outputs: Output[] };
export type Kit = KitDraft & { id: string };

export const formats: Output[] = [
  { name: "square", width: 1080, height: 1080 },
  { name: "portrait", width: 1080, height: 1350 },
  { name: "story", width: 1080, height: 1920 },
];

export function fileStem(name: string) {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function parseKit(input: unknown): KitDraft | null {
  if (!input || typeof input !== "object") return null;
  const { name, prefix, outputs } = input as Partial<KitDraft>;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 48 ||
      typeof prefix !== "string" || !fileStem(prefix) || prefix.length > 40 ||
      !Array.isArray(outputs) || outputs.length < 1 || outputs.length > 3) return null;
  const clean: Output[] = [];
  for (const output of outputs) {
    if (!output || typeof output.name !== "string" || output.name.length > 30) return null;
    const name = fileStem(output.name);
    if (!name || clean.some(item => item.name === name) ||
      ![output.width, output.height].every(value => Number.isInteger(value) && value >= 128 && value <= 2048)) return null;
    clean.push({ name, width:output.width, height:output.height });
  }
  return { name:name.trim(), prefix:fileStem(prefix), outputs:clean };
}
