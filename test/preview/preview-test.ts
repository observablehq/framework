import chai, {assert, expect} from "chai";
import chaiHttp from "chai-http";
import {WebSocket} from "ws";
import {LoaderResolver} from "../../src/loader.js";
import {preview} from "../../src/preview.js";
import type {PreviewOptions, PreviewServer} from "../../src/preview.js";
import {mockJsDelivr} from "../mocks/jsdelivr.js";

const testHostRoot = "test/preview/dashboard";
const testHostName = "127.0.0.1";
const testPort = 3210; // avoid conflict with preview server
const testServerUrl = `http://${testHostName}:${testPort}`;

chai.use(chaiHttp);

describe("preview server", () => {
  let testServer: PreviewServer["_server"];

  mockJsDelivr();

  before(async () => {
    const testServerOptions: PreviewOptions = {
      root: testHostRoot,
      hostname: testHostName,
      port: testPort,
      verbose: false
    };
    testServer = (await preview(testServerOptions)).server;
  });

  after(async () => {
    if (testServer) testServer.close();
  });

  it("should start a server", async () => {
    const res = await chai.request(testServerUrl).get("/");
    expect(res).to.have.status(200);
    assert.ok(res.text);
  });

  it.skip("redirects /index to /", async () => {
    const res = await chai.request(testServerUrl).get("/index").redirects(0);
    expect(res).to.redirectTo(/^\/$/);
    expect(res).to.have.status(302);
  });

  it("serves nested pages", async () => {
    const res = await chai.request(testServerUrl).get("/code/code");
    expect(res).to.have.status(200);
    expect(res.text).to.have.string("This text is not visible by default.");
  });

  // TODO - tests for /_observablehq and data loader requests

  it("serves local imports", async () => {
    const res = await chai.request(testServerUrl).get("/_import/format.js");
    expect(res).to.have.status(200);
    expect(res.text).to.have.string("function formatTitle(title)");
  });

  it("handles missing imports", async () => {
    const res = await chai.request(testServerUrl).get("/_import/idontexist.js");
    expect(res).to.have.status(404);
    expect(res.text).to.have.string("File not found");
  });

  it("serves local files", async () => {
    const res = await chai.request(testServerUrl).get("/_file/file.csv");
    expect(res).to.have.status(200);
    assert.ok(res.text);
  });

  it("handles missing files", async () => {
    const res = await chai.request(testServerUrl).get("/_file/idontexist.csv");
    expect(res).to.have.status(404);
    expect(res.text).to.have.string("File not found");
  });
  it("closes file watchers when the socket closes during hello", async () => {
    const page = await chai.request(testServerUrl).get("/");
    const hash = JSON.parse(/open\(\{hash: ("[^"]+")/.exec(page.text)![1]);
    const watchFiles = LoaderResolver.prototype.watchFiles;
    let called!: () => void;
    let release!: () => void;
    const watching = new Promise<void>((resolve) => (called = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    let closed = false;
    LoaderResolver.prototype.watchFiles = async function (...args) {
      const watchers = await watchFiles.apply(this, args);
      const close = watchers.close;
      watchers.close = () => ((closed = true), close.call(watchers));
      called();
      await released; // let the socket close before hello stores the watchers
      return watchers;
    };
    try {
      const socket = new WebSocket(`ws://${testHostName}:${testPort}/_observablehq`);
      socket.on("open", () => socket.send(JSON.stringify({type: "hello", path: "/", hash})));
      await watching;
      await new Promise((resolve) => (socket.on("close", resolve), socket.close()));
      await new Promise((resolve) => setTimeout(resolve, 100));
      release();
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.ok(closed, "file watchers left open after the socket closed");
    } finally {
      LoaderResolver.prototype.watchFiles = watchFiles;
    }
  });
});
