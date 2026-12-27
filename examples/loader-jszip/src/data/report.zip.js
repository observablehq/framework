import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import JSZip from "jszip";

// The export runs separately. Only package the requested, completed snapshot.
const {id, month, status, bytes, sha256} = JSON.parse(await readFile(new URL("../../input/receipt.json", import.meta.url), "utf8"));
if (id !== "november" || month !== "2026-11" || status !== "succeeded") {
  throw new Error("Expected a completed November 2026 export.");
}

const csv = await readFile(new URL("../../input/sales.csv", import.meta.url));
if (csv.length !== bytes || createHash("sha256").update(csv).digest("hex") !== sha256) {
  throw new Error("sales.csv does not match its receipt.");
}

const zip = new JSZip();
zip.file("sales.csv", csv);
zip.file("receipt.json", JSON.stringify({id, month, status, bytes, sha256}));
process.stdout.write(await zip.generateAsync({type: "nodebuffer", compression: "DEFLATE"}));
