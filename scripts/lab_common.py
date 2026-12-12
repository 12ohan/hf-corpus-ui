"""Read-only helpers for the Layer 3 receipts. No corpus code is imported."""

from datetime import datetime
import hashlib
import json
import math
from pathlib import Path


def _finite(value: str) -> float:
    result = float(value)
    if not math.isfinite(result):
        raise ValueError(f"Non-finite JSON value: {value}")
    return result


def _read_bytes(path: Path) -> bytes:
    """Reject a concurrent in-place edit or atomic replacement."""
    before = path.stat()
    raw = path.read_bytes()
    after = path.stat()
    if (before.st_ino != after.st_ino or before.st_mtime_ns != after.st_mtime_ns
            or not before.st_size == after.st_size == len(raw)):
        raise ValueError(f"Receipt changed during read: {path.name}")
    return raw


def _object(raw: bytes) -> dict:
    data = json.loads(raw, parse_constant=_finite, parse_float=_finite)
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object")
    return data


def read_json(path: Path) -> dict:
    return _object(_read_bytes(path))


def read_hashed(path: Path) -> tuple[dict, str]:
    raw = _read_bytes(path)
    return _object(raw), hashlib.sha256(raw).hexdigest()


def ledger_event(root: Path, event_id: str) -> dict | None:
    """Use only a complete, stable ledger. Never infer errata from a partial line."""
    try:
        rows = [_object(line) for line in _read_bytes(root / "observations.jsonl").splitlines() if line.strip()]
    except (OSError, ValueError):
        return None
    return next((row for row in rows if row.get("event_id") == event_id
                 and row.get("created_at_utc") and row.get("target_obs_id")), None)


def ledger_source(root: Path, event: dict, status: str = "v1.0.1 erratum") -> dict:
    return {
        **source(root / "observations.jsonl", event["created_at_utc"], status),
        "event_id": event["event_id"],
        "target": event["target_obs_id"],
    }


def source(path: Path, timestamp: str, status: str, *, clock: str | None = None) -> dict:
    # Undated audits use the associated input receipt's clock, explicitly
    # labelled. A file copy or checkout can change mtime without changing data.
    if not timestamp or not datetime.fromisoformat(timestamp.replace("Z", "+00:00")).tzinfo:
        raise ValueError("Missing or ambiguous receipt timestamp")
    root = next((p for p in path.parents if p.name == "layer3"), path.parent)
    record = {"path": f"corpus/layer3/{path.relative_to(root).as_posix()}", "status": status, "timestamp": timestamp}
    if clock:
        record["timestamp_kind"] = clock
    return record
