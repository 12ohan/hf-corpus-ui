import { useEffect, useState } from "react";

interface CorpusSummary {
  snapshot: {
    as_of_utc: string;
    canonical_snapshot_id: string;
    unique_code_files: number;
    experiment_run_count: number;
  };
  funnel: Array<{
    stage: string;
    repos: number;
    pct_of_hub: number;
    note: string;
  }>;
}

export default function App() {
  const [summary, setSummary] = useState<CorpusSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/data/corpus_summary.json")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(setSummary)
      .catch((err) => setError(String(err)));
  }, []);

  return (
    <main style={{ maxWidth: 960, margin: "48px auto", padding: "0 24px", fontFamily: "system-ui, sans-serif" }}>
      <h1>HF-Corpus Atlas</h1>
      <p>Starter scaffold — read SPEC.md to build the full interactive research workbench.</p>
      {error && <pre style={{ color: "crimson" }}>{error}</pre>}
      {summary && (
        <section>
          <p>
            Snapshot <code>{summary.snapshot.canonical_snapshot_id}</code> · As of{" "}
            <code>{summary.snapshot.as_of_utc}</code> · {summary.snapshot.unique_code_files.toLocaleString()} unique
            code files
          </p>
          <ul>
            {summary.funnel.map((s) => (
              <li key={s.stage}>
                <strong>{s.stage}</strong>: {s.repos.toLocaleString()} ({s.pct_of_hub}%) — {s.note}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
