"""Compare M5/M6 projections to the exact contrasts and decoding runs."""

from pathlib import Path

import pytest

from lab_common import read_hashed, read_json
from lab_mechanics import _SCALING, memory, scaling


ROOT = Path(__file__).resolve().parents[3] / "hf-corpus/corpus/layer3"
M5 = ROOT / "iter11_recurrent_memory/recurrent_memory_results.json"
M6 = ROOT / _SCALING
ARCHIVE = ROOT / "_archive_v100_dec06" / _SCALING


@pytest.mark.skipif(not M5.is_file(), reason="Requires the M5 receipts")
def test_paired_memory_contrasts_and_separate_fixed_ffn_tie():
    projected = memory(ROOT)
    original = read_json(M5)
    cells = original["stage43"]["confirmatory_cells"]
    assert projected["head_dim"] == 32
    assert len(projected["rows"]) == sum(
        cell["variants"]["full_channel_kda"]["d_h"] == 32 for cell in cells.values()
    )
    for row in projected["rows"]:
        cell = cells[f"d{row['width']}_h{row['heads']}_dh32_T{row['context']}"]
        assert row["kda"] == cell["variants"]["full_channel_kda"]["mean_val_bpb"]
        for key, variant in (("scalar", "scalar_gdn"), ("g2", "grouped_gdn_g2")):
            pair = cell["paired_vs_full_channel_kda"][variant]["val_bpb"]
            assert row[key]["delta"] == pair["mean_diff"]
            assert row[key]["ci95"] == pair["ci95"]
            assert row[key]["p"] == pair["perm_p_two_sided"]
    docs = original["stage41"]["conditions"]["fixed_ffn_capacity"]["docscode_t256"]
    tie = docs["paired_vs_full_channel_kda"]["grouped_gdn_g4"]["val_bpb"]
    assert projected["docs"]["head_dim"] == docs["variants"]["full_channel_kda"]["d_h"]
    assert projected["docs"]["g4"]["p"] == tie["perm_p_two_sided"]
    assert round(projected["docs"]["g4"]["p"], 3) == 0.953


@pytest.mark.skipif(not M6.is_file(), reason="Requires the M6 receipts")
def test_decoding_regimes_do_not_fill_unreported_arms():
    projected = scaling(ROOT)
    original, digest = read_hashed(M6)
    assert projected["source"]["timestamp"] == original["built_at_utc"]
    for model in projected["models"]:
        target = original["models"][model["name"]]
        dev = target["stage5_3_tree_verification_2x2"]
        sealed = target["sealed_final_eval"]
        cases = {(r["cohort"], r["method"]): r for r in model["rows"]}
        assert len(cases) == 6
        assert cases["dev", "greedy"]["flat"] is None
        assert cases["sealed", "legacy"]["tree"] is None
        for actual, raw in (
            (cases["dev", "fused"]["flat"], dev["flat_K5_fused_T08"]),
            (cases["dev", "fused"]["tree"], dev["tree_fused_T08"]),
            (cases["sealed", "greedy"]["flat"], sealed["best_chain_fused_T00"]),
            (cases["sealed", "greedy"]["tree"], sealed["tree_greedy_T00"]),
        ):
            assert actual == {
                "tok_s": raw["tok_s_total"], "tau": raw["mean_accepted_draft_tau"],
                "speedup": raw["achieved_speedup_total"],
            }
        checks = target["three_way_verification"]["way1_mathematical_exactness"]
        assert model["bf16_kv"] == checks["bf16_tree_kv_cache_equivalence"]["passed"]
    if projected["resolved"]:
        audit = read_json(ROOT / "v102_resolution/m6_acceptance_audit.json")["v102"]
        assert audit["sources"][f"corpus/layer3/{_SCALING}"] == digest
        assert projected["fineweb_docs"] == audit["train_web"] > 0


@pytest.mark.skipif(not ARCHIVE.is_file(), reason="Requires the archived M6 receipts")
def test_incomplete_refresh_falls_back_to_completed_snapshot(tmp_path):
    root = tmp_path / "layer3"
    current = root / _SCALING
    current.parent.mkdir(parents=True)
    current.write_bytes(b'{"models":')
    archive = root / "_archive_v100_dec06" / _SCALING
    archive.parent.mkdir(parents=True)
    archive.write_bytes(ARCHIVE.read_bytes())
    projected = scaling(root)
    assert not projected["resolved"]
    assert projected["source"]["status"] == "contested"
    assert projected["source"]["timestamp"] == read_json(archive)["built_at_utc"]
    assert "_archive_v100_dec06" in projected["source"]["path"]
