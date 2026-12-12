import { useEffect, useMemo, useState } from "react";
import { LayoutGrid, Rows3, Search, X } from "lucide-react";
import { useCorpusFile } from "../../data/client";
import { fmtDateTime, fmtInt, humanize } from "../../lib/format";
import { clearFocusParam, clearingFocus, useFocusParam } from "../../lib/router";
import { STATUS_ORDER } from "../../theme/tokens";
import type { Mechanism, MechanismsFile } from "../../types/corpus";
import { activate, Card, ErrorNote, FocusNotice, InlineCode, Loading, Segmented, StatusBadge } from "../../components/primitives";
import { useInspector } from "../../state/inspector";
import { ComplementarityNetwork, shortId } from "./ComplementarityNetwork";

type Layout = "grid" | "table";

function MechCard({ m, focused }: { m: Mechanism; focused: boolean }) {
  const { open } = useInspector();
  const repos = new Set(m.verified_repo_examples).size;
  return (
    <article
      className={`mech-card st-edge-${m.verification_status} ${focused ? "is-focus" : ""}`}
      id={`mech-${m.mechanism_id}`}
      data-testid="mech-card"
      data-mech={m.mechanism_id}
      aria-label={m.name}
      {...activate(() => open({ kind: "mechanism", item: m }))}
    >
      <div className="mech-card__top">
        <StatusBadge status={m.verification_status} />
        <span className="mech-card__fam">{humanize(m.family_axis)}</span>
      </div>
      <h4 className="mech-card__name">{m.name}</h4>
      <code className="mech-card__id">{m.mechanism_id}</code>
      <dl className="mech-card__stats">
        <div>
          <dt>invariants</dt>
          <dd className="num">{m.invariants.length}</dd>
        </div>
        <div>
          <dt>failure modes</dt>
          <dd className="num">{m.failure_modes.length}</dd>
        </div>
        <div>
          <dt>linked obs</dt>
          <dd className="num">{m.linked_observation_ids.length}</dd>
        </div>
        <div>
          <dt>repo examples</dt>
          <dd className="num">{repos}</dd>
        </div>
        <div>
          <dt>→ links</dt>
          <dd className="num">{m.potentially_complementary_mechanisms.length}</dd>
        </div>
      </dl>
    </article>
  );
}

function MechTable({ rows, focus }: { rows: Mechanism[]; focus: string | null }) {
  const { open } = useInspector();
  return (
    <div className="table-wrap">
      <table className="data-table mech-table" data-testid="mech-table">
        <thead>
          <tr>
            <th>Status</th>
            <th>Mechanism</th>
            <th>Family axis</th>
            <th className="r">Inv.</th>
            <th className="r">Fail.</th>
            <th className="r">Obs</th>
            <th className="r">Repos</th>
            <th className="r">→</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr
              key={m.mechanism_id}
              id={`mech-${m.mechanism_id}`}
              className={`clickable ${focus === m.mechanism_id ? "is-focus" : ""}`}
              data-testid="mech-row"
              data-mech={m.mechanism_id}
              {...activate(() => open({ kind: "mechanism", item: m }))}
            >
              <td>
                <StatusBadge status={m.verification_status} />
              </td>
              <td className="wrap">
                <div>{m.name}</div>
                <code className="small">{shortId(m.mechanism_id)}</code>
              </td>
              <td className="wrap small">{humanize(m.family_axis)}</td>
              <td className="r num" data-label="Inv.">{m.invariants.length}</td>
              <td className="r num" data-label="Fail.">{m.failure_modes.length}</td>
              <td className="r num" data-label="Obs">{m.linked_observation_ids.length}</td>
              <td className="r num" data-label="Repos">{new Set(m.verified_repo_examples).size}</td>
              <td className="r num" data-label="Links">{m.potentially_complementary_mechanisms.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Registry({ d }: { d: MechanismsFile }) {
  const { value: focusParam, seq: focusSeq } = useFocusParam();
  const [statuses, setStatuses] = useState<Set<string>>(new Set());
  const [family, setFamily] = useState("");
  const [q, setQ] = useState("");
  const [layout, setLayout] = useState<Layout>("grid");

  const mechs = d.mechanisms;
  const statusCounts = useMemo(() => {
    const m = new Map<string, number>();
    mechs.forEach((x) => m.set(x.verification_status, (m.get(x.verification_status) ?? 0) + 1));
    return m;
  }, [mechs]);
  const families = useMemo(() => [...new Set(mechs.map((m) => m.family_axis))].sort(), [mechs]);

  const filtered = useMemo(() => {
    const terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return mechs
      .filter((m) => !statuses.size || statuses.has(m.verification_status))
      .filter((m) => !family || m.family_axis === family)
      .filter((m) => {
        if (!terms.length) return true;
        const hay = `${m.name} ${m.mechanism_id} ${m.family_axis} ${m.verification_status} ${m.verified_repo_examples.join(" ")}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .sort((a, b) => STATUS_ORDER.indexOf(a.verification_status) - STATUS_ORDER.indexOf(b.verification_status));
  }, [mechs, statuses, family, q]);
  const matches = useMemo(() => new Set(filtered.map((m) => m.mechanism_id)), [filtered]);
  const active = statuses.size > 0 || family !== "" || q !== "";

  // `?focus=<mechanism_id>` ("Open in tab"): only a mechanism in the export is a target. Then clear filters
  // and scroll its card into view (again on a repeated "Open in tab" for the same hash).
  const focus = focusParam && mechs.some((m) => m.mechanism_id === focusParam) ? focusParam : null;
  const badFocus = focusParam && !focus ? focusParam : null;
  useEffect(() => {
    if (!focus) {
      if (badFocus) window.scrollTo({ top: 0 });
      return;
    }
    setStatuses(new Set());
    setFamily("");
    setQ("");
    requestAnimationFrame(() =>
      document.getElementById(`mech-${focus}`)?.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior }),
    );
  }, [focus, badFocus, focusSeq]);

  const user = clearingFocus; // user filters/sorts/resets drop `?focus=` (replaceState)
  const toggle = user((s: string) =>
    setStatuses((prev) => {
      const n = new Set(prev);
      if (n.has(s)) n.delete(s);
      else n.add(s);
      return n;
    }),
  );

  return (
    <>
      {badFocus && <FocusNotice what="mechanism" value={badFocus} onDismiss={() => clearFocusParam()} />}
      <Card
        id="mech-banner"
        kicker="Registry snapshot"
        title={<code>{d.schema_version}</code>}
        unit="mechanism cards"
        className="banner-card"
      >
        <div className="banner-meta">
          <span>
            <span className="muted">updated_at_utc</span>{" "}
            <span className="num" data-testid="mech-updated">
              {fmtDateTime(d.updated_at_utc)}
            </span>
          </span>
          <span>
            <span className="muted">mechanism_count</span> <span className="num">{fmtInt(d.mechanism_count)}</span>
          </span>
          <span>
            <span className="muted">policy</span> <code>{d.policy}</code>
          </span>
        </div>
        <p className="callout callout--contested banner-notes" data-testid="mech-notes">
          <InlineCode text={d.notes} />
        </p>
      </Card>

      <div className="filterbar" data-testid="mech-filters">
        <div className="chip-row" role="group" aria-label="Filter by verification status">
          {STATUS_ORDER.filter((s) => statusCounts.has(s)).map((s) => (
            <button
              key={s}
              type="button"
              className={`filter-chip ${statuses.has(s) ? "is-on" : ""}`}
              aria-pressed={statuses.has(s)}
              onClick={() => toggle(s)}
              data-testid="mech-status-chip"
              data-status={s}
            >
              <StatusBadge status={s} count={statusCounts.get(s)} />
            </button>
          ))}
        </div>
        <label className="select">
          <span className="select__l">family_axis</span>
          <select value={family} onChange={user((e: React.ChangeEvent<HTMLSelectElement>) => setFamily(e.target.value))} data-testid="mech-family">
            <option value="">All ({fmtInt(families.length)})</option>
            {families.map((f) => (
              <option key={f} value={f}>
                {humanize(f)} ({mechs.filter((m) => m.family_axis === f).length})
              </option>
            ))}
          </select>
        </label>
        <label className="search">
          <Search size={14} aria-hidden />
          <input
            value={q}
            onChange={user((e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value))}
            placeholder="Search name, id, repo…"
            aria-label="Search mechanisms"
            data-testid="mech-search"
          />
        </label>
        <Segmented<Layout>
          label="Layout"
          value={layout}
          onChange={setLayout}
          testId="mech-layout"
          options={[
            {
              value: "grid",
              label: (
                <>
                  <LayoutGrid size={13} aria-hidden /> Grid
                </>
              ),
            },
            {
              value: "table",
              label: (
                <>
                  <Rows3 size={13} aria-hidden /> Table
                </>
              ),
            },
          ]}
        />
        {active && (
          <button
            type="button"
            className="reset-btn"
            onClick={user(() => {
              setStatuses(new Set());
              setFamily("");
              setQ("");
            })}
            data-testid="mech-reset"
          >
            <X size={12} aria-hidden /> Reset
          </button>
        )}
      </div>

      <ComplementarityNetwork mechs={mechs} matches={matches} />

      <Card
        id="mech-results"
        kicker="Cards"
        title={
          <span data-testid="mech-count">
            {fmtInt(filtered.length)} of {fmtInt(mechs.length)} mechanism cards
          </span>
        }
        unit="mechanism cards"
      >
        {filtered.length === 0 ? (
          <p className="muted">No mechanism cards match these filters.</p>
        ) : layout === "grid" ? (
          <div className="mech-grid" data-testid="mech-grid">
            {filtered.map((m) => (
              <MechCard key={m.mechanism_id} m={m} focused={focus === m.mechanism_id} />
            ))}
          </div>
        ) : (
          <MechTable rows={filtered} focus={focus} />
        )}
      </Card>
    </>
  );
}

export default function MechanismsView() {
  const st = useCorpusFile("mechanisms");
  return (
    <div className="view" data-testid="view-mechanisms">
      <header className="view__head">
        <div className="view__kicker">
          <span className="phase-badge">02</span> Mechanism Registry
        </div>
        <h2 className="view__title">Reusable mechanisms, with their errata attached</h2>
        <p className="view__lede">
          Evidence-grounded mechanism cards synthesised from the corpus. Contested and preliminary cards are listed first;
          every dossier carries its epistemic boundaries, limitations and unresolved alternatives.
        </p>
      </header>
      {st.status === "loading" && <Loading label="mechanisms" />}
      {st.status === "error" && <ErrorNote error={st.error} onRetry={st.retry} />}
      {st.status === "ready" && <Registry d={st.data} />}
    </div>
  );
}
