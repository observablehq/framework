from __future__ import annotations

import json
import os
import re
import sys
import urllib.parse
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import UUID

import connectorx as cx
import pyarrow as pa
import pyarrow.csv as pcsv
import pyarrow.ipc as pa_ipc
import pyarrow.parquet as pq
from dotenv import load_dotenv

_VALID_COMPRESSIONS = {"zstd", "snappy", "gzip", "brotli", "lz4_raw", "none"}

# Matches scheme://user:password@host patterns for regex-based redaction fallback
_PASSWORD_RE = re.compile(r"(://[^:/?#]+:)([^@/?#]+)(@)")


def _redact(text: str) -> str:
    """Apply regex-based password redaction to any string."""
    return _PASSWORD_RE.sub(r"\1***\3", text)


def mask_uri(uri: str) -> str:
    """Replace the password in a connection URI with *** for safe logging."""
    try:
        parsed = urllib.parse.urlsplit(uri)
        if parsed.password:
            return uri.replace(f":{parsed.password}@", ":***@")
        return uri
    except Exception:
        return _redact(uri)


def normalize_conn_uri(uri: str, project_root: Path) -> str:
    """Resolve sqlite:// relative paths against project_root; pass other schemes through unchanged."""
    if not uri.startswith("sqlite://"):
        return uri
    raw_path = uri[len("sqlite://"):]
    if os.name == "nt":
        # Avoid double-encoding already-percent-encoded Windows paths
        if "%" in raw_path:
            return uri
        p = Path(raw_path)
        if not p.is_absolute():
            p = (project_root / p).resolve()
        return "sqlite://" + urllib.parse.quote(str(p))
    p = Path(raw_path)
    if not p.is_absolute():
        p = (project_root / p).resolve()
    # Percent-encode the path so ConnectorX handles spaces consistently in both
    # plain and partition_on modes (ConnectorX re-encodes URIs during partitioning,
    # causing unencoded spaces to become literal %20 in the filesystem path).
    return "sqlite://" + urllib.parse.quote(str(p), safe="/")


def load_conn_uri(env_var: str = "CONNECTORX_URI") -> str:
    """Load and normalize the connection URI from environment / .env file."""
    project_root = Path(__file__).resolve().parents[2]
    load_dotenv(project_root / ".env", override=False)
    raw_uri = os.environ.get(env_var, "").strip()
    if not raw_uri:
        print(
            f"Error: environment variable {env_var!r} is not set.\n"
            "Copy .env.example to .env and set your database URI, "
            "or export the variable before running.",
            file=sys.stderr,
        )
        sys.exit(1)
    return normalize_conn_uri(raw_uri, project_root)


def read_arrow(
    conn_uri: str,
    query: str,
    *,
    partition_on: str | None = None,
    partition_num: int | None = None,
    partition_range: tuple[int, int] | None = None,
    protocol: str | None = None,
) -> pa.Table:
    """Execute a SQL query via ConnectorX and return an Arrow table."""
    kwargs: dict[str, Any] = {"return_type": "arrow"}
    if partition_on is not None:
        kwargs["partition_on"] = partition_on
        if partition_num is not None:
            kwargs["partition_num"] = partition_num
        if partition_range is not None:
            kwargs["partition_range"] = partition_range
    if protocol is not None:
        kwargs["protocol"] = protocol
    try:
        return cx.read_sql(conn_uri, query, **kwargs)
    except Exception as e:
        masked_conn = mask_uri(conn_uri)
        err_msg = str(e)
        # Strip raw password from exception text so it never reaches stderr
        try:
            parsed = urllib.parse.urlsplit(conn_uri)
            if parsed.password:
                err_msg = err_msg.replace(parsed.password, "***")
        except Exception:
            pass
        err_msg = _redact(err_msg)
        print(
            f"ConnectorX query failed on {masked_conn!r}:\n{err_msg}",
            file=sys.stderr,
        )
        sys.exit(1)


def write_parquet_stdout(table: pa.Table, compression: str = "zstd") -> None:
    """Write an Arrow table as Parquet to stdout via a seekable buffer."""
    compression = compression.lower()
    if compression not in _VALID_COMPRESSIONS:
        raise ValueError(
            f"Unsupported Parquet compression {compression!r}. "
            f"Choose from: {sorted(_VALID_COMPRESSIONS)}"
        )
    sink = pa.BufferOutputStream()
    pq.write_table(table, sink, compression=None if compression == "none" else compression)
    sys.stdout.buffer.write(sink.getvalue().to_pybytes())
    sys.stdout.buffer.flush()


def write_arrow_ipc_stdout(table: pa.Table) -> None:
    """Write an Arrow table as Arrow IPC stream to stdout."""
    sink = pa.BufferOutputStream()
    with pa_ipc.new_stream(sink, table.schema) as writer:
        writer.write_table(table)
    sys.stdout.buffer.write(sink.getvalue().to_pybytes())
    sys.stdout.buffer.flush()


def write_csv_stdout(table: pa.Table) -> None:
    """Write an Arrow table as CSV to stdout."""
    sink = pa.BufferOutputStream()
    pcsv.write_csv(table, sink)
    sys.stdout.buffer.write(sink.getvalue().to_pybytes())
    sys.stdout.buffer.flush()


def _json_default(obj: Any) -> Any:
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    if isinstance(obj, Decimal):
        return float(obj)
    if isinstance(obj, UUID):
        return str(obj)
    return str(obj)


def write_json_stdout(table: pa.Table) -> None:
    """Write an Arrow table as JSON array to stdout."""
    data = json.dumps(table.to_pylist(), default=_json_default)
    sys.stdout.buffer.write(data.encode("utf-8"))
    sys.stdout.buffer.flush()
