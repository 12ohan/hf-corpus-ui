"""Portable schema checks plus live, read-only verification when Layer 3 is present."""

from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest

import export_lab_data as lab
from lab_common import read_json


LIVE = pytest.mark.skipif(not lab.LAYER3.is_dir(), reason="Requires sibling Layer 3 receipts")
FILES = ("lab_experiments.json", "chladni_summary.json")
AUDIT = "v102_resolution/m7_precision_audit.json"


def _check_sources(node):
    if isinstance(node, list):
        for item in node:
            _check_sources(item)
    elif isinstance(node, dict):
        if "path" in node:
            path = Path(node["path"])
            assert path.parts[:2] == ("corpus", "layer3") and ".." not in path.parts
            assert path.suffix in (".json", ".jsonl")
            assert node["status"]
            assert datetime.fromisoformat(node["timestamp"].replace("Z", "+00:00")).tzinfo
            assert node.get("timestamp_kind") in (None, "run_created", "input_receipt")
        for value in node.values():
            _check_sources(value)


def test_published_schema_size_and_finiteness():
    paths = [lab.OUTPUT / name for name in FILES]
    assert sum(p.stat().st_size for p in paths) < 500_000
    experiments, summary = (read_json(path) for path in paths)
    for document in (experiments, summary):
        assert document["schema_version"] == 1
        assert "/Users/" not in json.dumps(document, allow_nan=False)
        _check_sources(document)
    assert set(experiments) == {"schema_version", "m7", "m4", "m5", "m6", "diagnostics"}
    assert summary["runs"]
    assert experiments["m4"]["trajectories"] and experiments["m4"]["zamba"]["branches"]
    assert experiments["m5"]["rows"] and experiments["m6"]["models"]
    assert len(experiments["diagnostics"]["stages"]) == 5
    m7 = experiments["m7"]
    assert m7["resolved"] and m7["sources"][0]["status"] == "v1.0.2 resolved"
    assert m7["erratum"]["event_id"] == lab.ERRATUM
    scores = {(r["model"], r["mode"]): r for r in m7["rows"]}
    assert len(scores) == len(m7["rows"]) == 12
    gated = "gated_identity_row_softmax"
    assert scores[gated, "fp32"]["mean_val_bpb"] == 2.92942
    assert scores[gated, "bf16_autocast"]["mean_val_bpb"] == 2.93431
    assert scores[gated, "bf16_autocast"]["delta_bpb"] == 0.00489


@LIVE
def test_precision_matches_primary_and_paired_statistics():
    raw = read_json(lab.LAYER3 / lab.STAGE63)
    p = lab.precision(lab.LAYER3)
    assert p["sources"][0]["timestamp"] == raw["generated_at_utc"]
    assert p["sha256"] == hashlib.sha256((lab.LAYER3 / lab.STAGE63).read_bytes()).hexdigest()
    block = raw["L36_precision"]
    for mode in lab.MODES:
        group = block["by_precision"][mode]
        assert group["seeds"] == p["seeds"]
        projected = {r["model"]: r for r in p["rows"] if r["mode"] == mode}
        assert set(projected) == set(lab.MODELS)
        for model, row in projected.items():
            original = next(r for r in group["ranking_by_val_bpb"] if r["model_name"] == model)
            assert row["mean_val_bpb"] == original["mean_val_bpb"]
            assert row["std_val_bpb"] == original["std_val_bpb"]
            if mode != "fp32":
                paired = block["precision_deltas"][mode + "_minus_fp32"][model]
                assert row["delta_bpb"] == paired["mean_diff"]
                assert row["ci95"] == paired["ci95"]
                assert row["p"] == paired["perm_p_two_sided"]


@LIVE
def test_archive_or_mismatched_audit_cannot_claim_resolution(tmp_path):
    archive = lab.LAYER3 / "_archive_v100_dec06"
    if (archive / lab.STAGE63).is_file():
        old = lab.precision(archive)
        assert len(old["rows"]) == 12 and not old["resolved"]
        assert "contested" in old["sources"][0]["status"]
    root = tmp_path / "layer3"
    for name in (lab.STAGE63, AUDIT):
        target = root / name
        target.parent.mkdir(parents=True)
        target.write_bytes((lab.LAYER3 / name).read_bytes())
    expected = lab.precision(root)
    os.utime(root / AUDIT, (0, 0))
    assert lab.precision(root) == expected
    # Whitespace changes only the input digest, leaving the same valid JSON.
    (root / lab.STAGE63).write_bytes((root / lab.STAGE63).read_bytes() + b" ")
    assert not lab.precision(root)["resolved"]
    (root / AUDIT).write_text('{"input_sha256":null}')
    assert not lab.precision(root)["resolved"]


@pytest.mark.parametrize("token", ["NaN", "Infinity", "-Infinity", "1e5000"])
def test_nonfinite_and_overflow_rejected(tmp_path, token):
    path = tmp_path / "receipt.json"
    path.write_text('{"value":' + token + '}')
    with pytest.raises(ValueError, match="Non-finite"):
        read_json(path)


def test_contested_when_incomplete_and_no_output_inside_source(tmp_path):
    root = tmp_path / "layer3"
    interrupted = root / lab.STAGE63
    interrupted.parent.mkdir(parents=True)
    interrupted.write_bytes(b'{"L36_precision":')
    alias = tmp_path / "alias"
    alias.symlink_to(root, target_is_directory=True)
    for output in (root, root / "new", alias / "new"):
        with pytest.raises(ValueError, match="source corpus"):
            lab.export(root, output)
    files = lab.snapshots(root)
    assert json.loads(files["lab_experiments.json"])["m7"] == {"status": "contested", "unavailable": True}
    assert not (root / "new").exists()


def test_detect_replacement_during_read(tmp_path, monkeypatch):
    path = tmp_path / "receipt.json"
    path.write_text("{}")
    original = Path.read_bytes

    def replace_after_read(p):
        data = original(p)
        if p == path:
            p.write_text('{"changed":true}')
        return data

    monkeypatch.setattr(Path, "read_bytes", replace_after_read)
    with pytest.raises(ValueError, match="changed during read"):
        read_json(path)


@LIVE
def test_deterministic_export_never_writes_to_corpus(tmp_path):
    # Install the audit hook in a child so it is scoped to the exporter. Deny
    # mutation before the syscall, including temporary files and renames.
    script = r"""
import os, sys
from pathlib import Path
import export_lab_data as lab

output = Path(sys.argv[1]).resolve()
opened = set()

def guard(event, args):
    if event == "open":
        path, _, flags = args
        if not isinstance(path, (str, bytes)):
            return
        path = Path(os.fsdecode(path)).resolve()
        if flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND):
            assert path.is_relative_to(output), (event, path)
        elif path.is_relative_to(lab.CORPUS):
            assert path.suffix in (".json", ".jsonl"), path
            opened.add(path)
    elif event in {"os.mkdir", "os.remove", "os.rmdir", "os.rename", "os.chmod", "os.chown",
                   "os.link", "os.symlink", "os.utime", "os.truncate"}:
        for arg in args[:2] if event in {"os.rename", "os.link", "os.symlink"} else args[:1]:
            if isinstance(arg, (str, bytes)):
                assert Path(os.fsdecode(arg)).resolve().is_relative_to(output), (event, arg)

sys.addaudithook(guard)
assert lab.export(output=output)
assert lab.LAYER3 / lab.STAGE63 in opened
assert lab.export(output=output, check=True)
"""
    subprocess.run([sys.executable, "-B", "-c", script, str(tmp_path)], check=True, cwd=lab.PROJECT / "scripts")
    assert sorted(p.name for p in tmp_path.iterdir()) == sorted(FILES)
    for name in FILES:
        assert (tmp_path / name).read_bytes() == (lab.OUTPUT / name).read_bytes()
