import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Search, X } from "lucide-react";
import { useCorpusFile } from "../../data/client";
import { fmtInt, fmtPct, pctOf } from "../../lib/format";
import { errataIds, isSuperseded, untaggedReadout } from "../../lib/ledger";
import { clearFocusParam, clearingFocus, useFocusParam } from "../../lib/router";
import { STATUS_ORDER, statusVar } from "../../theme/tokens";
import type { Observation, ObservationsFile } from "../../types/corpus";
import { activate, Card, ErrorNote, FocusNotice, InlineCode, Loading, Segmented, StatusBadge, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { StatusTransition } from "../../components/dossiers/ObservationDossier";
import { useInspector } from "../../state/inspector";

const UNTAGGED = "untagged_legacy";
const SUPERSEDED = "superseded";
const effKey = (o: Observation) => o.effective_verification_status ?? UNTAGGED;

type SortMode = "ledger" | "errata";
/** Errata-first rank: refuted → contested → provisional → superseded → everything else. */
const ERRATA_RANK: readonly string[] = ["refuted", "contested", "provisional"];
function errataRank(o: Observation): number {
  const i = ERRATA_RANK.indexOf(effKey(o));
  if (i >= 0) return i;
  return isSuperseded(o) ? ERRATA_RANK.length : ERRATA_RANK.length + 1;
}

function StatusStrip({ d, selected, onToggle }: { d: ObservationsFile; selected: Set<string>; onToggle: (s: string) => void }) {
  const [ref, w] = useMeasure<HTMLDivElement>();
  const { tip, bind } = useTip();
  const counts = new Map<string, number>();
  d.observations.forEach((o) => counts.set(effKey(o), (counts.get(effKey(o)) ?? 0) + 1));
  const order = STATUS_ORDER.filter((s) => counts.has(s));
  const total = d.observations.length;
  const u = untaggedReadout(d);
  const superseded = d.observations.filter(isSuperseded).length;
  const kinds = new Map<string, number>();
  d.events.forEach((e) => kinds.set(e.record_kind, (kinds.get(e.record_kind) ?? 0) + 1));
  let acc = 0;
  const H = 26;
  return (
    <Card
      id="ledger-summary"
      kicker="Ledger summary"
      title="Effective verification status after all appended events"
      unit={`observations (${fmtInt(total)}) · events (${fmtInt(d.events.length)})`}
      footnote={
        <>
          The ledger is append-only: <span className="num">{fmtInt(d.total_lines)}</span> lines ={" "}
          <span className="num">{fmtInt(d.observation_count)}</span> observations +{" "}
          <span className="num">{fmtInt(d.event_count)}</span> events (
          {[...kinds.entries()].map(([k, n], i) => (
            <span key={k}>
              {i > 0 && " · "}
              <span className="num">{fmtInt(n)}</span> <code>{k}</code>
            </span>
          ))}
          ). Effective status resolves every event in order; click a segment to filter.
        </>
      }
    >
      <div ref={ref} className="chart" data-testid="ledger-strip">
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label="Effective status breakdown">
            {order.map((s) => {
              const n = counts.get(s) ?? 0;
              const x = (acc / total) * w;
              acc += n;
              const bw = Math.max(1, (n / total) * w - 2);
              return (
                <g
                  key={s}
                  className="mark"
                  data-status={s}
                  aria-pressed={selected.has(s)}
                  aria-label={`${s}: ${n}`}
                  {...activate(() => onToggle(s))}
                  {...bind(() => (
                    <div>
                      <div className="tt-title">
                        <StatusBadge status={s === UNTAGGED ? null : s} />
                      </div>
                      <div className="tt-row">
                        <span>observations</span>
                        <b className="num">{fmtInt(n)}</b>
                      </div>
                      <div className="tt-row">
                        <span>share</span>
                        <b className="num">{fmtPct(pctOf(n, total))}</b>
                      </div>
                    </div>
                  ))}
                >
                  <rect
                    x={x}
                    y={0}
                    width={bw}
                    height={H}
                    rx={2}
                    style={{ fill: statusVar(s === UNTAGGED ? null : s) }}
                    className={selected.size && !selected.has(s) ? "seg-dim" : ""}
                  />
                  {bw > 34 && (
                    <text className="seg-label num" x={x + 6} y={H / 2 + 4}>
                      {n}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <div className="badge-row" data-testid="ledger-status-counts">
        {order.map((s) => (
          <StatusBadge key={s} status={s === UNTAGGED ? null : s} count={counts.get(s)} />
        ))}
        <StatusBadge status={SUPERSEDED} count={superseded} />
      </div>
      <div className="readout" data-testid="untagged-readout">
        <div className="readout__item">
          <div className="readout__v num" data-testid="untagged-effective">
            {fmtInt(u.effective)}
          </div>
          <div className="readout__l">
            effective untagged legacy
            <br />
            <code>effective_verification_status === null</code>
          </div>
        </div>
        <div className="readout__item">
          <div className="readout__v num" data-testid="untagged-original">
            {fmtInt(u.original)}
          </div>
          <div className="readout__l">
            original untagged (pre-event)
            <br />
            no <code>verification_status</code> on the ledger line
          </div>
        </div>
        <div className="readout__item">
          <div className="readout__v num" data-testid="untagged-tagged-by-events">
            {fmtInt(u.taggedByEvents)}
          </div>
          <div className="readout__l">
            originally untagged, later tagged by appended events (<span className="num">{fmtInt(u.original)}</span> −{" "}
            <span className="num">{fmtInt(u.taggedByEvents)}</span> = <span className="num">{fmtInt(u.effective)}</span>)
          </div>
        </div>
      </div>
      <Tooltip tip={tip} />
    </Card>
  );
}

function LedgerRow({ o, focused }: { o: Observation; focused: boolean }) {
  const { open } = useInspector();
  return (
    <article
      className={`ledger-row ${focused ? "is-focus" : ""}`}
      id={`obs-${o.obs_id}`}
      data-testid="ledger-row"
      data-obs={o.obs_id}
      data-eff={effKey(o)}
      data-superseded={isSuperseded(o) ? "1" : "0"}
      data-line={o.line_no}
      aria-label={o.title}
      {...activate(() => open({ kind: "observation", item: o }))}
    >
      <div className="ledger-row__top">
        <StatusTransition o={o} />
        <code className="ledger-row__id">{o.obs_id}</code>
      </div>
      <div className="ledger-row__title">
        <InlineCode text={o.title} />
      </div>
      <div className="ledger-row__meta">
        <span>
          <code>{o.effective_claim_type ?? UNTAGGED}</code>
        </span>
        <span>
          unit <code>{o.unit_of_analysis}</code>
        </span>
        <span>
          <code>{o.reviewer}</code>
        </span>
        <span className="num">line {o.line_no}</span>
        {o.applied_events.length > 0 && (
          <span className="num ledger-row__ev">
            {o.applied_events.length} event{o.applied_events.length > 1 ? "s" : ""}
          </span>
        )}
      </div>
    </article>
  );
}

function Select({ label, value, onChange, options, testId }: { label: string; value: string; onChange: (v: string) => void; options: [string, number][]; testId: string }) {
  return (
    <label className="select">
      <span className="select__l">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}>
        <option value="">All ({options.length})</option>
        {options.map(([v, n]) => (
          <option key={v} value={v}>
            {v} ({n})
          </option>
        ))}
      </select>
    </label>
  );
}

function countBy(xs: Observation[], key: (o: Observation) => string): [string, number][] {
  const m = new Map<string, number>();
  xs.forEach((o) => m.set(key(o), (m.get(key(o)) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function Ledger({ d }: { d: ObservationsFile }) {
  const { value: focusParam, seq: focusSeq } = useFocusParam();
  const [statuses, setStatuses] = useState<Set<string>>(new Set());
  const [errataOnly, setErrataOnly] = useState(false);
  const [claim, setClaim] = useState("");
  const [unit, setUnit] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [q, setQ] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("ledger");

  const obs = d.observations;
  const errata = useMemo(() => errataIds(d), [d]);
  const statusCounts = useMemo(() => {
    const m = new Map<string, number>();
    obs.forEach((o) => m.set(effKey(o), (m.get(effKey(o)) ?? 0) + 1));
    m.set(SUPERSEDED, obs.filter(isSuperseded).length);
    return m;
  }, [obs]);
  const pillOrder = [...STATUS_ORDER.filter((s) => statusCounts.has(s) && s !== SUPERSEDED), SUPERSEDED];
  const claims = useMemo(() => countBy(obs, (o) => o.effective_claim_type ?? UNTAGGED), [obs]);
  const units = useMemo(() => countBy(obs, (o) => o.unit_of_analysis), [obs]);
  const reviewers = useMemo(() => countBy(obs, (o) => o.reviewer), [obs]);

  const filtered = useMemo(() => {
    const terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return obs.filter((o) => {
      if (errataOnly && !errata.has(o.obs_id)) return false;
      if (statuses.size && !(statuses.has(effKey(o)) || (statuses.has(SUPERSEDED) && isSuperseded(o)))) return false;
      if (claim && (o.effective_claim_type ?? UNTAGGED) !== claim) return false;
      if (unit && o.unit_of_analysis !== unit) return false;
      if (reviewer && o.reviewer !== reviewer) return false;
      if (terms.length) {
        const hay = `${o.obs_id} ${o.title} ${o.summary} ${o.category} ${o.repo_ids.join(" ")}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [obs, errata, errataOnly, statuses, claim, unit, reviewer, q]);
  const sorted = useMemo(
    () => (sortMode === "ledger" ? filtered : [...filtered].sort((a, b) => errataRank(a) - errataRank(b) || b.line_no - a.line_no)),
    [filtered, sortMode],
  );

  const reset = () => {
    setStatuses(new Set());
    setErrataOnly(false);
    setClaim("");
    setUnit("");
    setReviewer("");
    setQ("");
    setSortMode("ledger");
  };
  const active = statuses.size > 0 || errataOnly || claim || unit || reviewer || q || sortMode !== "ledger";
  const user = clearingFocus; // user filters/sorts/resets drop `?focus=` (replaceState)
  const toggle = user((s: string) =>
    setStatuses((prev) => {
      const n = new Set(prev);
      if (n.has(s)) n.delete(s);
      else n.add(s);
      return n;
    }),
  );

  // `?focus=<obs_id>`: only an observation in the ledger is a target; an unknown id gets a notice and the
  // filters stay as they are. A repeated "Open in tab" for the same hash reveals the row again.
  const focus = focusParam && obs.some((o) => o.obs_id === focusParam) ? focusParam : null;
  const badFocus = focusParam && !focus ? focusParam : null;
  useEffect(() => {
    if (!focus) {
      if (badFocus) window.scrollTo({ top: 0 });
      return;
    }
    reset();
    requestAnimationFrame(() =>
      document.getElementById(`obs-${focus}`)?.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior }),
    );
  }, [focus, badFocus, focusSeq]);

  return (
    <>
      {badFocus && <FocusNotice what="observation" value={badFocus} onDismiss={() => clearFocusParam()} />}
      <StatusStrip d={d} selected={statuses} onToggle={toggle} />
      <div className="filterbar" data-testid="ledger-filters">
        <button
          type="button"
          className={`errata-pill ${errataOnly ? "is-on" : ""}`}
          aria-pressed={errataOnly}
          onClick={user(() => setErrataOnly((v) => !v))}
          data-testid="errata-pill"
        >
          <AlertTriangle size={13} aria-hidden /> v1.0.1 Errata &amp; Contested/Refuted
          <span className="num errata-pill__n">{fmtInt(errata.size)}</span>
        </button>
        <div className="chip-row" role="group" aria-label="Filter by effective status">
          {pillOrder.map((s) => (
            <button
              key={s}
              type="button"
              className={`filter-chip ${statuses.has(s) ? "is-on" : ""}`}
              aria-pressed={statuses.has(s)}
              onClick={() => toggle(s)}
              data-testid="ledger-status-chip"
              data-status={s}
            >
              <StatusBadge status={s === UNTAGGED ? null : s} count={statusCounts.get(s)} />
            </button>
          ))}
        </div>
        <Select label="effective_claim_type" value={claim} onChange={user(setClaim)} options={claims} testId="ledger-claim" />
        <Select label="unit_of_analysis" value={unit} onChange={user(setUnit)} options={units} testId="ledger-unit" />
        <Select label="reviewer" value={reviewer} onChange={user(setReviewer)} options={reviewers} testId="ledger-reviewer" />
        <label className="search">
          <Search size={14} aria-hidden />
          <input
            value={q}
            onChange={user((e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value))}
            placeholder="Search id, title, summary, repo…"
            aria-label="Search observations"
            data-testid="ledger-search"
          />
        </label>

        {active && (
          <button type="button" className="reset-btn" onClick={user(reset)} data-testid="ledger-reset">
            <X size={12} aria-hidden /> Reset
          </button>
        )}
      </div>
      <Card
        id="ledger-results"
        kicker="Observations"
        title={
          <span data-testid="ledger-count">
            {fmtInt(filtered.length)} of {fmtInt(obs.length)} observations
          </span>
        }
        unit="observations"
        actions={
          <div className="sort-ctl">
            <span className="select__l">Sort</span>
            <Segmented<SortMode>
              label="Sort observations"
              value={sortMode}
              onChange={user(setSortMode)}
              testId="ledger-sort"
              options={[
                { value: "ledger", label: "Ledger order" },
                { value: "errata", label: "Errata & newest first" },
              ]}
            />
          </div>
        }
        footnote={
          <>
            Each row shows original → effective status. <StatusBadge status={SUPERSEDED} /> marks observations with at least one{" "}
            <code>supersession</code> event. <b>Errata &amp; newest first</b> orders refuted → contested → provisional → superseded →
            the rest, newest ledger line first within each group. The errata filter is the union of contested/refuted observations and observations
            authored by, or targeted by events from, an errata reviewer.
          </>
        }
      >
        {filtered.length === 0 ? (
          <p className="muted">No observations match these filters.</p>
        ) : (
          <div className="ledger-list">
            {sorted.map((o) => (
              <LedgerRow key={o.obs_id} o={o} focused={focus === o.obs_id} />
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

export default function LedgerView() {
  const st = useCorpusFile("observations");
  return (
    <div className="view" data-testid="view-ledger">
      <header className="view__head">
        <div className="view__kicker">
          <span className="phase-badge">03</span> Epistemic Claims Ledger &amp; Errata
        </div>
        <h2 className="view__title">Every claim, every correction</h2>
        <p className="view__lede">
          The append-only observation ledger with supersession and cohort-reclassification events resolved. Contested,
          refuted and superseded claims stay visible, and each dossier shows its full event history.
        </p>
      </header>
      {st.status === "loading" && <Loading label="observations" />}
      {st.status === "error" && <ErrorNote error={st.error} onRetry={st.retry} />}
      {st.status === "ready" && <Ledger d={st.data} />}
    </div>
  );
}
