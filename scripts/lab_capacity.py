"""Project M4 receipts without mixing the masked and unmasked runs."""
from pathlib import Path

from lab_common import ledger_event, ledger_source, read_hashed, read_json, source


DIRECTORY = "iter11_capacity_trajectories"
PYTHIA = "pythia_4level_trajectories.json"
MASK_AUDIT = "v102_resolution/m4_masked_audit.json"
CORRELATION = "l2_act_vs_l3_cal_kl"
ERRATUM = "evt_v101_erratum_m4_expanded_audit_zamba2_pythia"


def _step(step: dict, checked: dict) -> dict:
    pooled = step["cross_level_correlations"][CORRELATION]["spearman_rho"]
    within = step.get("within_layer_correlations", {}).get(CORRELATION, {})
    # The original receipt had only pooled ρ. Never substitute a later run's
    # layer estimates. A digest-matched reanalysis can supply the missing ρ.
    result = {
        "step": int(step["revision"].removeprefix("step")),
        "heads": step["n_total_heads"],
        "layers": step["n_layers"],
        "k": step["level4_summary"]["k_selected"],
        "weight_rank": step["level1_summary"]["mean_wo_erank_ratio"],
        "activation_rank": step["level2_summary"]["mean_act_erank_ratio"],
        "calibration_kl": step["level3_summary"]["mean_cal_kl"],
        "induction_delta_bpb": step["level4_summary"]["top_k_causal_kl_delta_bpb"]["induction"],
        "pooled": pooled,
        "within": within.get("mean_within_layer_spearman_rho", checked.get("within_layer_mean")),
        "conditional_p": checked.get("conditional_p_two_sided"),
    }
    for key in ("weight_rank", "activation_rank", "calibration_kl", "induction_delta_bpb", "pooled"):
        if type(result[key]) not in (int, float):
            raise ValueError("Missing Pythia measurement")
    if abs(pooled) > 1 or (result["within"] is not None and abs(result["within"]) > 1):
        raise ValueError("Invalid Pythia correlation")
    return result


def _trajectory(root: Path, path: Path, audit: dict) -> dict:
    raw, digest = read_hashed(path)
    masked = bool(raw["primary_trajectory"].get("calibration_mask"))
    checked = audit.get("v102" if masked else "dec06", {})
    if not isinstance(checked, dict) or not isinstance(checked.get("sources"), dict) or digest not in checked["sources"].values():
        checked = {}
    models = []
    for key in ("primary_trajectory", "cross_trajectory_replication"):
        model = raw[key]
        steps = model["steps"]
        mask = model.get("calibration_mask")
        if (not steps or [s["revision"] for s in steps] != model["revisions"]
                or bool(mask) != masked):
            raise ValueError("Incomplete Pythia trajectory")
        audit_steps = checked.get(model["repo_id"], {}).get("steps", {})
        models.append({
            "repo_id": model["repo_id"],
            "mask": mask,
            "steps": [_step(s, audit_steps.get(s["revision"], {})) for s in steps],
        })
    if masked:
        passed = raw["mps_drift_guard"]["ok"] and raw["split_isolation"]["strict_disjoint"]
        status = "v1.0.2 resolved" if passed else "contested"
    else:
        status = "v1.0"
    sources = [source(path, raw["built_at_utc"], status)]
    if checked:
        sources.append(source(root / MASK_AUDIT, raw["built_at_utc"], "v1.0.2 reanalysis", clock="input_receipt"))
    return {"masked": masked, "models": models, "sources": sources}


def _trajectories(root: Path) -> list:
    try:
        audit = read_json(root / MASK_AUDIT)
    except (OSError, ValueError):
        audit = {}
    archive_path = root / "_archive_v100_dec06" / DIRECTORY / PYTHIA
    try:
        latest = _trajectory(root, root / DIRECTORY / PYTHIA, audit)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        # Do not mix records from the old and new runs if a refresh is incomplete.
        return [_trajectory(root, archive_path, audit)]
    runs = [latest]
    if latest["masked"]:
        try:
            archive = _trajectory(root, archive_path, audit)
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            return runs
        if not archive["masked"]:
            runs.append(archive)
    return runs


def _zamba(path: Path) -> dict:
    data = read_json(path)
    zamba = data["trajectories"]["Zyphra/Zamba2-1.2B"]
    branches = []
    for name in ("main", "phase1"):
        branch = zamba["branches"][name]
        if branch["status"] != "ok":
            continue
        spectrum = branch["a_log_decay_spectrum"]
        branches.append({
            "name": name,
            "count": spectrum["count"],
            "formula": spectrum.get("formula") if spectrum.get("includes_dt_bias") else None,
            "median": spectrum["half_life_tokens_p50"],
            "unscaled_median": branch.get("a_log_unscaled_delta1_spectrum", {}).get("half_life_tokens_p50"),
            "fractions": [
                spectrum["frac_fast_lt_16tok"],
                spectrum["frac_medium_16_to_256tok"],
                spectrum["frac_slow_gt_256tok"],
            ],
        })
    corrected = branches and all(b["formula"] for b in branches)
    status = "v1.0.2 resolved" if corrected else "v1.0.1 erratum"
    return {"branches": branches, "source": source(path, data["built_at_utc"], status)}


def _locks(path: Path) -> dict:
    audit = read_json(path)
    strata = audit["stratum_summaries_wilson95"]
    rows = []
    for key, results in (
        ("targeted_new_all", "targeted_results"),
        ("new_stratified_random_controls_all", "control_results"),
    ):
        group = strata[key]
        matched = [r for r in audit[results] if r.get("status") == "ok"]
        count = group["confirmed_lock_or_symmetry_collapse"]
        if len(matched) != count["n"] or len(audit[results]) != group["n_attempted"]:
            raise ValueError("Inconsistent checkpoint counts in M4 audit")
        rows.append({
            "attempted": group["n_attempted"],
            "audited": count["n"],
            "confirmed": count["k"],
            "with_semantics": sum(r.get("has_static_semantics") is True for r in matched),
        })
    # The new target matcher alone does not restore the static evidence needed
    # to infer a mathematical lock. Do not present the Wilson CI as a bound.
    status = "contested" if any(r["with_semantics"] < r["audited"] for r in rows) else "v1.0"
    return {"rows": rows, "source": source(path, audit["built_at_utc"], status)}


def capacity(root: Path) -> dict:
    folder = root / DIRECTORY
    event = ledger_event(root, ERRATUM)
    return {
        "trajectories": _trajectories(root),
        "zamba": _zamba(folder / "passive_training_trajectories.json"),
        "audit": _locks(folder / "expanded_capacity_audit.json"),
        "erratum": ledger_source(root, event) if event else None,
    }
