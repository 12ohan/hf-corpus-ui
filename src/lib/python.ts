/**
 * Lightweight single-pass Python tokenizer for the Code Inspector (no editor bundle).
 *
 * Scans the whole file once so triple-quoted strings that span lines are coloured correctly,
 * then splits the token stream into per-line token lists. It is deliberately forgiving: any
 * character it does not recognise becomes plain text, so it never throws on odd input.
 */

export type TokType = "kw" | "bi" | "str" | "com" | "num" | "deco" | "def" | "cls" | "self" | "txt";

export interface Tok {
  t: TokType;
  v: string;
}

const KEYWORDS = new Set([
  "False", "None", "True", "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del",
  "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
  "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
]);

const BUILTINS = new Set([
  "abs", "all", "any", "bool", "bytes", "callable", "classmethod", "dict", "dir", "divmod", "enumerate", "filter",
  "float", "format", "frozenset", "getattr", "hasattr", "hash", "id", "int", "isinstance", "issubclass", "iter",
  "len", "list", "map", "max", "min", "next", "object", "open", "print", "property", "range", "repr", "reversed",
  "round", "set", "setattr", "slice", "sorted", "staticmethod", "str", "sum", "super", "tuple", "type", "vars", "zip",
  "Exception", "ValueError", "TypeError", "KeyError", "IndexError", "RuntimeError", "AttributeError",
  "NotImplementedError", "ImportError", "AssertionError", "StopIteration",
]);

const STRING_PREFIX = /^(?:[rRbBuUfF]|[rR][bBfF]|[bBfF][rR])$/;
const isIdStart = (c: string) => /[A-Za-z_À-￿]/.test(c);
const isIdChar = (c: string) => /[A-Za-z0-9_À-￿]/.test(c);
const NUM_RE = /(?:0[xX][\da-fA-F_]+|0[oO][0-7_]+|0[bB][01_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?[jJ]?)/y;

/** Scan a string literal starting at `i` (which points at the opening quote). Returns end index (exclusive). */
function scanString(src: string, i: number): number {
  const q = src[i];
  const triple = src.startsWith(q + q + q, i);
  const close = triple ? q + q + q : q;
  let j = i + close.length;
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") {
      j += 2;
      continue;
    }
    if (!triple && c === "\n") return j; // unterminated single-line string: stop at EOL
    if (src.startsWith(close, j)) return j + close.length;
    j++;
  }
  return src.length;
}

/** Tokenise a full Python source. */
export function tokenizePython(src: string): Tok[] {
  const out: Tok[] = [];
  const push = (t: TokType, v: string) => {
    const last = out[out.length - 1];
    if (last && last.t === t && t === "txt") last.v += v;
    else out.push({ t, v });
  };
  let prevWord = "";
  let lineStart = true;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      push("txt", c);
      lineStart = true;
      i++;
      continue;
    }
    if (c === " " || c === "\t") {
      let j = i;
      while (j < src.length && (src[j] === " " || src[j] === "\t")) j++;
      push("txt", src.slice(i, j));
      i = j;
      continue;
    }
    if (c === "#") {
      let j = src.indexOf("\n", i);
      if (j < 0) j = src.length;
      push("com", src.slice(i, j));
      i = j;
      lineStart = false;
      continue;
    }
    if (c === '"' || c === "'") {
      const j = scanString(src, i);
      push("str", src.slice(i, j));
      i = j;
      prevWord = "";
      lineStart = false;
      continue;
    }
    if (c === "@" && lineStart) {
      let j = i + 1;
      while (j < src.length && (isIdChar(src[j]) || src[j] === ".")) j++;
      push("deco", src.slice(i, j));
      i = j;
      lineStart = false;
      continue;
    }
    if (/\d/.test(c) || (c === "." && /\d/.test(src[i + 1] ?? ""))) {
      NUM_RE.lastIndex = i;
      const m = NUM_RE.exec(src);
      const j = m && m[0].length ? i + m[0].length : i + 1;
      push("num", src.slice(i, j));
      i = j;
      lineStart = false;
      continue;
    }
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < src.length && isIdChar(src[j])) j++;
      const word = src.slice(i, j);
      // String prefixes: r"…", b'…', f"""…""", rb'…' …
      if (STRING_PREFIX.test(word) && (src[j] === '"' || src[j] === "'")) {
        const k = scanString(src, j);
        push("str", src.slice(i, k));
        i = k;
        prevWord = "";
        lineStart = false;
        continue;
      }
      let t: TokType = "txt";
      if (prevWord === "def") t = "def";
      else if (prevWord === "class") t = "cls";
      else if (KEYWORDS.has(word)) t = "kw";
      else if (word === "self" || word === "cls") t = "self";
      else if (BUILTINS.has(word)) t = "bi";
      if (t === "txt") push("txt", word);
      else out.push({ t, v: word });
      prevWord = word;
      i = j;
      lineStart = false;
      continue;
    }
    push("txt", c);
    prevWord = "";
    lineStart = false;
    i++;
  }
  return out;
}

/** Tokenise and split into lines (tokens that span newlines are split per line). */
export function highlightPythonLines(src: string): Tok[][] {
  const lines: Tok[][] = [[]];
  for (const tok of tokenizePython(src)) {
    const parts = tok.v.split("\n");
    parts.forEach((p, k) => {
      if (k > 0) lines.push([]);
      if (p.length) lines[lines.length - 1].push({ t: tok.t, v: p });
    });
  }
  return lines;
}

/** 1-based line numbers where `class Name` / `def name` are declared in the (possibly truncated) preview. */
export function findDefinitions(src: string, name: string, kind: "class" | "def"): number[] {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = kind === "class" ? new RegExp(`^\\s*class\\s+${esc}\\b`) : new RegExp(`^\\s*(?:async\\s+)?def\\s+${esc}\\b`);
  const out: number[] = [];
  src.split("\n").forEach((l, i) => {
    if (re.test(l)) out.push(i + 1);
  });
  return out;
}
