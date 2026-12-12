"""Compact projections of immutable Chladni runs and directed Blind 11 queries."""

from collections import Counter
from pathlib import Path

from lab_common import ledger_event, ledger_source, read_json, source


STAGES = ("candidate_generation", "representation", "hubness", "ranking", "display_budget")
RUN_ERRATUM = "evt_v101_erratum_m3_yarlabs_u6u7_lorentz"
BLIND_ERRATUM = "evt_v101_erratum_blind11_hubness_lineage_mislabel"
AUDIO_ERRATUM = "evt_v101_erratum_blind11_inflect_kokoro_mislabel"


def _run(path: Path) -> dict:
    manifest = read_json(path)
    inspection_path = path.with_name("inspection.json")
    inspection = read_json(inspection_path)
    run_id = manifest["run_id"]
    items = manifest["items_excited"]
    scope = manifest["scope"]
    if (path.parent.name != run_id or inspection["run_id"] != run_id
            or inspection["total_items_in_pool"] != items or inspection["scope"] != scope
            or not manifest["modes"] or items <= 0):
        raise ValueError("Inconsistent Chladni run")

    graph = manifest.get("neighbor_graph", {})
    modes = []
    for mode in manifest["modes"]:
        counts = manifest["status_counts_by_mode"][mode]
        if sum(counts.values()) != items or min(counts.values()) < 0:
            raise ValueError("Incomplete Chladni mode")
        modes.append({
            "name": mode,
            "niches": manifest["niches_by_mode"][mode],
            "mutual_pairs": graph["stats_by_mode"][mode]["mutual_pairs"] if graph.get("emitted") else None,
            **counts,
        })

    # Earlier inspections could silently fill the resonant sample with
    # non-resonant exemplars. Never interpret this sample as a population count.
    checked = "resonant_fallback_used" in inspection
    legacy = not checked and scope in {"robotics_rl", "science_bio_other", "audio_speech", "vision_diffusion"}
    status = "v1.0.2 resolved" if checked and run_id.startswith("v102_") else (
        "v1.0.1 erratum · contested" if legacy else "v1.0"
    )
    at = manifest["created_at_utc"]
    return {
        "run_id": run_id, "name": manifest["experiment_name"], "scope": scope,
        "representatives_only": manifest["population"]["representatives_only"],
        "reference_mode": manifest["reference_mode"], "items": items,
        "lineages": manifest["lineages_excited"], "modes": modes,
        "mechanism_resonators": manifest["transition_role_counts"].get("mechanism_resonator"),
        "full_mode_outliers": manifest["full_mode_outliers"],
        "resonant_niches": inspection["counts"]["resonant_niches"] if checked else None,
        "fallback_niches": inspection["counts"]["fallback_non_resonant_niches"] if checked else None,
        "legacy_scope": legacy,
        "sources": [source(path, at, status), source(inspection_path, at, status, clock="run_created")],
    }


def chladni(root: Path) -> dict:
    runs = []
    incomplete = []
    for path in sorted((root / "experiments").glob("*/manifest.json")):
        try:
            runs.append(_run(path))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            incomplete.append(path.parent.name)
    if not runs:
        raise ValueError("No complete Chladni runs")
    runs.sort(key=lambda run: run["sources"][0]["timestamp"], reverse=True)
    event = ledger_event(root, RUN_ERRATUM)
    return {
        "runs": runs, "incomplete": incomplete,
        "erratum": ledger_source(root, event) if event else None,
    }


def _recall(rows: list[dict]) -> dict:
    return {"hits": sum(q["status"] == "hit_at_budget" for q in rows), "total": len(rows)}


def diagnostics(root: Path) -> dict:
    path = root / "iter11_failure_diag_blind11.json"
    atlas_path = root / "atlas_union_eval.json"
    diag = read_json(path)
    atlas = read_json(atlas_path)
    budget = diag["budget_k"]
    cohort, = diag["cohorts"]
    table = atlas["evaluation_by_observation_role"][cohort]["equal_budget_directional_scope_aware"]
    union = table[str(budget)]["union_full_scale_by_order"]["interleaved_by_rank"]
    rows = diag["directed_query_diagnoses"]
    overall = _recall(rows)
    misses = [q for q in rows if q["status"] == "miss_at_budget"]
    counts = Counter(q["primary_failure_stage"] for q in misses)
    if (len(rows) != diag["directed_should_link_total"] or len(rows) != union["should_link_directed_queries"]
            or overall["hits"] != diag["directed_should_link_hits"]
            or len(misses) != diag["directed_should_link_misses"] or len(misses) + overall["hits"] != len(rows)
            or diag["directed_hit_rate"] != union["should_link_recall_directional_micro"]
            or set(diag["failure_stage_counts"]) != set(STAGES)
            or counts != Counter(diag["failure_stage_counts"])):
        raise ValueError("Directed Blind 11 counts disagree")

    # In the sealed cohort, the xform observations are declared parent/child
    # checkpoint derivatives, even when published under different Hub owners.
    same = []
    parents = []
    cross = []
    for q in rows:
        author = q["query_repo"].split("/")[0]
        if author == q["target_repo"].split("/")[0]:
            same.append(q)
        elif q["obs_id"].startswith("iter11_xform_"):
            parents.append(q)
        else:
            cross.append(q)
    audio = [q for q in rows if q["obs_id"].startswith("iter11_audio_")]
    event = ledger_event(root, BLIND_ERRATUM)
    label = ledger_event(root, AUDIO_ERRATUM)
    sources = [
        source(path, diag["built_at_utc"], "v1.0"),
        source(atlas_path, atlas["built_at_utc"], "v1.0"),
    ]
    if event:
        sources.append(ledger_source(root, event, "v1.0.1 erratum · contested"))
    if label and label["new_verification_status"] == "refuted":
        sources.append(ledger_source(root, label, "v1.0.1 erratum · refuted"))
    return {
        "budget": budget, "overall": overall, "same_author": _recall(same),
        "declared_parent": _recall(parents), "lineage": _recall(same + parents),
        "cross_lab": _recall(cross), "audio": _recall(audio),
        "elevated_hubness": diag["query_hubness_rT_summary"]["elevated_hubness_queries"],
        "stages": [{
            "stage": stage,
            "count": diag["failure_stage_counts"][stage],
            "queries": [{"from": q["query_repo"], "to": q["target_repo"], "obs_id": q["obs_id"]}
                        for q in misses if q["primary_failure_stage"] == stage],
        } for stage in STAGES],
        "refuted": label["target_obs_id"] if label and label["new_verification_status"] == "refuted" else None,
        "sources": sources,
    }
