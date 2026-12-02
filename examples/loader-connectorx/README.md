[Framework examples →](../)

# ConnectorX data loader

This Observable Framework example demonstrates how to write a Python data loader that uses [ConnectorX](https://github.com/sfu-db/connector-x) to query SQL databases and output an [Apache Parquet](https://parquet.apache.org/) file using [PyArrow](https://pypi.org/project/pyarrow/). The loader lives in [`src/data/orders.parquet.py`](./src/data/orders.parquet.py).

ConnectorX supports Trino, PostgreSQL, Redshift, MySQL, SQL Server, Oracle, BigQuery, ClickHouse, and SQLite. This example ships with a local SQLite demo database for zero-configuration local development.

## Prerequisites

- [Node.js](https://nodejs.org/) ≥ 18
- Python ≥ 3.11 (ConnectorX 0.4.6 requires ≥ 3.10; 3.11+ recommended)
- `venv` (stdlib) or [`uv`](https://github.com/astral-sh/uv)

## Quickstart — local SQLite demo

```bash
# 1. Create a virtual environment and install dependencies
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt

# 2. Seed the demo database and configure the environment
python3 scripts/seed_sqlite.py
cp .env.example .env

# 3. Install Node.js dependencies and start the dev server
npm install
npm run dev
```

The dev server runs at <http://localhost:3000>.

## Trino

Set `CONNECTORX_URI` in your `.env` file to one of the following:

```dotenv
# HTTPS with basic auth (requires TLS on the Trino server)
CONNECTORX_URI="trino+https://username:password@trino.example.com:8443/tpch"

# HTTPS with self-signed certificate (connectorx>=0.4.6)
CONNECTORX_URI="trino+https://username:password@trino.example.com:8443/tpch?verify=false"

# HTTP without TLS (no basic auth supported)
CONNECTORX_URI="trino+http://localhost:8080/tpch"
```

> **Note:** Trino basic auth requires HTTPS. HTTP connections do not support username/password.

**Known caveats in connectorx 0.4.6** (fixed on `main` after 0.4.6):
- `#953`: URL-decoded credentials in Trino URIs may cause auth failures.
- `#954`: `BIGINT` columns decoded as `i64` instead of `i128` on some Trino versions.

## Other supported databases

| Database | URI scheme |
|----------|-----------|
| PostgreSQL | `postgresql://user:pass@host:5432/db` |
| Amazon Redshift | `redshift://user:pass@host:5439/db` |
| MySQL | `mysql://user:pass@host:3306/db` |
| SQL Server | `mssql://user:pass@host:1433/db` |
| Oracle | `oracle://user:pass@host:1521/db` |
| Google BigQuery | `bigquery://project/dataset` |
| ClickHouse | `clickhouse://user:pass@host:9000/db` |
| SQLite (local) | `sqlite://path/to/file.db` |

## Parallel partitioning

Set `CONNECTORX_PARTITION_ON` to a **non-NULL numeric column** and `CONNECTORX_PARTITION_NUM` to the desired number of partitions:

```dotenv
CONNECTORX_PARTITION_ON="order_id"
CONNECTORX_PARTITION_NUM="4"
```

> **Important:** Do not combine `partition_on` with `LIMIT` + `ORDER BY` — this is a known ConnectorX bug (`#486`). The loader automatically removes `ORDER BY` when `partition_on` is set. Never use a nullable column for partitioning.
