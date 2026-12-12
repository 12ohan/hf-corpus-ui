"""Verify the M4 projection against the raw receipts when checked out."""
from pathlib import Path

import pytest

from lab_capacity import CORRELATION, DIRECTORY, MASK_AUDIT, PYTHIA, _trajectory, capacity
from lab_common import read_hashed, read_json


ROOT = Path(__file__).resolve().parents[3] / "hf-corpus/corpus/layer3"
ORIGINAL = ROOT / "_archive_v100_dec06"
pytestmark = pytest.mark.skipif(not (ROOT / DIRECTORY).exists(), reason="Requires the read-only Layer 3 receipts")


def test_four_levels_keep_model_and_step_identity():
    projected = capacity(ROOT)
    raw = read_json(ROOT / DIRECTORY / PYTHIA)
    models = projected["trajectories"][0]["models"]
    for model, key in zip(models, ("primary_trajectory", "cross_trajectory_replication"), strict=True):
        original = raw[key]
        assert model["repo_id"] == original["repo_id"]
        for point, step in zip(model["steps"], original["steps"], strict=True):
            assert f"step{point['step']}" == step["revision"]
            assert point["weight_rank"] == step["level1_summary"]["mean_wo_erank_ratio"]
            assert point["activation_rank"] == step["level2_summary"]["mean_act_erank_ratio"]
            assert point["calibration_kl"] == step["level3_summary"]["mean_cal_kl"]
            assert point["induction_delta_bpb"] == step["level4_summary"]["top_k_causal_kl_delta_bpb"]["induction"]
            assert point["pooled"] == step["cross_level_correlations"][CORRELATION]["spearman_rho"]
            if model["mask"]:
                assert point["within"] == step["within_layer_correlations"][CORRELATION]["mean_within_layer_spearman_rho"]


def test_original_sign_flip_requires_a_matching_audit():
    path = ORIGINAL / DIRECTORY / PYTHIA
    if not path.is_file() or not (ROOT / MASK_AUDIT).is_file():
        pytest.skip("Requires the archived run and independent reanalysis")
    audit = read_json(ROOT / MASK_AUDIT)
    archived = _trajectory(ROOT, path, audit)
    assert not archived["masked"]
    for model in archived["models"]:
        last = model["steps"][-1]
        assert last["pooled"] > 0 > last["within"]
        assert last["within"] == audit["dec06"][model["repo_id"]]["steps"][f"step{last['step']}"]["within_layer_mean"]
    # A concurrently replaced receipt cannot inherit another run's estimate.
    audit["dec06"]["sources"] = audit["v102"]["sources"]
    unmatched = _trajectory(ROOT, path, audit)
    assert all(s["within"] is None and s["conditional_p"] is None for m in unmatched["models"] for s in m["steps"])


def test_interrupted_refresh_falls_back_to_archived_trajectory(monkeypatch):
    archived = ORIGINAL / DIRECTORY / PYTHIA
    if not archived.is_file():
        pytest.skip("Requires the archived Pythia run")

    def interrupted(path):
        if path == ROOT / DIRECTORY / PYTHIA:
            raise ValueError("Receipt changed during read")
        return read_hashed(path)

    monkeypatch.setattr("lab_capacity.read_hashed", interrupted)
    run, = capacity(ROOT)["trajectories"]
    assert not run["masked"]
    assert run["sources"][0]["path"].endswith(str(archived.relative_to(ROOT)))


def test_spectrum_and_audit_scope():
    projected = capacity(ROOT)
    data = read_json(ROOT / DIRECTORY / "passive_training_trajectories.json")
    for branch in projected["zamba"]["branches"]:
        spectrum = data["trajectories"]["Zyphra/Zamba2-1.2B"]["branches"][branch["name"]]["a_log_decay_spectrum"]
        assert branch["median"] == spectrum["half_life_tokens_p50"]
        assert bool(branch["formula"]) == bool(spectrum.get("includes_dt_bias"))
        assert sum(branch["fractions"]) == pytest.approx(1, abs=0.0002)
    audit = projected["audit"]
    assert all(r["with_semantics"] <= r["audited"] <= r["attempted"] for r in audit["rows"])
    if not audit["rows"][0]["with_semantics"]:
        assert audit["source"]["status"] == "contested"
