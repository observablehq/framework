# Package a finished CSV export with JSZip

A background job saved a CSV and a receipt for November. The [data loader](https://observablehq.com/framework/data-loaders#archives) checks the month, job ID, status, byte count and SHA-256 before writing one ZIP to standard output. Rebuilding the page doesn't start another export.

<a href="data/report.zip" download>Download the CSV and receipt together</a>

Framework can also read individual files from the archive. Drop the `.zip` extension from the path and append the filename.

```js echo
const receipt = FileAttachment("data/report/receipt.json").json();
```

Export **${receipt.id}** for **${receipt.month}** · ${receipt.bytes} CSV bytes

```js echo
const sales = FileAttachment("data/report/sales.csv").csv({typed: true});
```

```js echo
Inputs.table(sales)
```
