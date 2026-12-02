---
title: ConnectorX data loader
sql:
  orders: ./data/orders.parquet
---

# ConnectorX data loader

Here's a Python data loader that uses [ConnectorX](https://github.com/sfu-db/connector-x) to query a SQL database and write the result as a ZSTD-compressed [Apache Parquet](https://parquet.apache.org/) file to standard output at build time.

```python
# src/data/orders.parquet.py (simplified)
import connectorx as cx
import pyarrow as pa
import pyarrow.parquet as pq
import sys

table = cx.read_sql(conn_uri, query, return_type="arrow")

sink = pa.BufferOutputStream()
pq.write_table(table, sink, compression="zstd")
sys.stdout.buffer.write(sink.getvalue().to_pybytes())
sys.stdout.buffer.flush()
```

ConnectorX supports **Trino**, **PostgreSQL**, **Redshift**, **MySQL**, **SQL Server**, **Oracle**, **BigQuery**, **ClickHouse**, and **SQLite** — all producing the same Arrow-native output with no pandas dependency.

<div class="note">

To run this data loader you'll need Python ≥ 3.11 and the packages in `requirements.txt` installed in a virtual environment. See the README for setup instructions.

</div>

## Filter by region

```js
const region = view(Inputs.select(["All", "EMEA", "AMER", "APAC"], {label: "Region"}));
```

```sql id=monthly
SELECT
  date_trunc('month', order_date) AS month,
  category,
  SUM(revenue) AS total_revenue,
  SUM(units)   AS total_units
FROM orders
WHERE ${region} = 'All' OR region = ${region}
GROUP BY 1, 2
ORDER BY 1, 2
```

```js
Plot.plot({
  title: "Monthly revenue by category",
  x: {label: "Month"},
  y: {label: "Revenue (USD)", grid: true},
  color: {legend: true},
  marks: [
    Plot.barY(monthly, {x: "month", y: "total_revenue", fill: "category", tip: true}),
    Plot.ruleY([0])
  ]
})
```

## Orders table

The data loader lives in `src/data/orders.parquet.py`. We load it via `FileAttachment` and display it as a table.

```js
const orders = await FileAttachment("./data/orders.parquet").parquet();
Inputs.table(orders, {
  format: {
    order_date: (d) => new Date(d).toISOString().slice(0, 10),
    revenue: (d) => `$${d.toFixed(2)}`
  }
})
```

## Configuration

Copy `.env.example` to `.env` and set your database URI:

```sh
# Local SQLite demo
CONNECTORX_URI="sqlite://data/demo.db"

# Trino over HTTPS with self-signed certificate
CONNECTORX_URI="trino+https://username:password@trino.example.com:8443/tpch?verify=false"
```

The `.env` file is listed in `.gitignore` and will never be committed.
