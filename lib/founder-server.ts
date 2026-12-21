import { readJson, writeJson } from "@/lib/server-store";
import { defaultFounder, type Founder } from "@/lib/founder";

export async function readFounder(): Promise<Founder> {
  const stored = await readJson<Partial<Founder> | null>("founder.json", null);
  return { ...defaultFounder, ...(stored || {}) };
}

export async function writeFounder(founder: Founder): Promise<Founder> {
  const clean: Founder = {
    name: founder.name.trim().slice(0, 80) || defaultFounder.name,
    designation: founder.designation.trim().slice(0, 80) || "Founder",
    quote: founder.quote.trim().slice(0, 600) || defaultFounder.quote,
    image: founder.image.trim().slice(0, 500) || defaultFounder.image,
  };
  await writeJson("founder.json", clean);
  return clean;
}
