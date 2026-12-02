import os
import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from connectorx_helper import load_conn_uri, read_arrow, write_parquet_stdout

conn_uri = load_conn_uri()

compression = os.environ.get("CONNECTORX_PARQUET_COMPRESSION", "zstd")

partition_on = os.environ.get("CONNECTORX_PARTITION_ON") or None

partition_num: int | None = None
raw_partition_num = os.environ.get("CONNECTORX_PARTITION_NUM", "").strip()
if raw_partition_num:
    try:
        partition_num = int(raw_partition_num)
        if partition_num <= 0:
            raise ValueError("must be positive")
    except ValueError as e:
        print(
            f"Error: CONNECTORX_PARTITION_NUM={raw_partition_num!r} is invalid: {e}",
            file=sys.stderr,
        )
        sys.exit(1)

# ConnectorX re-encodes SQLite URIs internally during partition splits and then
# passes the percent-encoded string as a literal filesystem path, which breaks on
# paths containing spaces.  Fall back to non-partitioned mode with a clear warning.
if partition_on and conn_uri.startswith("sqlite://"):
    decoded_path = urllib.parse.unquote(conn_uri[len("sqlite://"):])
    if " " in decoded_path:
        print(
            "Warning: ConnectorX does not support partition_on for SQLite databases "
            "whose path contains spaces (re-encoding bug). "
            "Falling back to non-partitioned mode.",
            file=sys.stderr,
        )
        partition_on = None
        partition_num = None

custom_query = os.environ.get("CONNECTORX_QUERY", "").strip()
if custom_query:
    query = custom_query
elif partition_on:
    # No ORDER BY when partitioning — avoids ConnectorX bug #486
    query = (
        "SELECT order_id, order_date, region, category, revenue, units "
        "FROM orders"
    )
else:
    query = (
        "SELECT order_id, order_date, region, category, revenue, units "
        "FROM orders ORDER BY order_date"
    )

table = read_arrow(
    conn_uri,
    query,
    partition_on=partition_on,
    partition_num=partition_num,
)

write_parquet_stdout(table, compression=compression)
