# 01 · Arquitectura

## Tesis

El contenido editorial de `diegomaury.mx` (casos de portafolio, copy del home, cifras públicas, imágenes, testimonios y agenda de eventos) vive en **Notion**, no en el repo. Un build de **Astro** lo lee, lo valida y lo compila a **HTML estático**. **Cloudflare Pages** hostea el resultado y reconstruye en cada push a `master`. Un **Cloudflare Worker** permite que un cambio hecho solo en Notion también dispare ese rebuild.

No hay base de datos propia, ni API en runtime, ni CMS headless de terceros: Notion *es* el CMS, y el "pipeline" es un conjunto de loaders que corren durante `astro build`.

## Diagrama de componentes

```mermaid
flowchart TB
  subgraph N["Notion — 6 fuentes"]
    direction LR
    N1["SSOT - Portafolio Proyectos<br/><i>data source</i> · colección cases"]
    N2["Métricas oficiales<br/><i>data source</i> · colección metrics"]
    N3["Copy Oficial · diegomaury.mx<br/><i>página singleton</i> · colección siteCopy"]
    N4["CMS Imágenes<br/><i>data source</i> · colección imageSlots"]
    N5["Testimonios<br/><i>data source</i> · colección testimonials"]
    N6["Meetups y Eventos<br/><i>data source</i> · colección events"]
  end

  subgraph CLIENT["notionClient.ts"]
    NC["getNotionClient() + collectPaginatedAPI<br/>helpers getTitle/getSelect/getFileUrls/…<br/>fetchBlockChildren (no desciende a child_page)"]
  end

  subgraph LOADERS["notionLoaders.ts — Content Layer"]
    LF["createDataSourceLoader()<br/>mapWithConcurrency (límite 6)"]
    MC["mapCase / mapMetric / mapImageSlot / mapTestimonial / mapEvent"]
    BM["blocksToMarkdown()"]
  end

  subgraph SIDE["Servicios de build"]
    IMG["notionImageCache.ts<br/>fetch → sharp → WebP → public/cms-media/notion/"]
    DPL["translationCache.ts<br/>almacén .txt por hash (solo lectura) → raw.en"]
  end

  subgraph VAL["content.config.ts"]
    ZOD["Zod schema por colección<br/>superRefine: guardrail Insignia"]
  end

  subgraph ASTRO["Páginas Astro"]
    P1["/ · /portfolio · /portfolio/[slug]"]
    P2["/en/* (mismo contenido, campos raw.en)"]
    P3["/eventos · sitemap-index.xml · fichas .md"]
  end

  GATE["verify-metrics.cjs<br/><i>gate manual, pre-commit</i>"]
  PUB["verify-public-content.cjs<br/><i>gate del build, sobre dist/</i>"]

  N1 & N2 & N3 & N4 & N5 & N6 --> NC --> LF --> MC --> BM
  LF --> IMG
  LF --> DPL
  MC --> ZOD --> P1 & P2 & P3
  IMG --> P1
  DPL --> P2
  GATE -.->|se exige exit 0 antes del commit| P1
  P1 & P2 & P3 --> PUB
```

## Las colecciones

| Colección | Fuente Notion | Forma | Alimenta |
|---|---|---|---|
| `cases` | `SSOT - Portafolio Proyectos` (`88257bc9-…`) | data source, 27 fichas | `/portfolio`, `/portfolio/[slug]` y sus equivalentes `/en/*` |
| `metrics` | `Métricas oficiales — Portafolio D` (`213ea2d0-…`) | data source, ~11 filas | franja "Por los números" de `/portfolio` y `/en/portfolio` |
| `siteCopy` | `Copy Oficial · diegomaury.mx (SSOT)` (`d9ab8508-…`) | **página única**, no database | copy de `/` (S1–S6b y S8) y bloques `P1`, `P2` y `P5` de `/portfolio` |
| `imageSlots` | `🖼️ CMS Imágenes — Portafolio D` (`8dda9726-…`) | data source | foto de Diego y cinturón de logos del home |
| `testimonials` | `⭐ Testimonios Diego - Typedream` (`d2f2943f-…`) | data source | marquesina de testimonios (home ES/EN y `/portfolio`) |
| `events` | `📆 Meetups y Eventos` (`7c2e4e81-…`) | data source, loader propio | `/eventos` y `/en/events` |
| `reservaCopy` | `Reserva conmigo` (`3e70fe3c-…`) | página singleton | sin consumidor desde 2026-09-26 (`/reserva` es redirect); se sigue cargando |

`llms.txt` y `llms-full.txt` no salen de ninguna colección: son archivos estáticos de `public/`, actualizados a mano.

Detalle campo por campo: [02 · Contrato de datos](02-notion-data-contract.md).

## Anatomía de un loader

Todos los loaders de data source se construyen con la misma fábrica, `createDataSourceLoader(name, fetchFn, mapFn, idFn, imageFields, translatableFields)` (`notionLoaders.ts`). Por cada fuente:

1. **`store.clear()`** — el loader es idempotente, reconstruye desde cero.
2. **Gate de token** — sin `NOTION_TOKEN`: si `import.meta.env.PROD`, lanza y aborta el build; si es dev, deja la colección vacía y sigue (permite generar tipos sin credenciales).
3. **`fetchFn()`** — `collectPaginatedAPI(notion.dataSources.query, …)` trae todas las páginas.
4. **`mapWithConcurrency(pages, 6, …)`** — procesa hasta 6 fichas en paralelo. Cada ficha:
   - `mapFn(page)` — extrae propiedades con los helpers de `notionClient.ts`; para `cases`, además `fetchBlockChildren(page.id)` + `blocksToMarkdown()` para el cuerpo.
   - por cada campo en `imageFields` (`banner`, `logo`, `evidenceMedia`, `imageUrl`): `cacheNotionImage(url, key)` reemplaza la URL de Notion por una ruta local.
   - si hay `translatableFields`: `translateFields(raw, fields)` llena `raw.en` con las traducciones del almacén versionado `src/i18n/translations/`; un texto sin traducción cae a español y queda anotado como pendiente.
   - `parseData({ id, data: raw })` — **aplica el schema Zod**; un dato inválido lanza y detiene el build.
   - `store.set({ id, data })`.

`events` tampoco usa la fábrica: necesita pre-filtrar por `Publicación`/`Scope`/fecha y resolver la relación `Evento principal` contra todas las filas.

`siteCopy` no usa la fábrica: es un singleton (`id: "site"`) cuyo cuerpo entero se aplana a un solo string Markdown y se parsea *después*, en runtime de las páginas, con `src/utils/parseSiteCopy.ts` (no en Zod).

## Por qué build-time y no runtime

- **Costo y latencia:** la API de Notion es lenta (traer las 27 fichas con su cuerpo completo toma 90–115s). Hacerlo por visita sería inviable.
- **Verificabilidad:** el build es el único punto donde se puede *bloquear* la publicación de contenido no verificado (ver [05](05-build-gates.md)). En runtime solo quedaría degradar.
- **Resiliencia:** si Notion está caído, el sitio ya desplegado sigue sirviéndose. Un build fallido no tumba producción.
- **Hosting trivial:** HTML plano en un CDN, sin servidor.

El precio es la **latencia de publicación**: un cambio en Notion no se ve hasta que hay un rebuild. Lo resuelve el Worker de [auto-publicación](06-auto-publish.md).

## Entornos y secretos

| Secreto | Dónde vive | Para qué |
|---|---|---|
| `NOTION_TOKEN` | secret de Cloudflare Pages (`production` **y** `preview` por separado) + `.env` local | integración de solo lectura de Notion |
| `NOTION_WEBHOOK_SECRET` | secret del Worker | validar la firma HMAC del webhook de Notion |
| `DEPLOY_HOOK_URL` | secret del Worker | Deploy Hook de Cloudflare Pages que dispara el rebuild |

`readEnvVar()` (`env.ts`) unifica el acceso: prueba `process.env` primero (scripts standalone / CI) y cae a `import.meta.env` (inyección de Vite en código server-side de Astro).

**Gotcha de entornos:** los secrets de Cloudflare Pages se configuran por separado para `preview` y `production`. Un check de PR ("Cloudflare Pages") puede fallar con `API token is invalid` porque el `NOTION_TOKEN` de `preview` está vacío, aunque `production` esté sano y build correctamente. Antes de bloquear un merge, verificar que `master` esté desplegando bien en ese momento.
