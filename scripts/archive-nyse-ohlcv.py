"""
Archive kaggle:nyse OHLCV data from dev.db into a separate archive database.
"""

import sqlite3
import os
import pathlib

BASE_DIR = pathlib.Path(__file__).resolve().parent.parent
DEV_DB = BASE_DIR / "dev.db"
ARCHIVE_DIR = BASE_DIR / "data" / "archive"
ARCHIVE_DB = ARCHIVE_DIR / "ohlcv_2010_2016.db"

SOURCE = "kaggle:nyse"

def fmt_size(b):
    for unit in ("B", "KB", "MB", "GB"):
        if b < 1024:
            return f"{b:.1f} {unit}"
        b /= 1024
    return f"{b:.1f} TB"

def main():
    # Ensure archive directory exists
    ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)

    dev_size_before = os.path.getsize(DEV_DB)

    dev = sqlite3.connect(str(DEV_DB))
    dc = dev.cursor()

    # Row counts before
    dc.execute("SELECT COUNT(*) FROM ohlcv_bars WHERE source = ?", (SOURCE,))
    kaggle_count = dc.fetchone()[0]
    dc.execute("SELECT COUNT(*) FROM ohlcv_bars")
    total_before = dc.fetchone()[0]

    print(f"=== BEFORE ===")
    print(f"dev.db size:          {fmt_size(dev_size_before)}")
    print(f"Total OHLCV rows:     {total_before:,}")
    print(f"kaggle:nyse rows:     {kaggle_count:,}")
    print(f"Other rows:           {total_before - kaggle_count:,}")
    print()

    # Get schema
    dc.execute("SELECT sql FROM sqlite_master WHERE name='ohlcv_bars'")
    schema = dc.fetchone()[0]

    # Create archive DB
    if ARCHIVE_DB.exists():
        os.remove(ARCHIVE_DB)
    arc = sqlite3.connect(str(ARCHIVE_DB))
    ac = arc.cursor()
    ac.execute(schema)
    arc.commit()

    # Copy rows in batches
    print("Copying rows to archive...")
    BATCH = 50_000
    offset = 0
    copied = 0
    while True:
        dc.execute(
            "SELECT * FROM ohlcv_bars WHERE source = ? LIMIT ? OFFSET ?",
            (SOURCE, BATCH, offset),
        )
        rows = dc.fetchall()
        if not rows:
            break
        ac.executemany(
            "INSERT INTO ohlcv_bars VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            rows,
        )
        copied += len(rows)
        offset += BATCH
        print(f"  copied {copied:,} rows...")
    arc.commit()

    # Verify archive count
    ac.execute("SELECT COUNT(*) FROM ohlcv_bars")
    archive_count = ac.fetchone()[0]
    print(f"\nArchive row count: {archive_count:,}")
    assert archive_count == kaggle_count, (
        f"Mismatch! Expected {kaggle_count:,}, got {archive_count:,}"
    )
    print("Archive verified OK.")

    arc.close()

    # Delete from dev.db
    print("\nDeleting kaggle:nyse rows from dev.db...")
    dc.execute("DELETE FROM ohlcv_bars WHERE source = ?", (SOURCE,))
    dev.commit()
    deleted = dc.rowcount
    print(f"Deleted {deleted:,} rows.")

    # Verify remaining
    dc.execute("SELECT COUNT(*) FROM ohlcv_bars")
    remaining = dc.fetchone()[0]
    print(f"Remaining rows: {remaining:,}")

    dc.execute("SELECT COUNT(*) FROM ohlcv_bars WHERE source = ?", (SOURCE,))
    leftover = dc.fetchone()[0]
    assert leftover == 0, f"Still have {leftover} kaggle:nyse rows!"

    # VACUUM
    print("\nRunning VACUUM on dev.db...")
    dev.execute("VACUUM")
    dev.close()

    dev_size_after = os.path.getsize(DEV_DB)
    archive_size = os.path.getsize(ARCHIVE_DB)

    print(f"\n=== AFTER ===")
    print(f"dev.db size:          {fmt_size(dev_size_after)}")
    print(f"Archive DB size:      {fmt_size(archive_size)}")
    print(f"Remaining OHLCV rows: {remaining:,}")
    print(f"Space saved:          {fmt_size(dev_size_before - dev_size_after)}")
    print(f"\nDone!")

if __name__ == "__main__":
    main()
