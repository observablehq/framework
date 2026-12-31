import {createHash} from "node:crypto";
import he from "he";
import MiniSearch from "minisearch";
import type {Config, SearchResult} from "./config.js";
import {findModule} from "./javascript/module.js";
import type {Logger, Writer} from "./logger.js";
import {faint, strikethrough} from "./tty.js";

// Avoid reindexing too often in preview.
const indexCache = new WeakMap<Config, {pages: Config["pages"]; json: string; hash: string; freshUntil: number}>();
const reindexDelay = 10 * 60 * 1000; // 10 minutes

export interface SearchIndexEffects {
  logger: Logger;
  output: Writer;
}

const defaultEffects: SearchIndexEffects = {
  logger: console,
  output: process.stdout
};

const indexOptions = {
  fields: ["title", "text", "keywords"], // fields to return with search results
  storeFields: ["title"],
  processTerm(term: string) {
    return (term.match(/\p{N}/gu)?.length ?? 0) > 6 ? null : term.slice(0, 15).toLowerCase();
  }
};

type MiniSearchResult = Omit<SearchResult, "path" | "keywords"> & {id: string; keywords: string};

export async function searchIndex(
  config: Config,
  paths: Iterable<string> | AsyncIterable<string> = getDefaultSearchPaths(config),
  effects = defaultEffects
): Promise<string> {
  const {pages, search, normalizePath, loaders} = config;
  if (!search) return "{}";

  // Explicitly configured pages may retain their identity even when their
  // Markdown sources change. Include the actual source paths and their hashes.
  // Materialize paths once, since this may be a single-use async iterable.
  const sourcePaths: string[] = [];
  const sourceHash = createHash("sha256");
  for await (const path of paths) {
    sourcePaths.push(path);
    // Resolve the same backing source as loadPage, including parameterized
    // and generated pages. Loader timestamps also invalidate generated output.
    const loader = loaders.findPage(path);
    const info = loader && loaders.getSourceInfo(loader.path);
    sourceHash.update(
      JSON.stringify([path, loader?.path, info?.hash, loader?.path.endsWith(".md") ? null : info?.mtimeMs])
    );
  }
  const hash = sourceHash.digest("hex");
  const cached = indexCache.get(config);
  if (cached && cached.pages === pages && cached.hash === hash && cached.freshUntil > Date.now()) return cached.json;

  // Index the pages
  const index = new MiniSearch<MiniSearchResult>(indexOptions);
  for await (const result of indexPages(config, sourcePaths, effects))
    index.add(normalizeResult(result, normalizePath));
  if (search.index) for await (const result of search.index()) index.add(normalizeResult(result, normalizePath));

  // Pass the serializable index options to the client.
  const json = JSON.stringify(
    Object.assign(
      {
        options: {
          fields: indexOptions.fields,
          storeFields: indexOptions.storeFields
        }
      },
      index.toJSON()
    )
  );

  indexCache.set(config, {pages, json, hash, freshUntil: Date.now() + reindexDelay});
  return json;
}

async function* indexPages(
  config: Config,
  paths: Iterable<string> | AsyncIterable<string>,
  effects: SearchIndexEffects
): AsyncIterable<SearchResult> {
  const {pages, loaders} = config;

  // Get all the listed pages (which are indexed by default)
  const pagePaths = new Set(["/index"]);
  for (const p of pages) {
    if (p.path !== null) pagePaths.add(p.path);
    if ("pages" in p) for (const {path} of p.pages) pagePaths.add(path);
  }

  for await (const path of paths) {
    const {body, title, data} = await loaders.loadPage(path, {...config, path});

    // Skip pages that opt-out of indexing, and skip unlisted pages unless
    // opted-in. We only log the first case.
    const listed = pagePaths.has(path);
    const indexed = data?.index === undefined ? listed : Boolean(data.index);
    if (!indexed) {
      if (listed) effects.logger.log(`${faint("index")} ${strikethrough(path)} ${faint("(skipped)")}`);
      continue;
    }

    // eslint-disable-next-line import/no-named-as-default-member
    const text = he
      .decode(
        body
          .replaceAll(/[\n\r]/g, " ")
          .replaceAll(/<style\b.*<\/style\b[^>]*>/gi, " ")
          .replaceAll(/<[^>]+>/g, " ")
      )
      .normalize("NFD")
      .replaceAll(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]/gu, " "); // keep letters & numbers

    effects.logger.log(`${faint("index")} ${path}`);
    yield {path, title, text, keywords: normalizeKeywords(data?.keywords)};
  }
}

async function* getDefaultSearchPaths(config: Config): AsyncGenerator<string> {
  const {root, loaders} = config;
  for await (const path of config.paths()) {
    if (path.endsWith(".js") && findModule(root, path)) continue; // ignore modules
    if (loaders.find(path)) continue; // ignore assets
    yield path;
  }
}

function normalizeResult(
  {path, keywords, ...rest}: SearchResult,
  normalizePath: Config["normalizePath"]
): MiniSearchResult {
  return {id: normalizePath(path), keywords: keywords ?? "", ...rest};
}

function normalizeKeywords(keywords: any): string {
  return keywords ? String(keywords) : "";
}
