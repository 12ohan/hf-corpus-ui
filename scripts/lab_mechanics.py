"""Project M5 and M6 results without importing or running the experiments."""

from pathlib import Path

from lab_common import ledger_event, ledger_source, read_hashed, read_json, source


def _erratum(root: Path, event_id: str) -> list[dict]:
    event = ledger_event(root, event_id)
    if not event:
        return []
    return [ledger_source(root, event)]


def _vs_kda(cell: dict, variant: str) -> dict:
    # Use the paired statistic as recorded. Subtracting the already-rounded
    # variant means can give a different answer in the fifth decimal place.
    paired = cell["paired_vs_full_channel_kda"][variant]["val_bpb"]
    lo, hi = paired["ci95"]
    if (not lo <= paired["mean_diff"] <= hi or not 0 <= paired["perm_p_two_sided"] <= 1
            or not 0 < paired["n_seeds"] == cell["n_seeds"]):
        raise ValueError("Invalid M5 paired contrast")
    for key in (variant, "full_channel_kda"):
        result = cell["variants"][key]
        if not result["mean_val_bpb"] > 0 or len(result["per_seed"]) != cell["n_seeds"]:
            raise ValueError("Incomplete M5 results")
    return {
        "bpb": cell["variants"][variant]["mean_val_bpb"],
        "delta": paired["mean_diff"],
        "ci95": [lo, hi],
        "p": paired["perm_p_two_sided"],
    }


def memory(root: Path) -> dict:
    path = root / "iter11_recurrent_memory/recurrent_memory_results.json"
    receipt = read_json(path)
    sweep = receipt["stage43"]
    seeds = sweep["confirmatory_seeds"]
    rows = []
    for cell in sweep["confirmatory_cells"].values():
        kda = cell["variants"]["full_channel_kda"]
        if kda["d_h"] != 32:
            continue
        if cell["n_seeds"] != len(seeds):
            raise ValueError("Incomplete M5 seed set")
        rows.append({
            "width": kda["d_model"],
            "heads": kda["H"],
            "context": cell["seq_len"],
            "kda": kda["mean_val_bpb"],
            "scalar": _vs_kda(cell, "scalar_gdn"),
            "g2": _vs_kda(cell, "grouped_gdn_g2"),
        })
    geometries = [g for g in sweep["geometries"] if g["head_dim"] == 32]
    expected = {
        (geometry["d_model"], context["seq_len"])
        for geometry in geometries
        for context in sweep["contexts"]
    }
    if not rows or len(rows) != len(expected) or {(row["width"], row["context"]) for row in rows} != expected:
        raise ValueError("Incomplete M5 width sweep")
    docs = receipt["stage41"]["conditions"]["fixed_ffn_capacity"]["docscode_t256"]
    variant = docs["variants"]["full_channel_kda"]
    return {
        "source": source(path, receipt["built_at_utc"], "v1.0"),
        "notes": _erratum(root, "evt_v101_erratum_m5_docscode_t256_tie"),
        "head_dim": geometries[0]["head_dim"],
        "seeds": len(seeds),
        "reused": len(set(seeds).intersection(sweep["screening_seeds"])),
        "rows": sorted(rows, key=lambda row: (row["width"], row["context"])),
        "docs": {
            "head_dim": variant["d_h"],
            "context": docs["seq_len"],
            "kda": variant["mean_val_bpb"],
            "g4": _vs_kda(docs, "grouped_gdn_g4"),
        },
    }


_SCALING = "iter11_speculative_scaling/speculative_scaling_results.json"


def _decode(run: dict | None) -> dict | None:
    if run is None:
        return None
    if not (run["tok_s_total"] > 0 and run["mean_accepted_draft_tau"] >= 0 and run["achieved_speedup_total"] > 0):
        raise ValueError("Invalid M6 decoding metrics")
    return {
        "tok_s": run["tok_s_total"],
        "tau": run["mean_accepted_draft_tau"],
        "speedup": run["achieved_speedup_total"],
    }


def _model(name: str, model: dict) -> dict:
    dev = model["stage5_3_tree_verification_2x2"]
    sealed = model["sealed_final_eval"]
    # Do not borrow greedy flat timings from the separate distillation run.
    # Likewise sealed prompts have no legacy tree measurement.
    rows = []
    for cohort, data, flat in [("dev", dev, "flat_K5"), ("sealed", sealed, "best_chain")]:
        for method in ("fused", "legacy", "greedy"):
            greedy = method == "greedy"
            f = f"{flat}_fused_T00" if greedy else f"{flat}_{method}_T08"
            t = "tree_greedy_T00" if greedy else f"tree_{method}_T08"
            chain = data.get(f) if cohort == "dev" and greedy else data[f]
            tree = data.get(t) if cohort == "sealed" and method == "legacy" else data[t]
            settings = {(r["temperature"], len(r["per_prompt_tau"])) for r in (chain, tree) if r}
            if len(settings) != 1:
                raise ValueError("Inconsistent M6 decoding regime")
            temperature, prompts = settings.pop()
            if not prompts:
                raise ValueError("Missing M6 prompt data")
            rows.append({
                "cohort": cohort, "method": method, "temperature": temperature, "prompts": prompts,
                "k": chain["K"] if chain else None,
                "branches": tree["branch_factors"] if tree else None,
                "flat": _decode(chain), "tree": _decode(tree),
            })
    checks = model["three_way_verification"]["way1_mathematical_exactness"]
    return {
        "name": name, "rows": rows,
        "scalar_calls": model.get("tree_device_check", {}).get("local_scalar_dense_calls"),
        "fp32_kv": checks["fp32_tree_kv_cache_equivalence"]["passed"],
        "bf16_kv": checks["bf16_tree_kv_cache_equivalence"]["passed"],
    }


def _scaling(root: Path, path: Path) -> dict:
    receipt, digest = read_hashed(path)
    if receipt["schema_validation"]["passed"] is not True or not receipt["models"]:
        raise ValueError("M6 receipt did not pass validation")
    models = [_model(name, m) for name, m in sorted(receipt["models"].items())]
    web = receipt["split_metadata"].get("fineweb_docs_loaded")
    notes = _erratum(root, "evt_v101_erratum_m6_fineweb_zero_docs_and_tree_syncs")
    audit_path = root / "v102_resolution/m6_acceptance_audit.json"
    try:
        audit = read_json(audit_path)["v102"]
        matched = audit["sources"][f"corpus/layer3/{_SCALING}"] == digest and web == audit["train_web"]
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        matched = False
    resolved = bool(
        matched and web and receipt["mps_drift_check"]["ok"]
        and all(m["scalar_calls"] == 0 and m["fp32_kv"] for m in models)
    )
    if resolved:
        notes.append(source(audit_path, receipt["built_at_utc"], "v1.0.2 audit", clock="input_receipt"))
    status = "v1.0.2 resolved · training mix & sync" if resolved else "contested"
    return {
        "source": source(path, receipt["built_at_utc"], status),
        "notes": notes, "models": models, "fineweb_docs": web, "resolved": resolved,
    }


def scaling(root: Path) -> dict:
    try:
        return _scaling(root, root / _SCALING)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        # Only use a full archived result. In-progress partial_*.json files
        # can describe different models, training splits and prompt sets.
        return _scaling(root, root / "_archive_v100_dec06" / _SCALING)
