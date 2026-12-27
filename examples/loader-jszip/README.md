[Framework examples →](../)

# Package a finished CSV export with JSZip

A slow export can finish independently of your dashboard build. The [JavaScript data loader](src/data/report.zip.js) checks a saved [CSV](input/sales.csv) against its [receipt](input/receipt.json), then writes a ZIP with the original bytes and a public subset of the receipt. The [page](src/index.md) displays the records and offers both files as one download.

Run `npm install` and `npm run dev` here. The example includes synthetic data. It doesn't need a running worker or an API key. The loader holds the files in memory, so keep them small. Only use data you can publish.

## Try a mismatched pair

1. Stop preview and change the last value in `input/sales.csv` from `34` to `35`. The file is still 86 bytes.
2. Run `npm run clean` and `npm run build`. The build should fail with `sales.csv does not match its receipt.` The digest catches a change that checking the length alone misses.
3. Restore the original CSV, including its final newline. Run `npm run clean` and `npm run build`.

When replacing the inputs, take the file and receipt from the same completed export. Update the expected ID and month in the loader. Clear the [loader cache](https://observablehq.com/framework/data-loaders#caching) before rebuilding because changing the input files alone doesn't invalidate the cached ZIP.
