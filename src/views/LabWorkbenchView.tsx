import { ChartNoAxesCombined, Cpu, SlidersHorizontal, Waves } from "lucide-react";
import type { ComponentType, KeyboardEvent } from "react";
import { ErrorNote, Loading } from "../components/primitives";
import { useCorpusFile } from "../data/client";
import { navigate, useHashParam } from "../lib/router";
import type { Panel } from "../types/lab";
import { Capacity } from "./lab/Capacity";
import { Chladni, Diagnostics } from "./lab/Chladni";
import { Memory, Scaling } from "./lab/Mechanics";
import { Precision } from "./lab/Precision";
import "./lab/lab.css";

const TABS = [
  { id: "precision", label: "Precision", icon: SlidersHorizontal,
    lede: "Compare validation loss under FP32 and two BF16 modes. Select a row to inspect its paired difference from FP32." },
  { id: "capacity", label: "Capacity", icon: ChartNoAxesCombined,
    lede: "Trace four measures through Pythia training, compare correlations across layers and inspect Zamba2 decay times." },
  { id: "mechanics", label: "Mechanics", icon: Cpu,
    lede: "Compare recurrent memory across model widths, then inspect speed and acceptance for tree and flat decoding." },
  { id: "chladni", label: "Chladni", icon: Waves,
    lede: "Explore how excitation changes bundle clusters, then trace each missed retrieval in Blind 11 to its assigned stage." },
] as const;
type Tab = (typeof TABS)[number]["id"];

function Receipt<T extends object>({ data, view: View, label }: {
  data: Panel<T>;
  view: ComponentType<{ data: T }>;
  label: string;
}) {
  if (!data || "unavailable" in data) {
    return (
      <div className="card" role="status">
        <strong>{label} · contested</strong>
        No complete receipt was available for this snapshot. The chart is withheld until the next verified export.
      </div>
    );
  }
  return <View data={data} />;
}

function Runs() {
  const runs = useCorpusFile("chladni_summary");
  if (runs.status === "loading") return <Loading label="Chladni runs" />;
  if (runs.status === "error") return <ErrorNote error={runs.error} onRetry={runs.retry} />;
  return <Receipt data={runs.data} view={Chladni} label="Chladni runs" />;
}

function Experiments({ tab }: { tab: Tab }) {
  const lab = useCorpusFile("lab_experiments");
  if (lab.status === "loading") return <Loading label="experiment receipts" />;
  if (lab.status === "error") return <ErrorNote error={lab.error} onRetry={lab.retry} />;
  const { m7, m4, m5, m6, diagnostics } = lab.data;
  switch (tab) {
    case "precision": return <Receipt data={m7} view={Precision} label="M7 precision" />;
    case "capacity": return <Receipt data={m4} view={Capacity} label="M4 capacity" />;
    case "mechanics": return (
      <>
        <Receipt data={m5} view={Memory} label="M5 memory" />
        <Receipt data={m6} view={Scaling} label="M6 decoding" />
      </>
    );
    case "chladni": return <Receipt data={diagnostics} view={Diagnostics} label="Retrieval diagnostics" />;
  }
}

export default function LabWorkbenchView() {
  const requested = useHashParam("tab");
  const { id: tab, lede } = TABS.find((t) => t.id === requested) ?? TABS[0];

  function move(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = TABS.length;
    let next: number;
    switch (e.key) {
      case "ArrowRight": next = (index + 1) % count; break;
      case "ArrowLeft": next = (index + count - 1) % count; break;
      case "Home": next = 0; break;
      case "End": next = count - 1; break;
      default: return;
    }
    e.preventDefault();
    const target = TABS[next].id;
    document.getElementById(`lab-tab-${target}`)?.focus();
    navigate("lab", { tab: target });
  }

  return (
    <div className="view lab" data-testid="view-lab" data-sub={tab}>
      <header className="view__head">
        <div className="view__kicker"><span className="phase-badge">07</span> Layer 3 experiments</div>
        <h2 className="view__title">Empirical Lab &amp; Chladni Workbench</h2>
        <p className="view__lede">{lede}</p>
      </header>
      <div className="subtabs lab-tabs" role="tablist" aria-label="Lab experiments">
        {TABS.map(({ id, label, icon: Icon }, i) => (
          <button
            type="button" role="tab" key={id} id={`lab-tab-${id}`} data-testid={`subtab-${id}`}
            aria-selected={tab === id} aria-controls="lab-panel" tabIndex={tab === id ? 0 : -1}
            className={`subtab ${tab === id ? "is-on" : ""}`}
            onKeyDown={(e) => move(e, i)}
            onClick={() => { if (tab !== id) navigate("lab", { tab: id }); }}
          >
            <Icon size={15} aria-hidden /> {label}
          </button>
        ))}
      </div>
      <div className="lab-stack" role="tabpanel" id="lab-panel" aria-labelledby={`lab-tab-${tab}`}>
        {tab === "chladni" && <Runs />}
        <Experiments tab={tab} />
      </div>
    </div>
  );
}
