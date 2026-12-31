import assert from "node:assert/strict";
import {mkdtemp, rm, utimes, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import MiniSearch from "minisearch";
import {normalizeConfig} from "../src/config.js";
import {searchIndex} from "../src/search.js";

function search(json: string, query: string) {
  return MiniSearch.loadJSON(json, JSON.parse(json).options).search(query);
}

describe("searchIndex", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "framework-search-"));
    await writeFile(join(root, "index.md"), "# Home\n");
    await writeFile(join(root, "report.md"), "# Old title\nApricot\n");
  });

  afterEach(async () => {
    await rm(root, {recursive: true, force: true});
  });

  it("reindexes edited pages even when the pages config is explicit", async () => {
    const config = normalizeConfig({root, search: true, pages: [{name: "Report", path: "/report"}]});
    const first = await searchIndex(config);
    assert.deepStrictEqual(
      search(first, "apricot").map((result) => result.title),
      ["Old title"]
    );

    const file = join(root, "report.md");
    await writeFile(file, "# New title\nBlueberry\n");
    // Ensure the file-info cache can distinguish the edit on all filesystems.
    const time = new Date(Date.now() + 2000);
    await utimes(file, time, time);

    const second = await searchIndex(config);
    assert.deepStrictEqual(
      search(second, "blueberry").map((result) => result.title),
      ["New title"]
    );
    assert.deepStrictEqual(search(second, "apricot"), []);
  });

  it("keeps the index cached when the source paths and content are unchanged", async () => {
    let calls = 0;
    const config = normalizeConfig({
      root,
      pages: [{name: "Report", path: "/report"}],
      search: {
        async *index() {
          ++calls;
          yield {path: "/extra", title: "Extra", text: "Additional content"};
        }
      }
    });
    assert.strictEqual(await searchIndex(config), await searchIndex(config));
    assert.strictEqual(calls, 1);
  });

  it("does not reuse an index for a different collection of paths", async () => {
    const config = normalizeConfig({root, search: true, pages: [{name: "Report", path: "/report"}]});
    const first = await searchIndex(config, ["/index"]);
    assert.deepStrictEqual(search(first, "apricot"), []);

    async function* paths() {
      yield "/report";
    }
    const second = await searchIndex(config, paths());
    assert.deepStrictEqual(
      search(second, "apricot").map((result) => result.title),
      ["Old title"]
    );
  });
  it("reindexes a changed parameterized page loader", async () => {
    const file = join(root, "[region].md.js");
    await writeFile(file, 'console.log("# Regional report\\nApricot");');
    const config = normalizeConfig({root, search: true, pages: [{name: "Region", path: "/europe"}]});
    assert.deepStrictEqual(
      search(await searchIndex(config), "apricot").map(({id}) => id),
      ["/europe"]
    );
    const time = new Date(Date.now() + 2000);
    await writeFile(file, 'console.log("# Regional report\\nBlueberry");');
    await utimes(file, time, time);
    assert.deepStrictEqual(
      search(await searchIndex(config), "blueberry").map(({id}) => id),
      ["/europe"]
    );
  });

  it("removes deleted unlisted pages that opted in to indexing", async () => {
    const file = join(root, "extra.md");
    await writeFile(file, "---\nindex: true\n---\n# Extra\nWatermelon\n");
    const config = normalizeConfig({root, search: true, pages: [{name: "Report", path: "/report"}]});
    assert.strictEqual(search(await searchIndex(config), "watermelon").length, 1);
    await rm(file);
    assert.deepStrictEqual(search(await searchIndex(config), "watermelon"), []);
  });

  it("does not share custom indexes across configs with identical implicit pages", async () => {
    const first = normalizeConfig({
      root,
      search: {
        async *index() {
          yield {path: "/one", text: "Watermelon"};
        }
      }
    });
    const second = normalizeConfig({
      root,
      search: {
        async *index() {
          yield {path: "/two", text: "Nectarine"};
        }
      }
    });
    assert.strictEqual(first.pages, second.pages);
    assert.strictEqual(search(await searchIndex(first), "watermelon").length, 1);
    assert.strictEqual(search(await searchIndex(second), "nectarine").length, 1);
    assert.deepStrictEqual(search(await searchIndex(second), "watermelon"), []);
  });
  it("reindexes changed dynamic paths from the same config", async () => {
    await writeFile(join(root, "[region].md"), "---\nindex: true\n---\n# Regional report\nWatermelon\n");
    let region = "/europe";
    const config = normalizeConfig({
      root,
      pages: [],
      search: true,
      async *dynamicPaths() {
        yield region;
      }
    });
    assert.deepStrictEqual(
      search(await searchIndex(config), "watermelon").map(({id}) => id),
      ["/europe"]
    );
    region = "/asia";
    assert.deepStrictEqual(
      search(await searchIndex(config), "watermelon").map(({id}) => id),
      ["/asia"]
    );
  });
});
