"""
DB Writer — Persists evaluation results to SQLite (same DB as the API).

Writes to eval_runs and eval_results tables defined in packages/domain/src/schema/eval.ts.
Uses raw sqlite3 (no ORM) since this is a Python sidecar.
"""
import os
import json
import sqlite3
import uuid
from datetime import datetime
from pathlib import Path
from typing import Optional


def get_db_path() -> str:
    """Resolve the SQLite database path from environment or default."""
    return os.getenv("SQLITE_PATH", str(
        Path(__file__).parent.parent.parent / "data" / "intellinvest.db"
    ))


def ensure_tables(conn: sqlite3.Connection) -> None:
    """Create eval tables if they don't exist."""
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS eval_runs (
            id TEXT PRIMARY KEY,
            mode TEXT NOT NULL,
            status TEXT NOT NULL,
            dataset_version TEXT,
            total_cases INTEGER,
            passed_cases INTEGER,
            failed_cases INTEGER,
            total_eval_tokens INTEGER,
            total_ai_tokens INTEGER,
            duration_ms INTEGER,
            git_commit TEXT,
            git_branch TEXT,
            summary TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS eval_results (
            id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL,
            use_case TEXT NOT NULL,
            test_case_id TEXT NOT NULL,
            dimension TEXT NOT NULL,
            metric_name TEXT NOT NULL,
            score REAL NOT NULL,
            passed INTEGER NOT NULL,
            reason TEXT,
            prompt_id TEXT,
            prompt_version TEXT,
            ai_run_id TEXT,
            eval_tokens_used INTEGER,
            eval_latency_ms INTEGER,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS eval_results_run_id_idx ON eval_results(run_id);
        CREATE INDEX IF NOT EXISTS eval_results_dimension_idx ON eval_results(dimension);
        CREATE INDEX IF NOT EXISTS eval_runs_mode_idx ON eval_runs(mode);
    """)


class EvalDBWriter:
    """Writes evaluation results to SQLite."""

    def __init__(self, db_path: Optional[str] = None):
        self.db_path = db_path or get_db_path()
        self.conn: Optional[sqlite3.Connection] = None

    def connect(self) -> None:
        self.conn = sqlite3.connect(self.db_path)
        ensure_tables(self.conn)

    def close(self) -> None:
        if self.conn:
            self.conn.close()
            self.conn = None

    def __enter__(self):
        self.connect()
        return self

    def __exit__(self, *args):
        self.close()

    def write_run(self, summary: dict) -> str:
        """Write an eval_runs record. Returns the run_id."""
        assert self.conn is not None
        run_id = summary.get("run_id", f"eval-{uuid.uuid4().hex[:8]}")

        self.conn.execute(
            """INSERT INTO eval_runs
               (id, mode, status, dataset_version, total_cases, passed_cases, failed_cases,
                total_eval_tokens, total_ai_tokens, duration_ms, git_commit, git_branch, summary)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                run_id,
                summary.get("mode", "unknown"),
                "completed",
                summary.get("dataset_version", "v1"),
                summary.get("total", 0),
                summary.get("passed", 0),
                summary.get("failed", 0),
                summary.get("eval_tokens", 0),
                summary.get("tokens_used", 0),
                summary.get("duration_ms", 0),
                summary.get("git_commit"),
                summary.get("git_branch"),
                json.dumps(summary.get("dimensions", {}), ensure_ascii=False),
            ),
        )
        self.conn.commit()
        return run_id

    def write_results(self, results: list[dict]) -> int:
        """Write eval_results records. Returns count written."""
        assert self.conn is not None
        count = 0

        for r in results:
            for metric_name, metric_data in r.get("metrics", {}).items():
                self.conn.execute(
                    """INSERT INTO eval_results
                       (id, run_id, use_case, test_case_id, dimension, metric_name,
                        score, passed, reason, prompt_id, prompt_version, ai_run_id,
                        eval_tokens_used, eval_latency_ms)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        f"er-{uuid.uuid4().hex[:12]}",
                        r.get("run_id", "unknown"),
                        r.get("use_case", "chat.respond"),
                        r.get("test_case_id", "unknown"),
                        r.get("dimension", "unknown"),
                        metric_name,
                        metric_data.get("score", 0.0),
                        1 if metric_data.get("passed") else 0,
                        metric_data.get("reason", ""),
                        r.get("prompt_id"),
                        r.get("prompt_version"),
                        r.get("ai_run_id"),
                        metric_data.get("eval_tokens", 0),
                        metric_data.get("eval_latency_ms", 0),
                    ),
                )
                count += 1

        self.conn.commit()
        return count
