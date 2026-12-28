# 02 · Contrato de datos Notion → Astro

Mapeo verificado contra `reference-code/notionLoaders.ts` y `reference-code/content.config.ts` (verificado 2026-11-25 contra el schema real de cada base). La API de Notion devuelve cada propiedad como un objeto discriminado por `type`; los helpers de `notionClient.ts` (`getTitle`, `getSelect`, `getMultiSelect`, `getCheckbox`, `getNumber`, `getUrl`, `getRelationIds`, `getStatus`, `getFileUrls`) extraen el valor plano de forma segura, devolviendo un default neutro si la propiedad falta o es de otro tipo. La validación estricta la hace Zod después.

> **Consecuencia:** un renombre o cambio de tipo en Notion vacía el campo **en silencio**, sin error. Ante un campo vacío en el sitio, comparar nombre y tipo contra `GET /v1/data_sources/{id}` antes de asumir que falta contenido.

---

## 1. `SSOT - Portafolio Proyectos` → colección `cases`

`data_source_id: 88257bc9-e575-45e8-90df-f851f96e92f2` · id de entrada = `page.id` de Notion (estable, único).

| Propiedad Notion | Tipo | Campo | Notas |
|---|---|---|---|
| `title` | title | `title` | requerido (`z.string().min(1)`) |
| `Titular de tarjeta` | rich_text | `cardHeadline` | override manual del título; prioridad sobre `resultHeadline`. Default `''` |
| `Organización` | select | `organization` | **opcional** — 12/27 fichas no lo tienen |
| `Tipo` | **multi_select** | `type` | opcional; las opciones se unen con ` · ` (ej. `No-Code · Sistema RevOps/AI`) |
| `Rol de Diego` | rich_text | `role` | requerido |
| `Contexto tarjeta` | rich_text | `cardContext` | frase ~160 car. para la tarjeta. Default `''` |
| `Objetivo con métrica y timeframe` | rich_text | `objective` | **hoy no se lee**: el código busca el nombre con un espacio final que la propiedad ya no tiene. Activarlo alimentaría la meta description y el `.md` de cada ficha, así que espera a que el contenido de ese campo esté curado |
| `Resultados y acciones clave realizadas` | rich_text | `resultsAndActions` | texto libre, no array |
| `Datos cuantitativos` | rich_text | `quantData` | texto libre |
| `Métrica ancla` | rich_text | `anchorMetric` | la cifra que sostiene el caso |
| `Estado publicación` | select | `publicationStatus` | `Draft` / `En revisión` / `Publicado` / `Archivado`. Default `Draft` |
| `Publicable` | checkbox | `publishable` | segundo gate obligatorio. Default `false` |
| `Capa` | select | `layer` | `Insignia` / `Soporte` / `Archivo`. Requerido |
| `Canales` | multi_select | `channels` | `Sitio` / `LinkedIn` / `CV` / `llms.txt`. Default `[]` |
| `Capacidades` | multi_select | `capabilities` | lista abierta. Default `[]` |
| `Evidencia` | url | `evidenceUrl` | opcional; schema exige esquema `http(s)://` |
| `Evidencia visual` | files (multi) | `evidenceMedia` | **solo fotos**, cacheadas localmente. Default `[]` |
| `Videos de evidencia` | rich_text | `evidenceVideos` | texto libre, una URL por línea (`Etiqueta \| URL` opcional). **Regla dura: siempre link externo YouTube/Drive, nunca archivo subido** |
| `Caso maestro` / `Ediciones` | relation (auto) | `masterCase` / `editions` | agrupa ediciones bajo su maestro. Default `[]` |
| `year` | select | `year` | opcional (usar `year`, no `[DEPRECADO] Año`) |
| `Orden Insignia` | number | `insigniaOrder` | orden manual de los 4 casos Insignia en `/portfolio`; sin valor va al final |
| `banner`, `logo` | files | `banner`, `logo` | primer archivo; cacheados localmente |
| `Reflexión` | rich_text | `reflection` | cierre editable sin tocar el body; su sección solo renderiza si no está vacía. Default `''` |
| `Slug`, `Fondo` | text / files | — | existen en Notion, no se leen. La URL de la ficha es `slugify(title)` |
| *(cuerpo de la página)* | bloques | `body` | Markdown plano vía `blocksToMarkdown()` (soporta tablas ✔/✖) |

### Campos derivados (no son propiedades)

| Campo | Cómo se calcula |
|---|---|
| `resultHeadline` | primer `heading_1` del cuerpo — el resultado narrado como afirmación |
| `hasVerifiedEvidence` | `true` si alguna fila de la tabla bajo `## Evidencia` del cuerpo contiene `✔` |
| `draft` | `!(publicationStatus === "Publicado" && publishable)` — **la regla de publicación** |
| `en` | traducciones del almacén versionado para `CASE_TRANSLATABLE_FIELDS` (title, resultHeadline, cardHeadline, cardContext, objective, role, resultsAndActions, anchorMetric, body, reflection) |

### Guardrail (`superRefine` en `content.config.ts`)

Si `layer === 'Insignia'` **y** `draft === false`:

- `anchorMetric` vacío → `ctx.addIssue` → **el build falla**
- `evidenceUrl` ausente → `ctx.addIssue` → **el build falla**

Una ficha `Soporte` puede publicarse sin métrica ancla; eso no es un bloqueo.

---

## 2. `Métricas oficiales — Portafolio D` → colección `metrics`

`data_source_id: 213ea2d0-bffc-41b9-9877-92132551461c` · id de entrada = `slug` (kebab-case, llave primaria de facto).

| Propiedad Notion | Tipo | Campo | Notas |
|---|---|---|---|
| `Métrica` | title | `metric` | requerido |
| `Slug` | rich_text | `slug` | `^[a-z0-9-]+$`, nunca cambia |
| `Valor` | rich_text | `value` | valor publicable con formato exacto |
| `Claim canónico` | rich_text | `canonicalClaim` | frase publicable completa |
| `Calificador obligatorio` | rich_text | `mandatoryQualifier` | **siempre acompaña al valor** en cualquier superficie |
| `Timeframe` | rich_text | `timeframe` | |
| `Entidad/Programa` | select | `entity` | opcional |
| `Superficies permitidas` | multi_select | `allowedSurfaces` | `Hero` / `Caso de estudio` / `llms.txt` / `CV` / `Pitch deck` / `LinkedIn` / `Sitio web` |
| `Estado` | select | `status` | `Vigente` / `Condicionada` / `Retirada` / `En revisión` |
| `Publicabilidad` | select | `publicability` | `Pública` / `Interna` / `A solicitud` / `No publicable` |
| `Grado de evidencia` | select | `evidenceGrade` | `published` / `own` / `belief` (belief agregado 2026-08-17) |
| `Riesgo reputacional` | select | `reputationalRisk` | `Bajo` / `Medio` / `Alto` |
| `URL / Evidencia` | url | `evidenceUrl` | opcional, esquema `http(s)://` |
| `Fuente` | rich_text | `source` | respaldo cuando no hay URL |
| `Nota de uso` | rich_text | `usageNote` | restricciones de publicación |
| `Ficha relacionada` | relation | `relatedCase` | → `cases` |

### Campo derivado

| Campo | Cómo se calcula |
|---|---|
| `buildable` | `status === "Vigente" && (publicability === "Pública" \|\| publicability === "A solicitud")` |
| `en` | traducciones del almacén versionado para `METRIC_TRANSLATABLE_FIELDS` (metric, canonicalClaim, mandatoryQualifier, usageNote) |

**Tres grados de evidencia** (declarados en el copy, nunca disfrazados):

- **`published`** — un tercero nombrado lo publica (Informes Anuales del Tec, prensa, páginas de speakers).
- **`own`** — registros propios o estimación con metodología declarada.
- **`belief`** — creencia informada del autor, sin registro ni metodología formal; se declara así en el copy mismo. Reservado para cifras de apoyo, nunca para la métrica ancla de una ficha Insignia.

**Riesgo aceptado:** `verify-metrics.cjs` **no valida la versión EN**. Una cifra puede publicarse en `/en/*` con su `mandatoryQualifier` traducido sin verificación programática de que la traducción preservó el calificador (`npm run i18n save` solo comprueba que las cifras coincidan). Decisión explícita del 2026-08-17.

---

## 3. `Copy Oficial · diegomaury.mx (SSOT)` → singleton `siteCopy`

`page_id: d9ab8508-660a-43e8-ac45-9386dd7903d9` · **no es una database**. id de entrada fijo = `"site"`.

Schema Zod mínimo: `{ title: z.string(), markdown: z.string() }`. El loader trae `blocksToMarkdown(blocks)` crudo; la estructura la impone `src/utils/parseSiteCopy.ts` en runtime de las páginas, partiendo por encabezados:

| Patrón de heading | Contenido | Consumidor |
|---|---|---|
| `# S1 · …` … `# S8 · …` | secciones del home. `S7` no existe en el código | `src/pages/index.astro` |
| `# SEO · …` | metadatos + `## Footer` embebido | `BaseLayout` / `Footer` |
| `# P1 · …`, `# P2 · …`, `# P5 · …` | copy narrativo de `/portfolio` (hero, transición, CTA de cierre). `P3` y `P4` no se leen | `src/pages/portfolio.astro` |

**Reglas:**

- El código usa el **número** (`S1`…`S8`, `P1`…`P5`) como ancla, nunca el nombre visible después del `·` — Diego puede renombrar secciones sin romper nada.
- El parser descarta cualquier clave `S<n>` duplicada y se queda con la **primera** aparición (Versión Actual va antes que las páginas archivadas "Obsoleto · …").
- `fetchBlockChildren` **no desciende a `child_page`/`child_database`** — sin este corte, las páginas hermanas archivadas (mismos códigos S1–S8) pisaban el copy vigente.
- Sin estado `Draft`/`Publicado`: es un documento vivo de una sola versión. Todo `siteCopy` se considera siempre publicable.
- **Una cifra escrita en el copy se publica tal cual.** El build no la resuelve contra `metrics` ni la valida: hay que cotejarla a mano. Solo la franja "Por los números" de `/portfolio` lee valor y calificador por `slug`.

---

## 4. `🖼️ CMS Imágenes — Portafolio D` → colección `imageSlots`

`data_source_id: 8dda9726-a42d-407d-ba84-334b4a1ef7a1` · id de entrada = `Slot` (title, llave técnica del código).

| Propiedad Notion | Tipo | Campo | Notas |
|---|---|---|---|
| `Slot` | title | `slot` | llave exacta usada en `slotSrc('<slot>', fallback)`; no renombrar sin tocar el código |
| `Imagen` | files | `imageUrl` | opcional; se cachea localmente (nunca URL cruda de Notion) |
| `Tamaño requerido` | rich_text | `sizeRequired` | referencia para quien sube el archivo |
| `Formato requerido` | select | `formatRequired` | PNG / JPG / WebP / SVG |
| `Estado` | status | `status` | `Sin empezar` / `En curso` / `Listo` |
| `Descripcion` | rich_text | `description` | dónde vive el slot en el código |
| `Nombre` | rich_text | `nombre` | alt text con acentos/mayúsculas correctas (obligatorio para logos del cinturón) |

**Regla de resolución** (`slotSrc` en `index.astro`): usa `imageUrl` **solo si** `status === "Listo"` **y** `imageUrl` existe; si no, cae al path hardcodeado. Nunca rompe el build.

**Cinturón de logos del Hero (2026-08-14):** 100% dinámico. Se arma con filas de `imageSlots` donde `slot` empieza con `logo-`, no termina en `-evidencia`, `status === "Listo"`, tiene imagen y tiene `Nombre`. Orden alfabético por `Nombre`. El guardrail anti-desanonimización de un caso bajo NDA es `BLOCKED_LOGO_NAMES` (un `Set` comparado contra `Nombre`).

---

## 5. `📆 Meetups y Eventos: Ecosistema Tech & Innovation` → colección `events`

`data_source_id: 7c2e4e81-be2f-428c-ad64-73c05beea6b5` · id de entrada = `page.id` de Notion. Quinta fuente (2026-09-09): agenda pública de solo lectura en `/eventos` (+ `/en/events`). Loader dedicado (`eventsLoader`), no `createDataSourceLoader`: necesita pre-filtrar por `Publicación` y resolver la relación `Evento principal` contra todas las filas. No lee el body de las páginas.

**Filtro del loader (`isPublishableEvent`):** `Publicación === "Publicado"` **Y** `Scope === "Dentro"` (fórmula interna, comparación exacta, no se publica) **Y** fecha de fin (o inicio si no hay fin) `>= hoy` en `America/Mexico_City`. Sin `Enlace Oficial` `http(s)://` no hay tarjeta (se corrige en Notion, no se normaliza en código).

**Whitelist estricta (`makeEventDataSchema`, `.strict()`):** una propiedad fuera de esta lista rompe el build a propósito.

| Propiedad Notion | Tipo | Campo | Notas |
|---|---|---|---|
| `Nombre` | title | `name` | — |
| `Fecha del evento` | date | `start` / `end` | ISO date o datetime; `end` null si es de un solo día |
| `Ciudad` | select | `city` | — |
| `Modalidad` | select | `modality` | — |
| `Tipo` | select | `type` | 1 valor; filtro |
| `Categorías` | multi_select | `categories` | Temas (máx. 3); chips + filtro |
| `Conceptos` | multi_select | `concepts` | puede venir vacío |
| `Organizador` | rich_text | `organizer` | — |
| `Resumen` | rich_text | `summary` | `cleanSummary()` aplana viñetas/saltos de línea; único campo traducido a EN (`en.summary`, almacén versionado, fallback ES) |
| `Enlace Oficial` | url | `officialUrl` | obligatorio; CTA "Ver evento" |
| `Evento principal` | relation (self) | `parentName` | el código la busca, pero la relación ya no existe en la base: "Parte de …" no se muestra |
| `Status de Ticket` | select | `ticketStatus` | `ticketLabel()`: "Gratuito" solo si el valor exacto; cualquier otro → "Consultar en el enlace" |

**`Sede` (tipo `place`): omitida en v1** — la API de Notion no la expone de forma estable. **`Publicación` se usa solo como filtro, no se renderiza.**

**Auto-publish:** cubierta por `notion-deploy-relay` con debounce: un cambio en una propiedad pública marca `events_rebuild_pending` en KV y el cron `*/5` hace un solo build. Ver [06](06-auto-publish.md). No se leen `Áreas` ni las propiedades internas de venta/IA. Las opciones de filtro se derivan siempre de los eventos publicados, nunca de listas fijas.

---

## 6. `⭐ Testimonios Diego - Typedream` → colección `testimonials`

`data_source_id: d2f2943f-9a0e-445b-bbad-16134ab2c977` · id de entrada = `page.id`. Usa `createDataSourceLoader` con un pre-filtro (`isProfessionalTestimonial`).

**Gate:** la fila entra solo si `Review` tiene texto, `Role` ≠ `Miembro de Wella México` (feedback de taller, no recomendación) y la cita no es un stub de video. `Review` es el **único** gate: con texto, se publica sola.

| Propiedad Notion | Tipo | Campo | Notas |
|---|---|---|---|
| `Name` | title | `name` | requerido |
| `Role` | rich_text | `role` | traducido a EN |
| `company` | rich_text | `company` | opcional |
| `Review` | rich_text | `quote` | cita publicada; se limpian `<mark>` y el artefacto `Â¡`/`Â¿` del import. `Texto` (versión expandida por IA) **nunca** se usa |
| `Photo` | files | `photo` | cacheada como WebP; sin foto, la tarjeta muestra iniciales |
| `url` | url | `link` | esquema `http(s)://` obligatorio: una URL inválida rompe el build |

`en`: `TESTIMONIAL_TRANSLATABLE_FIELDS` (quote, role).

---

## Regla transversal (todas las fuentes)

El build de Astro **falla en frío** (el sitio LIVE anterior permanece activo) si:

- una ficha con `draft = false` y `layer = "Insignia"` no tiene `anchorMetric` + `evidenceUrl`,
- cualquier dato viola su schema Zod (`parseData` lanza),
- falta `NOTION_TOKEN` en producción,
- `verify-public-content.cjs` encuentra una nota interna o una cifra retirada en `dist/` ([05](05-build-gates.md)).

Una métrica que no existe o cuyo `buildable` es `false` no rompe el build: su cifra no se muestra.
