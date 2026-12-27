# 04 · Pipeline de traducción (ES → EN)

Fuente: `reference-code/translationCache.ts` + `translateFields()` en `notionLoaders.ts`.

El sitio es bilingüe desde 2026-08-17: ES es el locale default sin prefijo (`/`, `/portfolio`), EN vive bajo `/en/*`. Desde 2026-12-26 el build **no llama a ninguna API de traducción**: solo lee un almacén de traducciones versionado en git. Las traducciones las escribe Claude Code en local, con un flujo de comandos y reglas editoriales fijas.

## Cómo fluye

```mermaid
flowchart TB
  A["campo de prosa en español<br/>(raw.title, raw.body, …)"] --> B{"¿existe?<br/>src/i18n/translations/<br/>sha256(EN-US:texto).txt"}
  B -->|hit| C["readFile → devuelve la traducción<br/>(anota hit en .i18n/report.jsonl)"]
  B -->|miss| D["devuelve el texto en español<br/>(anota miss + texto en el reporte)"]
  D --> E["npm run i18n pending<br/>lista lo que falta"]
  E --> F["Claude Code traduce en local<br/>según TRANSLATING.md"]
  F --> G["npm run i18n save<br/>valida y escribe los .txt"]
  G --> H["commit + push<br/>el siguiente build ya lo sirve"]
```

Los campos traducidos se guardan en `raw.en.<campo>` (schema `translatableEnSchema` en `content.config.ts`, construido con las **mismas** listas `CASE_TRANSLATABLE_FIELDS` / `METRIC_TRANSLATABLE_FIELDS` / `TESTIMONIAL_TRANSLATABLE_FIELDS` que usa el loader: una sola fuente de verdad). Cada página `/en/*` cae a `entry.data.en.campo || entry.data.campo` como fallback.

## El almacén

- **Llave por contenido.** Cada traducción vive en `src/i18n/translations/<sha256("EN-US:" + textoES)>.txt`. Si el texto cambia en Notion, cambia su hash: la traducción vieja deja de aplicar sola y el texto nuevo aparece como pendiente.
- **Versionado en git, fuera de `public/`.** El build de Cloudflare Pages clona el repo y lee el almacén tal cual; nada se escribe durante el build.
- **Fin de línea fijo.** `.gitattributes` fuerza `eol=lf` en el almacén para que `core.autocrlf` no inyecte `\r\n` en las traducciones.
- **Solo contenido publicado.** El loader traduce fichas no draft, métricas `buildable`, testimonios publicables y el resumen de eventos publicables. Lo que no se publica no genera pendientes.
- **Categorías.** Cada texto llega con una categoría (`case`, `copy`, `metric`, `testimonial`, `event`) que decide qué regla editorial aplica: prosa editorial con la voz del autor, testimonios fieles sin esa voz, métricas y eventos literales.

## Comandos (`tools/i18n.mjs`)

| Comando | Qué hace |
| --- | --- |
| `reset` | Corre como `prebuild`: limpia el reporte del build anterior. |
| `pending` | Lee el reporte del último build y escribe `.i18n/pending.json` con los textos que faltan, por categoría. |
| `save <archivo>` | Recibe `[{hash, en}]` y escribe los `.txt`. Rechaza texto vacío, em dash y cifras alteradas respecto del original. |
| `prune` | Borra traducciones que ningún texto publicado usa. Se niega a correr si el último build quedó incompleto. |

El ciclo completo («actualiza las traducciones») es: build → `pending` → traducir → `save` → build → 0 pendientes → `prune` si hubo ediciones.

## Decisiones y gotchas

- **Riesgo aceptado: español temporal en `/en`.** Entre una edición en Notion y el siguiente ciclo de traducción, el texto nuevo se sirve en español. No rompe el build.
- **Aprobación por diff de git.** Una traducción se revisa en el diff de `src/i18n/translations/`; no hay estados intermedios.
- **Taxonomías desde las páginas EN.** Organización, Tipo y Capacidades de los casos, y la Modalidad de los eventos, pasan por el mismo almacén desde las páginas `/en` (no desde el loader), porque la lógica de casos relacionados y los conteos trabajan con los valores en español.
- **La home ES no se traduce sobre su markdown crudo.** `parseSiteCopy.ts` y los matches literales en `index.astro` dependen de texto exacto en español; traducir el bloque `siteCopy` completo antes de parsearlo rompería esos matches en silencio. `src/pages/en/index.astro` corre el **mismo parseo ES sin modificar** y traduce cada string ya extraído a nivel de hoja.

## Por qué se retiró DeepL (2026-12-26)

Hasta diciembre de 2026 el build traducía los textos faltantes con la API de DeepL (plan Free, 500,000 caracteres al mes). Cada build de Cloudflare Pages corre en un disco efímero: lo que traducía se perdía al terminar y el siguiente build volvía a pagar por los mismos textos. La cuota se agotaba y `/en` quedaba en español. Mover la traducción fuera del build eliminó el costo, las retraducciones y la dependencia de un proveedor.

## Textos que no pasan por el almacén

Los textos fijos de UI que el código escribe literal (nav, botones, labels) viven en `src/i18n/ui.ts` (`uiEn`), traducidos a mano: son strings cortos y estables.
