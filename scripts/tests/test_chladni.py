"""Check the published projections and compare with receipts when present."""

from pathlib import Path

import pytest

from lab_chladni import STAGES, chladni, diagnostics
from lab_common import read_json


UI = Path(__file__).resolve().parents[2]
DATA = UI / "public/data"
ROOT = UI.parent / "hf-corpus/corpus/layer3"
needs_receipts = pytest.mark.skipif(not ROOT.is_dir(), reason="Requires read-only Layer 3 receipts")


def test_run_metadata_counts_and_versions():
    data = read_json(DATA / "chladni_summary.json")
    runs = data["runs"]
    assert len({r["run_id"] for r in runs}) == len(runs) > 0
    assert [r["sources"][0]["timestamp"] for r in runs] == sorted(
        (r["sources"][0]["timestamp"] for r in runs), reverse=True
    )
    for run in runs:
        assert run["sources"][0]["path"] == f"corpus/layer3/experiments/{run['run_id']}/manifest.json"
        assert run["modes"] and run["scope"] and run["items"] >= run["lineages"]
        if run["legacy_scope"]:
            assert "contested" in run["sources"][0]["status"]
            assert run["resonant_niches"] is None
        for mode in run["modes"]:
            assert sum(mode[k] for k in (
                "clustered", "isolated", "unclustered_connected", "insufficient_evidence", "not_evaluated"
            )) == run["items"]
            assert mode["niches"] >= 0
            assert mode["mutual_pairs"] is None or mode["mutual_pairs"] >= 0


@needs_receipts
def test_run_graph_counts_and_corrected_inspections():
    data = chladni(ROOT)
    assert len(data["runs"]) + len(data["incomplete"]) == len(list((ROOT / "experiments").glob("*/manifest.json")))
    for run in data["runs"]:
        folder = ROOT / "experiments" / run["run_id"]
        manifest = read_json(folder / "manifest.json")
        graph = manifest.get("neighbor_graph", {})
        assert run["mechanism_resonators"] == manifest["transition_role_counts"].get("mechanism_resonator")
        for mode in run["modes"]:
            stat = graph.get("stats_by_mode", {}).get(mode["name"], {})
            assert mode["mutual_pairs"] == stat.get("mutual_pairs")
            assert mode["niches"] == manifest["niches_by_mode"][mode["name"]]
            assert mode["isolated"] == manifest["status_counts_by_mode"][mode["name"]]["isolated"]
        if run["resonant_niches"] is not None:
            inspection = read_json(folder / "inspection.json")
            assert run["resonant_niches"] == len(inspection["resonant_niches"])
            assert run["fallback_niches"] == len(inspection["fallback_non_resonant_niches"])


def test_directed_queries_reconcile_and_audio_is_a_subgroup():
    data = read_json(DATA / "lab_experiments.json")["diagnostics"]
    assert [s["stage"] for s in data["stages"]] == list(STAGES)
    assert all(s["count"] == len(s["queries"]) for s in data["stages"])
    assert sum(s["count"] for s in data["stages"]) == data["overall"]["total"] - data["overall"]["hits"]
    for stat in ("hits", "total"):
        assert data["lineage"][stat] == data["same_author"][stat] + data["declared_parent"][stat]
        assert data["overall"][stat] == data["lineage"][stat] + data["cross_lab"][stat]
    assert data["cross_lab"] == {"hits": 4, "total": 12}
    assert data["audio"] == {"hits": 0, "total": 6}
    assert any(q["obs_id"] == data["refuted"] for s in data["stages"] for q in s["queries"])


@needs_receipts
def test_directional_union_and_diagnoses_agree():
    projected = diagnostics(ROOT)
    original = read_json(ROOT / "iter11_failure_diag_blind11.json")
    assert {s["stage"]: s["count"] for s in projected["stages"]} == original["failure_stage_counts"]
    assert projected["overall"]["hits"] == original["directed_should_link_hits"]
    assert projected["overall"]["total"] == original["directed_should_link_total"]
    assert projected["budget"] == original["budget_k"]
