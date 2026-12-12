#!/usr/bin/env python3
"""Build the two static View 7 files, using only completed Layer 3 receipts."""

import argparse
import json
from pathlib import Path
import sys
import tempfile

from lab_capacity import capacity
from lab_chladni import chladni, diagnostics
from lab_common import ledger_event, ledger_source, read_hashed, read_json, source
from lab_mechanics import memory, scaling


PROJECT = Path(__file__).resolve().parents[1]
CORPUS = PROJECT.parent / "hf-corpus"
LAYER3 = CORPUS / "corpus/layer3"
OUTPUT = PROJECT / "public/data"
VERSION = 1
STAGE63 = "iter11_multistream_transport/stage63_precision_stress_results.json"
ERRATUM = "evt_v101_erratum_m7_bf16_mps_sdpa_bug"
MODES = ("fp32", "bf16_autocast", "bf16_weights")
MODELS = ("gated_identity_row_softmax", "row_softmax_T0", "bvn_soft_perm_T0", "std_res_matched_params")


def precision(root: Path) -> dict:
    path = root / STAGE63
    receipt, digest = read_hashed(path)
    if receipt["stage"] != "stage63":
        raise ValueError("Wrong precision stage")
    block = receipt["L36_precision"]
    by_mode = block["by_precision"]
    seeds = by_mode["fp32"]["seeds"]
    if not seeds or len(set(seeds)) != len(seeds):
        raise ValueError("Missing or duplicate precision seeds")

    rows = []
    warnings = []
    for mode in MODES:
        group = by_mode[mode]
        # The older run also ranked unconstrained_Hres.
        ranking = [r for r in group["ranking_by_val_bpb"] if r["model_name"] in MODELS]
        if (group["seeds"] != seeds or group["n_seeds"] != len(seeds)
                or sorted(r["model_name"] for r in ranking) != sorted(MODELS)):
            raise ValueError("Incomplete precision cohort")
        for score in ranking:
            model = score["model_name"]
            mean, std = score["mean_val_bpb"], score["std_val_bpb"]
            if not (mean > 0 and std >= 0) or score["n_diverged"]:
                raise ValueError("Invalid precision result")
            original = group["models"][model]
            if (original["task"]["mean_val_bpb"] != mean or original["task"]["std_val_bpb"] != std
                    or [trial["seed"] for trial in original["per_seed"]] != seeds
                    or any(trial["precision_mode"] != mode or trial["diverged"] for trial in original["per_seed"])):
                raise ValueError("Inconsistent precision trial records")
            row = {"model": model, "mode": mode, "mean_val_bpb": mean, "std_val_bpb": std}
            if mode != "fp32":
                # Paired seed differences can differ from subtracting rounded means.
                delta = block["precision_deltas"][f"{mode}_minus_fp32"][model]
                if (delta["n_seeds"] != len(seeds) or len(delta["ci95"]) != 2
                        or not delta["ci95"][0] <= delta["mean_diff"] <= delta["ci95"][1]
                        or not 0 <= delta["perm_p_two_sided"] <= 1):
                    raise ValueError("Incomplete paired comparison")
                row.update(delta_bpb=delta["mean_diff"], ci95=delta["ci95"], p=delta["perm_p_two_sided"])
            rows.append(row)
        check = receipt.get("mps_drift_checks", {}).get(f"L36_{mode}", {}).get("drift_check")
        if check and not check["within_threshold"]:
            warnings.append({"mode": mode, "drift": check["rel_drift"], "limit": check["max_rel_drift"]})

    # The v1.0 and v1.0.2 stage files have the same schema_version. A copied
    # timestamp or the existence of a newer ledger alone cannot validate a rerun.
    audit_path = root / "v102_resolution/m7_precision_audit.json"
    try:
        audit = read_json(audit_path)
    except (OSError, ValueError):
        audit = {}
    resolved = (
        isinstance(audit.get("input_sha256"), dict)
        and audit["input_sha256"].get(f"corpus/layer3/{STAGE63}") == digest
        and audit.get("fresh_seeds") == seeds
        and receipt["survivor_selection"].get("precision_seeds") == seeds
    )
    status = "v1.0.2 resolved" if resolved else "v1.0.1 erratum · contested"
    sources = [source(path, receipt["generated_at_utc"], status)]
    if resolved:
        sources.append(source(audit_path, receipt["generated_at_utc"], "v1.0.2 audit", clock="input_receipt"))
    event = ledger_event(root, ERRATUM)
    if event:
        sources.append(ledger_source(root, event))
    return {
        "sources": sources, "resolved": resolved, "seeds": seeds, "rows": rows,
        "drift_warnings": warnings, "sha256": digest,
        "shared_seeds": audit.get("shared_with_dec06", []) if resolved else [],
        "erratum": {"event_id": event["event_id"], "target": event["target_obs_id"],
                    "reason": event["reason"]} if event else None,
    }


def _panel(root: Path, extract) -> dict:
    # Preserve the rest of the workbench during an incomplete publish. Do not
    # serialize exception messages (which can contain absolute local paths).
    try:
        return extract(root)
    except (OSError, KeyError, IndexError, TypeError, ValueError, AttributeError, ZeroDivisionError) as exc:
        print(f"{extract.__name__}: no complete receipt ({exc})", file=sys.stderr)
        return {"unavailable": True, "status": "contested"}


def snapshots(root: Path) -> dict[str, bytes]:
    if not root.is_dir():
        raise FileNotFoundError(root)
    files = {
        "lab_experiments.json": {
            "schema_version": VERSION,
            "m7": _panel(root, precision),
            "m4": _panel(root, capacity),
            "m5": _panel(root, memory),
            "m6": _panel(root, scaling),
            "diagnostics": _panel(root, diagnostics),
        },
        "chladni_summary.json": {"schema_version": VERSION, **_panel(root, chladni)},
    }
    encoded = {
        name: (json.dumps(data, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(",", ":")) + "\n").encode()
        for name, data in files.items()
    }
    if sum(map(len, encoded.values())) >= 500_000:
        raise ValueError("Combined workbench exports must stay below 500 KB")
    return encoded


def export(root: Path = LAYER3, output: Path = OUTPUT, *, check: bool = False) -> bool:
    """Read first, then replace only the two UI files. --check never writes."""
    output = output.resolve()
    if output.is_relative_to(CORPUS.resolve()) or output.is_relative_to(root.resolve()):
        raise ValueError("Cannot export into the source corpus")
    files = snapshots(root)
    if not check:
        output.mkdir(parents=True, exist_ok=True)
    current = True
    for name, payload in files.items():
        dest = output / name
        if dest.is_symlink():
            raise ValueError(f"Refusing a symlink output: {name}")
        print(f"{name}  {len(payload):,} bytes")
        if dest.is_file() and dest.read_bytes() == payload:
            continue
        if check:
            print(f"{name} is missing or stale", file=sys.stderr)
            current = False
            continue
        with tempfile.NamedTemporaryFile(dir=output, delete=False) as handle:
            tmp = Path(handle.name)
            try:
                handle.write(payload)
                handle.flush()
                tmp.chmod(0o644)
                tmp.replace(dest)
            finally:
                tmp.unlink(missing_ok=True)
    return current


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="compare exports without writing")
    sys.exit(0 if export(check=parser.parse_args().check) else 1)
