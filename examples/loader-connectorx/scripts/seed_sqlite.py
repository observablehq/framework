import random
import sqlite3
import sys
from datetime import datetime, timedelta
from pathlib import Path

random.seed(42)

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "demo.db"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

REGIONS = ["EMEA", "AMER", "APAC"]
CATEGORIES = ["Cloud", "Analytics", "Storage", "Compute"]

con = sqlite3.connect(DB_PATH)
cur = con.cursor()
cur.execute("DROP TABLE IF EXISTS orders")
cur.execute(
    """
    CREATE TABLE orders (
        order_id   INTEGER PRIMARY KEY NOT NULL,
        order_date TEXT    NOT NULL,
        region     TEXT    NOT NULL,
        category   TEXT    NOT NULL,
        revenue    REAL    NOT NULL,
        units      INTEGER NOT NULL
    )
"""
)

START = datetime(2025, 1, 1)
END = datetime(2025, 12, 31, 23, 59, 59)
span_seconds = int((END - START).total_seconds())

rows = []
for i in range(1, 601):
    dt = START + timedelta(seconds=random.randint(0, span_seconds))
    rows.append(
        (
            i,
            dt.strftime("%Y-%m-%d %H:%M:%S"),
            random.choice(REGIONS),
            random.choice(CATEGORIES),
            round(random.uniform(100.0, 50000.0), 2),
            random.randint(1, 500),
        )
    )

cur.executemany(
    "INSERT INTO orders (order_id, order_date, region, category, revenue, units) VALUES (?,?,?,?,?,?)",
    rows,
)
con.commit()
con.close()

print(f"Created {DB_PATH} with {len(rows)} rows", file=sys.stderr)
