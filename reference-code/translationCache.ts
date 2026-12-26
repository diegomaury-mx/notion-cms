/**
 * Traducciones ES -> EN de solo lectura para el build. El almacen es
 * `src/i18n/translations/<hash>.txt` (versionado en git), con
 * hash = sha256("EN-US:" + textoES): si el texto cambia en Notion, cambia
 * su hash y la traduccion vieja deja de aplicar sola.
 *
 * El build NUNCA llama a una API de traduccion (incidente 2026-12: cada
 * build de Cloudflare re-traducia los faltantes en un disco efimero y
 * agotaba la cuota de DeepL). Un faltante devuelve el texto en espanol y se
 * anota en `.i18n/report.jsonl`; las traducciones las escribe Claude Code en
 * local con `node tools/i18n.mjs` (ver src/i18n/TRANSLATING.md).
 */
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

/** Tipo de texto: decide que instruccion de traduccion aplica (ver TRANSLATING.md). */
export type TranslationCategory = "case" | "copy" | "metric" | "testimonial" | "event";

export const DEFAULT_TRANSLATIONS_DIR = path.join(process.cwd(), "src", "i18n", "translations");
export const DEFAULT_REPORT_PATH = path.join(process.cwd(), ".i18n", "report.jsonl");

export interface TranslateCachedOptions {
  translationsDir?: string;
  reportPath?: string;
}

/** Nombre de archivo de la traduccion de `text` (mismo esquema que el cache DeepL previo). */
export function translationHash(text: string): string {
  return createHash("sha256").update(`EN-US:${text}`).digest("hex");
}

function record(reportPath: string, row: Record<string, string>): void {
  mkdirSync(path.dirname(reportPath), { recursive: true });
  appendFileSync(reportPath, `${JSON.stringify(row)}\n`, "utf-8");
}

/**
 * Devuelve la traduccion EN de `text` si existe en el almacen; si no, el
 * propio `text` (la pagina /en cae a espanol, nunca rompe el build).
 */
export async function translateCached(
  text: string,
  category: TranslationCategory = "copy",
  options: TranslateCachedOptions = {},
): Promise<string> {
  if (!text.trim()) return text;
  const hash = translationHash(text);
  const file = path.join(options.translationsDir ?? DEFAULT_TRANSLATIONS_DIR, `${hash}.txt`);
  const reportPath = options.reportPath ?? DEFAULT_REPORT_PATH;
  try {
    const translated = readFileSync(file, "utf-8");
    record(reportPath, { hash, category, status: "hit" });
    return translated;
  } catch {
    record(reportPath, { hash, category, status: "miss", source: text });
    return text;
  }
}
