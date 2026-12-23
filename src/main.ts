import './style.css';
import { mountVssGateChallenge } from './student-challenge';
import {
  G,
  H,
  InsecureRandomnessError,
  P,
  Q,
  SMALL_P,
  SMALL_Q,
  SMALL_G,
  SMALL_H,
  SMALL_H_EXP,
  buildDeterministicPolynomial,
  buildRandomPolynomial,
  feldmanSmallTrace,
  feldmanHomomorphism,
  pedersenAlternateOpenings,
  formatBigint,
  mod,
  runFeldman,
  runFeldmanWithPolynomial,
  runPedersen,
  shamirDemoWithOptions,
  type FeldmanRun,
  type PedersenRun,
  type ThemeMode
} from './vss';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('Missing #app root');
}

const escapeHtml = (unsafe: string): string =>
  unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

type AppState = {
  theme: ThemeMode;
  secretInput: string;
  threshold: number;
  participants: number;
  deterministicMode: boolean;
  deterministicSeed: string;
  advancedMode: boolean;
  cheatEnabled: boolean;
  cheatParticipant: number;
  shamirCheatEnabled: boolean;
  shamirCheatParticipant: number;
  feldmanRun: FeldmanRun | null;
  pedersenRun: PedersenRun | null;
  sideBySideFeldman: FeldmanRun | null;
  sideBySidePedersen: PedersenRun | null;
  pedersenPrevCommitments: bigint[] | null;
  shamirCache: { key: string; result: ReturnType<typeof shamirDemoWithOptions> } | null;
};

const getTheme = (): ThemeMode =>
  document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';

const state: AppState = {
  theme: getTheme(),
  secretInput: '123456789',
  threshold: 2,
  participants: 4,
  deterministicMode: true,
  deterministicSeed: 'vss-gate-lab-seed',
  advancedMode: false,
  cheatEnabled: true,
  cheatParticipant: 2,
  shamirCheatEnabled: true,
  shamirCheatParticipant: 2,
  feldmanRun: null,
  pedersenRun: null,
  sideBySideFeldman: null,
  sideBySidePedersen: null,
  pedersenPrevCommitments: null,
  shamirCache: null
};

const clampPositiveInt = (value: string, fallback: number, min: number, max: number): number => {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, n));
};

/**
 * The secret the lab is actually sharing, and whether it came from the box.
 *
 * A non-integer used to fall back to 1 in silence, so every table, badge and
 * reconstruction below described a run on the number 1 while the field still
 * showed what the learner typed. The fallback stays — the lab has to share
 * something — but it is now stated on screen.
 */
const parseSecretResult = (): { value: bigint; ok: boolean } => {
  const v = state.secretInput.trim();
  // BigInt('') is 0n, so an empty/whitespace field would silently become 0 —
  // treat it as invalid and use the same fallback as a parse failure.
  if (v === '') {
    return { value: 1n, ok: false };
  }
  try {
    return { value: BigInt(v), ok: true };
  } catch {
    return { value: 1n, ok: false };
  }
};

const parseSecret = (): bigint => parseSecretResult().value;

const short = (v: bigint): string => {
  const s = formatBigint(v);
  if (s.length <= 30) {
    return s;
  }
  return `${s.slice(0, 14)}...${s.slice(-14)}`;
};

const boolBadge = (ok: boolean): string =>
  ok
    ? '<span class="badge pass">Verified</span>'
    : '<span class="badge fail">Failed</span>';

const deterministicOptions = () => ({
  deterministic: state.deterministicMode,
  seed: state.deterministicSeed
});

// ── Decision-first section wrappers ──────────────────────

const sectionAbout = (text: string): string =>
  `<div class="section-about"><strong>What you're about to do:</strong> ${text}</div>`;

const sectionHappened = (text: string): string =>
  `<div class="section-happened"><strong>What just happened:</strong> ${text}</div>`;

const sectionMatters = (text: string): string =>
  `<div class="section-matters"><strong>Why it matters:</strong> ${text}</div>`;

const sectionUseCase = (text: string): string =>
  `<div class="section-usecase"><strong>When you'd use this:</strong> ${text}</div>`;

const sectionTradeoffs = (items: string[]): string =>
  `<div class="section-tradeoffs"><strong>Tradeoffs &amp; risks:</strong>
    <ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>
  </div>`;

// ── Hero ─────────────────────────────────────────────────

const renderHero = (): string => `
  <header class="cl-hero">
    <div class="cl-hero-main">
      <h1 class="cl-hero-title">VSS Gate</h1>
      <p class="cl-hero-sub">Feldman &amp; Pedersen VSS · Verifiable Secret Sharing</p>
      <p class="cl-hero-desc">Watch a cheating dealer poison Shamir shares undetected, then add Feldman and Pedersen commitments so every participant can verify their share before trusting it.</p>
    </div>
    <aside class="cl-hero-why" aria-label="Why it matters">
      <span class="cl-hero-why-label">WHY IT MATTERS</span>
      <p class="cl-hero-why-text">Plain Shamir shares can reconstruct a different secret without any warning. In this lab you can compare the result with the secret you entered. Feldman and Pedersen also let each holder check a share against the dealer’s published commitments.</p>
    </aside>
  </header>
  <aside class="challenge-callout" aria-label="Student challenge"><a href="#challenge">🎯 Challenge — write your own attack in Python and measure it →</a></aside>
  <nav class="exhibit-strip hero-nav" aria-label="Exhibits">
    <ol role="list">
      <li><a class="exhibit-strip-item" href="#the-picture"><span class="exhibit-strip-num" aria-hidden="true">01</span> The picture</a></li>
      <li><a class="exhibit-strip-item" href="#step-1"><span class="exhibit-strip-num" aria-hidden="true">02</span> Break Shamir</a></li>
      <li><a class="exhibit-strip-item" href="#step-2"><span class="exhibit-strip-num" aria-hidden="true">03</span> Feldman Fix</a></li>
      <li><a class="exhibit-strip-item" href="#step-3"><span class="exhibit-strip-num" aria-hidden="true">04</span> Pedersen Upgrade</a></li>
      <li><a class="exhibit-strip-item" href="#step-4"><span class="exhibit-strip-num" aria-hidden="true">05</span> Compare</a></li>
      <li><a class="exhibit-strip-item" href="#threat-model"><span class="exhibit-strip-num" aria-hidden="true">06</span> Threat model</a></li>
      <li><a class="exhibit-strip-item" href="#challenge"><span class="exhibit-strip-num" aria-hidden="true">07</span> Challenge</a></li>
    </ol>
  </nav>
`;

// ── Decision guide ───────────────────────────────────────

const renderDecisionGuide = (): string => `
  <section class="exhibit decision-guide">
    <h2>Which protocol do I need?</h2>
    <div class="decision-grid">
      <article class="decision-card">
        <h3>Shamir</h3>
        <p class="decision-when">When you trust the dealer completely.</p>
        <p class="decision-risk">If a share is wrong, exactly t distinct shares still determine a polynomial of degree at most t−1. Its value at zero can be the wrong secret.</p>
      </article>
      <article class="decision-card">
        <h3>Feldman</h3>
        <p class="decision-when">When participants need to verify shares and publishing g<sup>s</sup> is acceptable.</p>
        <p class="decision-risk">For a secret s, the public commitment lets an observer check a guess. Secrets with few possible values are especially exposed.</p>
      </article>
      <article class="decision-card">
        <h3>Pedersen</h3>
        <p class="decision-when">When you need share verification and secret hiding. Fresh, uniform blinding keeps the commitment independent of the secret.</p>
        <p class="decision-risk">Risk: requires an independent second generator h. If someone knows log_g(h), they can forge commitments.</p>
      </article>
    </div>
  </section>
`;

// ── Lab Controls ─────────────────────────────────────────

const renderSecretNote = (): string => {
  const parsed = parseSecretResult();
  if (!parsed.ok) {
    return `<p id="secret-note" class="callout warning" role="alert">
      <strong>Not a whole number.</strong> “${escapeHtml(state.secretInput)}” cannot be read as an integer, so the
      lab is sharing the fallback secret <span class="mono">1</span>. Every table, badge and reconstruction below
      describes that fallback, not what you typed.
    </p>`;
  }
  return `<p id="secret-note" class="muted">
    Sharing the secret <span class="mono">${short(mod(parsed.value, Q))}</span> — your input reduced mod
    <span class="mono">q</span>, which is the value the polynomial's constant term actually takes.
  </p>`;
};

const renderLabControls = (): string => `
  <section class="exhibit" id="lab-controls">
    <h2>Lab Controls</h2>
    <p class="muted">These settings apply to every step below. Change them and re-run any protocol.</p>
    <div class="controls-grid">
      <label for="secret-input">Secret (integer)
        <input id="secret-input" type="text" aria-describedby="secret-note" value="${escapeHtml(state.secretInput)}" />
      </label>
      <label for="threshold-input">Threshold t
        <input id="threshold-input" type="number" min="2" max="6" value="${state.threshold}" />
      </label>
      <label for="participants-input">Participants n
        <input id="participants-input" type="number" min="2" max="8" value="${state.participants}" />
      </label>
      <label for="deterministic-mode" class="checkbox-label">
        <input id="deterministic-mode" type="checkbox" ${state.deterministicMode ? 'checked' : ''} />
        Deterministic mode (reproducible runs)
      </label>
      <label for="deterministic-seed">Seed
        <input id="deterministic-seed" type="text" value="${escapeHtml(state.deterministicSeed)}" ${state.deterministicMode ? '' : 'disabled'} />
      </label>
      <label for="advanced-mode" class="checkbox-label">
        <input id="advanced-mode" type="checkbox" ${state.advancedMode ? 'checked' : ''} />
        Advanced mode (show internals)
      </label>
      <label for="cheat-enabled" class="checkbox-label">
        <input id="cheat-enabled" type="checkbox" ${state.cheatEnabled ? 'checked' : ''} />
        Cheating dealer (tamper with one share)
      </label>
      <label for="feldman-cheat-participant">Tampered participant
        <select id="feldman-cheat-participant">${Array.from({ length: state.participants }, (_, i) => i + 1)
          .map((i) => `<option value="${i}" ${state.cheatParticipant === i ? 'selected' : ''}>P${i}</option>`)
          .join('')}</select>
      </label>
    </div>
    ${renderSecretNote()}
  </section>
`;

// ── Verification table helper ────────────────────────────

const verificationRows = (
  rows: Array<{ participant: number; lhs: bigint; rhs: bigint; ok: boolean }>,
  cheatedParticipant: number | null
): string =>
  rows
    .map((v) => {
      const failFocus = !v.ok && cheatedParticipant === v.participant;
      return `
        <tr class="${v.ok ? 'row-pass' : 'row-fail'} ${failFocus ? 'row-focus' : ''}">
          <td>P${v.participant}</td>
          <td class="mono">${short(v.lhs)}</td>
          <td class="mono">${short(v.rhs)}</td>
          <td>${boolBadge(v.ok)}</td>
        </tr>
      `;
    })
    .join('');

// ── Visual intuition: shares are points on a curve ───────

// Small, *illustrative* coefficients — separate from the share-field values — so the
// polynomial can actually be drawn. a0 (the y-intercept at x = 0) is "the secret".
// Derived deterministically from the typed secret so the picture is stable.
const illustrativeCoeffs = (secretInput: string, threshold: number): number[] => {
  let h = 2166136261 >>> 0;
  for (const ch of secretInput) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const a0 = 2 + (h % 17); // secret in [2, 18]
  const coeffs = [a0];
  for (let j = 1; j < threshold; j += 1) {
    h = Math.imul(h ^ (j * 2654435761), 16777619) >>> 0;
    coeffs.push(1 + (h % 4)); // small slope / curvature in [1, 4]
  }
  return coeffs;
};

// Horner evaluation over the reals (for plotting only).
const evalReal = (coeffs: number[], x: number): number => {
  let acc = 0;
  for (let j = coeffs.length - 1; j >= 0; j -= 1) {
    acc = acc * x + coeffs[j];
  }
  return acc;
};

const renderShareCurve = (): string => {
  const t = Math.min(state.threshold, state.participants);
  const n = state.participants;
  const coeffs = illustrativeCoeffs(state.secretInput, t);
  const cheatP =
    state.cheatEnabled && state.cheatParticipant >= 1 && state.cheatParticipant <= n
      ? state.cheatParticipant
      : null;

  // Canvas geometry (viewBox units; scales responsively via CSS).
  const W = 540;
  const Hh = 320;
  const padL = 26;
  const padR = 18;
  const padT = 22;
  const padB = 38;
  const xMin = -0.6;
  const xMax = n + 0.6;

  // Sample the curve and gather y-extents.
  const SAMPLES = 240;
  const curve: Array<[number, number]> = [];
  for (let k = 0; k <= SAMPLES; k += 1) {
    const x = xMin + (xMax - xMin) * (k / SAMPLES);
    curve.push([x, evalReal(coeffs, x)]);
  }
  const shareY: number[] = [];
  for (let i = 1; i <= n; i += 1) {
    shareY.push(evalReal(coeffs, i));
  }
  const secretY = evalReal(coeffs, 0);

  const baseVals = [0, secretY, ...shareY, ...curve.map((p) => p[1])];
  const baseMax = Math.max(...baseVals);
  const baseMin = Math.min(...baseVals);
  const baseRange = Math.max(1, baseMax - baseMin);
  const bump = Math.max(2, baseRange * 0.26);

  let cheatHonest = 0;
  let cheatBad = 0;
  let yMax = baseMax;
  const yMin = baseMin;
  if (cheatP !== null) {
    cheatHonest = evalReal(coeffs, cheatP);
    cheatBad = cheatHonest + bump;
    yMax = Math.max(yMax, cheatBad);
  }
  const range = Math.max(1, yMax - yMin);
  const top = yMax + range * 0.1;
  const bottom = yMin - range * 0.08;

  const sx = (x: number): number =>
    padL + ((x - xMin) / (xMax - xMin)) * (W - padL - padR);
  const sy = (y: number): number =>
    Hh - padB - ((y - bottom) / (top - bottom)) * (Hh - padT - padB);
  const f = (v: number): string => v.toFixed(1);

  const curvePath = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${f(sx(p[0]))} ${f(sy(p[1]))}`)
    .join(' ');

  const baseY = sy(bottom);
  const xLabels = Array.from({ length: n }, (_, i) => {
    const x = sx(i + 1);
    return `<text x="${f(x)}" y="${f(baseY + 16)}" class="vz-axislabel" text-anchor="middle">P${i + 1}</text>`;
  }).join('');

  const sharePoints = shareY
    .map((y, i) => {
      const p = i + 1;
      if (cheatP === p) {
        return '';
      }
      return `<circle cx="${f(sx(p))}" cy="${f(sy(y))}" r="5.5" class="vz-share" />`;
    })
    .join('');

  const cheatLayer =
    cheatP === null
      ? ''
      : `
        <line x1="${f(sx(cheatP))}" y1="${f(sy(cheatHonest))}" x2="${f(sx(cheatP))}" y2="${f(sy(cheatBad))}"
              class="vz-deviation" />
        <circle cx="${f(sx(cheatP))}" cy="${f(sy(cheatHonest))}" r="5.5" class="vz-ghost" />
        <circle cx="${f(sx(cheatP))}" cy="${f(sy(cheatBad))}" r="6" class="vz-tampered" />
        <text x="${f(sx(cheatP))}" y="${f(sy(cheatBad) - 11)}" class="vz-tamperlabel" text-anchor="middle">tampered</text>
      `;

  const caption =
    cheatP === null
      ? `All ${n} points sit on one degree-${t - 1} curve. Any <strong>${t}</strong> of them pin it down exactly — and the secret is the curve's value at <span class="mono">x = 0</span>.`
      : `The dealer pushed <strong>P${cheatP}</strong>'s point <em>off</em> the curve. A participant holding a single plain Shamir share has no published commitment against which to check it. Feldman and Pedersen publish commitments to the curve, which is exactly what lets verification reject this point.`;

  return `
    <section class="exhibit curve-viz" id="the-picture" aria-labelledby="curve-viz-title">
      <h2 id="curve-viz-title">The picture: shares are points on a curve</h2>
      <p class="muted">
        A <span class="mono">t</span>-of-<span class="mono">n</span> sharing puts the secret at zero on a polynomial of degree at most <span class="mono">t−1</span>.
        Each participant gets one point on it. Adjust the controls above and watch the curve respond.
      </p>
      <figure class="curve-figure">
        <svg viewBox="0 0 ${W} ${Hh}" role="img"
             aria-label="Polynomial of degree ${t - 1} with ${n} share points${cheatP !== null ? `, participant P${cheatP}'s point tampered off the curve` : ''}, and the secret marked at x equals zero.">
          <line x1="${f(padL)}" y1="${f(baseY)}" x2="${f(W - padR)}" y2="${f(baseY)}" class="vz-axis" />
          <line x1="${f(sx(0))}" y1="${f(padT - 6)}" x2="${f(sx(0))}" y2="${f(baseY + 4)}" class="vz-axis vz-axis-y" />
          <path d="${curvePath}" class="vz-curve" fill="none" />
          ${sharePoints}
          ${cheatLayer}
          <line x1="${f(sx(0))}" y1="${f(sy(secretY))}" x2="${f(sx(0))}" y2="${f(baseY)}" class="vz-secretdrop" />
          <circle cx="${f(sx(0))}" cy="${f(sy(secretY))}" r="6.5" class="vz-secret" />
          <text x="${f(sx(0) + 9)}" y="${f(sy(secretY) - 8)}" class="vz-secretlabel" text-anchor="start">secret (x=0)</text>
          ${xLabels}
        </svg>
        <figcaption class="curve-caption">${caption}</figcaption>
      </figure>
      <div class="vz-legend" aria-hidden="true">
        <span class="vz-key"><span class="vz-dot vz-dot-share"></span>share point</span>
        <span class="vz-key"><span class="vz-dot vz-dot-secret"></span>secret</span>
        <span class="vz-key"><span class="vz-dot vz-dot-tamper"></span>tampered share</span>
      </div>
      <p class="curve-note muted">
        This picture uses a small illustrative secret derived from the text you enter. Its intercept can differ from your entered secret.
        The share tables use arithmetic modulo q, a 2047-bit prime. The commitments use a group modulo the 2048-bit prime p. In
        <strong>Step&nbsp;2</strong> you can open <em>“Watch the check work”</em> to see these same small numbers
        run through the actual Feldman equation, digit by digit.
      </p>
    </section>
  `;
};

// ── Readable-field teaching helpers ──────────────────────
//
// The curve picture is drawn from illustrativeCoeffs() — a small intercept a0
// (the secret) and a small slope a1. We reuse THOSE SAME small numbers as the
// polynomial for a legible instance of the *real* Feldman/Pedersen algebra over
// SMALL_P (2039). So the intercept you see on the curve is literally the number
// that flows through the verification equation below: one world, not two.

// Which participant is tampered on the curve (null if the cheating dealer is off
// or the index is out of range). Shared by the picture and the check panel so
// "point off curve" and "row fails" are the same event.
const activeCheatParticipant = (): number | null =>
  state.cheatEnabled && state.cheatParticipant >= 1 && state.cheatParticipant <= state.participants
    ? state.cheatParticipant
    : null;

// The small illustrative (secret, slope) pair driving both the curve and the
// readable-field arithmetic. Kept in [2, SMALL_Q) and mirrors illustrativeCoeffs.
const readableFieldPoly = (): { secret: bigint; slope: bigint } => {
  const c = illustrativeCoeffs(state.secretInput, 2);
  return { secret: BigInt(c[0]), slope: BigInt(c[1] ?? 1) };
};

// Split a decimal string into a leading part + a trailing "tail" (last k chars),
// so a mismatch can be highlighted where big/failed numbers actually diverge.
const splitTail = (v: bigint, k = 2): { head: string; tail: string } => {
  const s = v.toString();
  if (s.length <= k) {
    return { head: '', tail: s };
  }
  return { head: s.slice(0, s.length - k), tail: s.slice(-k) };
};

// Render a value with its trailing digits emphasized; when `danger` is set the
// tail is shown in the danger color to flag "this is where it diverges".
const tailMark = (v: bigint, danger: boolean): string => {
  const { head, tail } = splitTail(v);
  const cls = danger ? 'tail-bad' : 'tail-ok';
  return `<span class="mono">${escapeHtml(head)}<span class="${cls}">${escapeHtml(tail)}</span></span>`;
};

// HIGH: the verification equation, visibly decomposed for ONE participant in the
// readable field. LHS = g^y beside RHS built term by term (C_0^1 · C_1^i · …),
// with the mismatching tail highlighted when the share was tampered.
const renderCheckDecomposition = (): string => {
  const { secret, slope } = readableFieldPoly();
  const cheatP = activeCheatParticipant();
  // Show the check for the tampered participant when cheating is on, else P2.
  const idx = cheatP ?? Math.min(2, state.participants);
  const trace = feldmanSmallTrace(secret, slope, idx, cheatP === idx);
  const bad = !trace.ok;

  const termChain = trace.rhsTerms
    .map((term) => {
      const base = `C<sub>${term.j}</sub>`;
      const exp = term.exponent.toString();
      return `
        <div class="chk-term">
          <div class="chk-term-formula mono">${base}<sup>${escapeHtml(exp)}</sup></div>
          <div class="chk-term-sub muted">= ${term.commitment.toString()}<sup>${escapeHtml(exp)}</sup> = <strong>${term.factor.toString()}</strong></div>
          <div class="chk-term-partial muted">running product → <span class="mono">${term.partial.toString()}</span></div>
        </div>
      `;
    })
    .join('<div class="chk-mul" aria-hidden="true">×</div>');

  const verdict = bad
    ? `<p class="chk-verdict chk-verdict-bad"><strong>These differ.</strong> P${idx}'s share was bumped to
        <span class="mono">y = ${trace.shareValue}</span>, but the committed curve says it must be
        <span class="mono">f(${idx}) = ${trace.honestValue}</span>. Since <span class="mono">y ≠ f(${idx})</span>,
        <span class="mono">g<sup>y</sup></span> can't equal the product the commitments force — the highlighted tail
        is where they part ways. That inequality <em>is</em> the rejection.</p>`
    : `<p class="chk-verdict chk-verdict-ok"><strong>They match.</strong> P${idx}'s share
        <span class="mono">y = ${trace.shareValue}</span> equals <span class="mono">f(${idx})</span>, so
        <span class="mono">g<sup>y</sup></span> lands on exactly the value the commitments reconstruct. Turn on the
        cheating dealer above and re-open this panel to watch the two sides split apart.</p>`;

  return `
    <details class="details-block teaching-panel" id="feldman-check-decomp">
      <summary>Watch the check work (readable numbers)</summary>
      <div class="teaching-body">
        <p class="muted">
          Same Feldman equation as the table above — <span class="mono">g<sup>y<sub>i</sub></sup> = ∏ C<sub>j</sub><sup>i<sup>j</sup></sup></span> —
          but run in a tiny prime field (<span class="mono">p = ${SMALL_P}</span>) so every number is readable.
          The intercept <span class="mono">${secret}</span> is the very “secret” drawn on the curve above;
          the slope is <span class="mono">${slope}</span>. We check <strong>participant P${idx}</strong>.
        </p>

        <div class="chk-columns">
          <section class="chk-side" aria-label="Left-hand side">
            <h4 class="chk-h">LHS — what P${idx} actually holds</h4>
            <p class="chk-formula mono">g<sup>y</sup> = ${SMALL_G}<sup>${trace.shareValue}</sup> mod ${SMALL_P}</p>
            <p class="chk-big ${bad ? 'chk-big-bad' : 'chk-big-ok'}">${tailMark(trace.lhs, bad)}</p>
          </section>

          <div class="chk-eq ${bad ? 'chk-eq-bad' : 'chk-eq-ok'}" aria-hidden="true">${bad ? '≠' : '='}</div>

          <section class="chk-side" aria-label="Right-hand side">
            <h4 class="chk-h">RHS — what the commitments force</h4>
            <div class="chk-chain">${termChain}</div>
            <p class="chk-big chk-big-ok">= ${tailMark(trace.rhs, false)}</p>
          </section>
        </div>

        ${verdict}

        <p class="muted chk-foot">
          Nothing here is faked or weakened: these are the identical formulas the 2048-bit table runs, just small
          enough to read. The failure you can see in four digits here is the same failure hiding inside the giant
          integers above.
        </p>
      </div>
    </details>
  `;
};

// MEDIUM: three-stage homomorphism panel. a_j → C_j = g^(a_j), then the
// commitments recombined at index i land exactly on g^(f(i)). Exposes WHY the
// check works: g^(a+b) = g^a · g^b makes exponent arithmetic mirror evaluation.
const renderHomomorphismPanel = (): string => {
  const { secret, slope } = readableFieldPoly();
  const idx = Math.min(2, state.participants);
  const h = feldmanHomomorphism(secret, slope, idx);
  const i = BigInt(idx);

  const stage1 = h.coefficients
    .map(
      (a, j) => `
      <div class="hz-node">
        <div class="hz-label mono">a<sub>${j}</sub> = ${a}</div>
        <div class="hz-arrow" aria-hidden="true">→ g<sup>a<sub>${j}</sub></sup> →</div>
        <div class="hz-label hz-commit mono">C<sub>${j}</sub> = ${h.commitments[j]}</div>
      </div>`
    )
    .join('');

  const stage2 = h.terms
    .map(
      (t) =>
        `<span class="hz-factor mono">C<sub>${t.j}</sub><sup>${t.exponent}</sup> = ${t.factor}</span>`
    )
    .join('<span class="hz-times" aria-hidden="true">·</span>');

  return `
    <details class="details-block teaching-panel" id="feldman-homomorphism">
      <summary>Why the equation is even true (the homomorphism)</summary>
      <div class="teaching-body">
        <p class="muted">
          The whole trick is one identity: <span class="mono">g<sup>a+b</sup> = g<sup>a</sup>·g<sup>b</sup></span>.
          Because exponents add when you multiply powers of <span class="mono">g</span>, committing to each
          coefficient and recombining reproduces <em>evaluating the polynomial</em> — in the exponent. Same readable
          field (<span class="mono">p = ${SMALL_P}</span>), checking P${idx}.
        </p>

        <ol class="hz-stages">
          <li class="hz-stage">
            <span class="hz-stagenum">1</span>
            <div>
              <h4 class="chk-h">Commit to each coefficient</h4>
              <div class="hz-nodes">${stage1}</div>
            </div>
          </li>
          <li class="hz-stage">
            <span class="hz-stagenum">2</span>
            <div>
              <h4 class="chk-h">Recombine at the index <span class="mono">i = ${idx}</span></h4>
              <p class="hz-line">${stage2} <span class="hz-times" aria-hidden="true">=</span>
                <span class="hz-result mono">${h.recombined}</span></p>
            </div>
          </li>
          <li class="hz-stage">
            <span class="hz-stagenum">3</span>
            <div>
              <h4 class="chk-h">…which is exactly <span class="mono">g<sup>f(${idx})</sup></span></h4>
              <p class="hz-line">
                f(${idx}) = ${h.fOfI}, so g<sup>f(${idx})</sup> = <span class="hz-result mono">${h.gPowFofI}</span>
                <span class="hz-check ${h.match ? 'hz-check-ok' : ''}">${h.match ? '✓ they land on the same value' : ''}</span>
              </p>
              <p class="muted">
                Raising each commitment to a power of the index and multiplying them <em>is</em> polynomial
                evaluation carried out one level up, inside the exponent. That is why comparing
                <span class="mono">g<sup>y</sup></span> to the recombined commitments verifies a share — no magic,
                just <span class="mono">g<sup>a+b</sup> = g<sup>a</sup>·g<sup>b</sup></span>.
              </p>
            </div>
          </li>
        </ol>
      </div>
    </details>
  `;
};

// MEDIUM: Pedersen equivocation widget. One commitment C_0 opens to MANY secrets,
// each with its own randomness — so the commitment reveals nothing. Demonstrated,
// not asserted.
const renderEquivocationPanel = (): string => {
  const { secret } = readableFieldPoly();
  const realR = mod(secret * 17n + 42n, SMALL_Q); // a fixed, reproducible "real" randomness
  const candidates = [secret, mod(secret + 100n, 97n) + 2n, mod(secret + 400n, 97n) + 2n, 7n]
    // de-dup while preserving order
    .filter((v, i, a) => a.findIndex((x) => x === v) === i);
  const { commitment, openings } = pedersenAlternateOpenings(secret, realR, candidates);

  const rows = openings
    .map(
      (o) => `
        <tr class="${o.isReal ? 'equiv-real' : ''}">
          <td class="mono">${o.secret}${o.isReal ? ' <span class="equiv-tag">real</span>' : ''}</td>
          <td class="mono">${o.randomness}</td>
          <td class="mono">${o.commitment}</td>
        </tr>`
    )
    .join('');

  return `
    <details class="details-block teaching-panel" id="pedersen-equivocation">
      <summary>What secret could this commitment be? (hiding, demonstrated)</summary>
      <div class="teaching-body">
        <p class="muted">
          Pedersen's commitment is <span class="mono">C = g<sup>s</sup>·h<sup>r</sup></span>. The blinding
          <span class="mono">r</span> means that for <em>any</em> secret you name, there is a matching
          <span class="mono">r</span> producing the <strong>exact same</strong> commitment. So the commitment alone
          has the same distribution for every secret when the blinder is uniform and independent. Below, one published commitment
          <span class="mono">C = ${commitment}</span> (readable field <span class="mono">p = ${SMALL_P}</span>) is
          opened to several different secrets:
        </p>

        <div class="table-wrap" tabindex="0" role="region" aria-label="Pedersen equivocation openings">
          <table>
            <thead>
              <tr>
                <th scope="col">Claimed secret s</th>
                <th scope="col">Required randomness r</th>
                <th scope="col">g<sup>s</sup>·h<sup>r</sup> mod ${SMALL_P}</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>

        <p class="chk-verdict chk-verdict-ok">
          <strong>Every row yields the identical commitment ${commitment}.</strong> An observer holding only
          <span class="mono">C</span> sees a value consistent with every secret. With fresh, uniform blinding,
          each secret gives that commitment the same probability. That is <em>information-theoretic hiding</em>.
        </p>
        <p class="muted chk-foot">
          We can compute these alternate openings only because this illustrative field publishes
          <span class="mono">log<sub>g</sub>(h) = ${SMALL_H_EXP}</span>. In a real deployment nobody knows that
          value. Finding a second opening would require solving for that log, which is the assumption behind
          computational <em>binding</em>.
        </p>
      </div>
    </details>
  `;
};

// ── Step 1: Break Shamir ─────────────────────────────────

const renderStepOne = (): string => {
  const secret = parseSecret();
  const shamirCheat = state.shamirCheatEnabled ? state.shamirCheatParticipant : null;
  const shamirCacheKey = [
    secret.toString(),
    shamirCheat?.toString() ?? 'none',
    state.deterministicMode ? 'det' : 'rand',
    state.deterministicSeed
  ].join('|');

  if (!state.shamirCache || state.shamirCache.key !== shamirCacheKey) {
    state.shamirCache = {
      key: shamirCacheKey,
      result: shamirDemoWithOptions(secret, shamirCheat, deterministicOptions())
    };
  }

  const shamir = state.shamirCache.result;
  const reconstructedOk = shamir.reconstructed === mod(secret, Q);

  return `
    <section class="exhibit lab-step" id="step-1">
      <span class="step-number">Step 1</span>
      <h2>Break Shamir</h2>

      ${sectionAbout(
        'Run a Shamir secret-sharing round where the dealer cheats — flipping one participant\'s share. ' +
        'Watch what happens when the group tries to reconstruct the secret.'
      )}

      <div class="controls-grid">
        <label for="shamir-cheat-participant">Tampered participant
          <select id="shamir-cheat-participant">${[1, 2, 3, 4]
            .map((i) => `<option value="${i}" ${state.shamirCheatParticipant === i ? 'selected' : ''}>P${i}</option>`)
            .join('')}</select>
        </label>
        <label for="shamir-cheat-enabled" class="checkbox-label">
          <input id="shamir-cheat-enabled" type="checkbox" ${state.shamirCheatEnabled ? 'checked' : ''} />
          Cheating dealer
        </label>
      </div>

      <div class="table-wrap" tabindex="0" role="region" aria-label="Shamir shares table">
        <table>
          <thead><tr><th>Participant</th><th>Share value</th></tr></thead>
          <tbody>${shamir.shares
            .map((s) => `<tr><td>P${s.participant}</td><td class="mono">${short(s.value)}</td></tr>`)
            .join('')}</tbody>
        </table>
      </div>

      <div class="result-block ${reconstructedOk ? 'result-ok' : 'result-bad'}">
        <p>
          Reconstruction from {P${shamir.subset[0].participant}, P${shamir.subset[1].participant}} →
          <span class="mono">${short(shamir.reconstructed)}</span>
        </p>
        <p>Expected: <span class="mono">${short(mod(secret, Q))}</span></p>
        <p>${reconstructedOk
          ? 'Reconstruction matched the entered secret. This pair contains two honest shares.'
          : 'Reconstruction returned a different value. The lab detects the mismatch by comparing it with the entered secret. These two shares alone give no warning.'
        }</p>
      </div>

      ${sectionHappened(
        'Shamir shares are just polynomial evaluations. There\'s no checksum, no commitment — nothing for a participant to verify. ' +
        'One participant cannot check whether the dealer gave everyone points on the same polynomial.'
      )}

      ${sectionMatters(
        'In any protocol where participants contribute to a group key (e.g., threshold wallets, DKG), ' +
        'undetectable cheating means the entire ceremony can be silently poisoned.'
      )}

      ${sectionUseCase(
        'Plain Shamir is fine when you <em>fully trust the dealer</em> — for example, splitting your own backup key across your own devices.'
      )}

      ${sectionTradeoffs([
        'Smallest share size (1 field element per share).',
        'Zero overhead — no commitments, no extra computation.',
        'With exactly the threshold number of shares, interpolation returns a value even when one share is wrong.',
      ])}

      <button class="copy-btn" type="button" data-copy="${escapeHtml(
        JSON.stringify(
          shamir.shares.map((s) => ({ participant: s.participant, share: s.value.toString() })),
          null,
          2
        )
      )}">Copy shares</button>
    </section>
  `;
};

// ── Step 2: Feldman Fix ──────────────────────────────────

const renderStepTwo = (): string => {
  const run = state.feldmanRun;

  return `
    <section class="exhibit lab-step" id="step-2">
      <span class="step-number">Step 2</span>
      <h2>Feldman Fix</h2>

      ${sectionAbout(
        'Run Feldman VSS: the dealer publishes commitments g^(a_j). Each participant checks their share ' +
        'against these commitments <em>before</em> reconstruction. Toggle the cheating dealer to see it caught.'
      )}

      <button id="run-feldman" type="button">Run Feldman Verification</button>

      ${
        !run
          ? '<p class="muted">Click the button above to generate shares and verify them.</p>'
          : `
            <div class="table-wrap" tabindex="0" role="region" aria-label="Feldman verification results">
              <table>
                <thead><tr><th>P</th><th>LHS g^(y_i)</th><th>RHS ∏C_j^(i^j)</th><th>Result</th></tr></thead>
                <tbody>${verificationRows(run.verification, run.cheatedParticipant)}</tbody>
              </table>
            </div>

            <div class="result-block ${run.verification.every(v => v.ok) ? 'result-ok' : 'result-bad'}">
              ${run.verification.some((v) => !v.ok)
                ? `<p><strong>Caught.</strong> The tampered share failed verification — participants reject it before reconstruction.</p>
                   <p class="result-bridge">This is the same event as the curve above: <strong>P${run.cheatedParticipant}</strong>'s
                   point sits <em>off</em> the published curve, so its row here fails. Open
                   <em>“Watch the check work”</em> below to see exactly which digits refuse to match.</p>`
                : '<p><strong>All shares verified.</strong> Every participant confirmed their share matches the committed polynomial.</p>'
              }
            </div>

            ${renderCheckDecomposition()}
            ${renderHomomorphismPanel()}

            ${sectionHappened(
              'The dealer published g^(a_0), g^(a_1), ... as commitments. Each participant computed g^(y_i) (their share exponentiated) ' +
              'and compared it against the product of commitments raised to powers of their index. A mismatch means tampering.'
            )}

            ${sectionMatters(
              'Feldman turns Shamir from "trust the dealer" into "verify then trust". ' +
              'This is the standard building block for verifiable DKG protocols used in threshold ECDSA and BLS signatures.'
            )}

            ${sectionUseCase(
              'Use Feldman when participants need to verify shares and g^s is intended to be public, as in a threshold signing key.'
            )}

            ${sectionTradeoffs([
              'The public value C_0 = g^s confirms or rules out a candidate secret. Recovering a uniformly random field element requires solving a discrete logarithm.',
              'Adds t group elements of public data (the commitments).',
              'Standard reference: Feldman, "A Practical Scheme for Non-interactive Verifiable Secret Sharing," FOCS 1987.',
            ])}

            <details class="details-block">
              <summary>Internals</summary>
              <div class="grid-2">
                <div class="table-wrap">
                  <table>
                    <thead><tr><th>C_j</th><th>Value</th></tr></thead>
                    <tbody>${run.commitments.map((c, i) => `<tr><td>C${i}</td><td class="mono">${short(c)}</td></tr>`).join('')}</tbody>
                  </table>
                </div>
                <div class="table-wrap">
                  <table>
                    <thead><tr><th>P</th><th>Share</th></tr></thead>
                    <tbody>${run.shares.map((s) => `<tr><td>P${s.participant}</td><td class="mono">${short(s.value)}</td></tr>`).join('')}</tbody>
                  </table>
                </div>
              </div>
              ${
                state.advancedMode
                  ? `<p class="mono">coefficients: ${run.coefficients.map((c, i) => `a${i}=${short(c)}`).join(', ')}</p>`
                  : '<p class="muted">Enable Advanced mode to see coefficients.</p>'
              }
              <button class="copy-btn" type="button" data-copy="${escapeHtml(
                JSON.stringify(
                  {
                    coefficients: run.coefficients.map((x) => x.toString()),
                    commitments: run.commitments.map((x) => x.toString()),
                    shares: run.shares.map((x) => ({ participant: x.participant, share: x.value.toString() }))
                  },
                  null,
                  2
                )
              )}">Copy Feldman data</button>
            </details>
          `
      }
    </section>
  `;
};

// ── Step 3: Pedersen Upgrade ─────────────────────────────

const renderStepThree = (): string => {
  const run = state.pedersenRun;

  return `
    <section class="exhibit lab-step" id="step-3">
      <span class="step-number">Step 3</span>
      <h2>Pedersen Upgrade</h2>

      ${sectionAbout(
        'Run Pedersen VSS: the dealer adds blinding randomness so that commitments hide the secret ' +
        'while still allowing share verification. The equation becomes g^(s_i) · h^(r_i) = ∏C_j^(i^j).'
      )}

      <div class="callout warning">
        <strong>Demo integrity note:</strong> This lab derives h deterministically from g,
        so log_g(h) may be known. A real deployment requires h chosen so that <em>no one</em> knows log_g(h).
      </div>

      <button id="run-pedersen" type="button">Run Pedersen Verification</button>

      ${
        !run
          ? '<p class="muted">Click the button above to generate blinded shares and verify them.</p>'
          : `
            <div class="table-wrap" tabindex="0" role="region" aria-label="Pedersen verification results">
              <table>
                <thead><tr><th>P</th><th>LHS g^s · h^r</th><th>RHS ∏C_j^(i^j)</th><th>Result</th></tr></thead>
                <tbody>${verificationRows(run.verification, run.cheatedParticipant)}</tbody>
              </table>
            </div>

            <div class="result-block ${run.verification.every(v => v.ok) ? 'result-ok' : 'result-bad'}">
              ${run.verification.some((v) => !v.ok)
                ? '<p><strong>Caught.</strong> The tampered share was detected even with blinded commitments.</p>'
                : '<p><strong>All shares verified.</strong> Blinded commits hide the secret while proving share correctness.</p>'
              }
            </div>

            ${sectionHappened(
              'The dealer built two polynomials f(x) for the secret and r(x) for randomness. ' +
              'Commitments C_j = g^(f_j) · h^(r_j) hide individual coefficients. ' +
              'Each participant checks g^(s_i) · h^(r_i) against the committed values.'
            )}

            ${sectionMatters(
              '<span id="pedersen-privacy">' + (state.deterministicMode
                ? 'This run uses a public seed to make its coefficients and blinders reproducible. Use random mode for the privacy guarantee.'
                : 'This run uses fresh, uniform blinding. The distribution of each public commitment is the same for every secret.') + '</span>'
            )}

            ${renderEquivocationPanel()}

            ${sectionUseCase(
              'Use Pedersen when the secret itself is sensitive and must not leak through the commitment scheme — ' +
              'e.g., private key shares in a threshold signing ceremony where observers should learn nothing.'
            )}

            ${sectionTradeoffs([
              'Two field elements per share (s_i, r_i) instead of one — doubles share size.',
              'Requires a second generator h with unknown discrete log relative to g.',
              'If log_g(h) is known, the binding property breaks and a dealer can equivocate.',
              'Standard reference: Pedersen, "Non-Interactive and Information-Theoretic Secure Verifiable Secret Sharing," CRYPTO 1991.',
            ])}

            <details class="details-block">
              <summary>Internals</summary>
              <div class="grid-2">
                <div class="table-wrap">
                  <table>
                    <thead><tr><th>C_j</th><th>Value</th><th>Delta</th></tr></thead>
                    <tbody>
                      ${run.commitments
                        .map((c, i) => {
                          const changed = state.pedersenPrevCommitments ? state.pedersenPrevCommitments[i] !== c : false;
                          const delta = state.pedersenPrevCommitments ? (changed ? 'changed' : 'same') : 'first run';
                          return `<tr><td>C${i}</td><td class="mono">${short(c)}</td><td>${delta}</td></tr>`;
                        })
                        .join('')}
                    </tbody>
                  </table>
                </div>
                <div class="table-wrap">
                  <table>
                    <thead><tr><th>P</th><th>Share pair (s, r)</th></tr></thead>
                    <tbody>${run.shares.map((s) => `<tr><td>P${s.participant}</td><td class="mono">(${short(s.s)}, ${short(s.r)})</td></tr>`).join('')}</tbody>
                  </table>
                </div>
              </div>
              ${
                state.advancedMode
                  ? `<p class="mono">f(x): ${run.fCoefficients.map((c, i) => `f${i}=${short(c)}`).join(', ')}</p>
                     <p class="mono">r(x): ${run.rCoefficients.map((c, i) => `r${i}=${short(c)}`).join(', ')}</p>`
                  : '<p class="muted">Enable Advanced mode to see f(x) and r(x) coefficients.</p>'
              }
              <button class="copy-btn" type="button" data-copy="${escapeHtml(
                JSON.stringify(
                  {
                    fCoefficients: run.fCoefficients.map((x) => x.toString()),
                    rCoefficients: run.rCoefficients.map((x) => x.toString()),
                    commitments: run.commitments.map((x) => x.toString()),
                    shares: run.shares.map((x) => ({ participant: x.participant, s: x.s.toString(), r: x.r.toString() }))
                  },
                  null,
                  2
                )
              )}">Copy Pedersen data</button>
            </details>
          `
      }
    </section>
  `;
};

// ── Step 4: Compare ──────────────────────────────────────

const renderStepFour = (): string => {
  const field = state.sideBySideFeldman;
  const ped = state.sideBySidePedersen;

  return `
    <section class="exhibit lab-step" id="step-4">
      <span class="step-number">Step 4</span>
      <h2>Side-by-Side Comparison</h2>

      ${sectionAbout(
        'Run both protocols with the same secret and threshold to directly compare commitment structure, ' +
        'verification behavior, and security properties.'
      )}

      <p class="muted" id="compare-scope">
        Both runs here use <strong>honest shares</strong>, whatever the “Cheating dealer” toggle says, and the same
        secret polynomial f(x) — so the badges below isolate the difference between the two constructions rather
        than reporting on a tamper. Steps 2 and 3 are where the tampered share is caught.
      </p>

      <button id="run-compare" type="button">Compare Feldman vs. Pedersen</button>

      ${
        !field || !ped
          ? '<p class="muted">Click the button to run both protocols and populate the comparison.</p>'
          : `
            <div class="grid-2">
              <article class="card">
                <h3>Feldman</h3>
                <p class="equation">g^(y_i) = ∏C_j^(i^j)</p>
                <p>${field.verification.every((x) => x.ok)
                  ? '<span class="badge pass">All verified</span>'
                  : '<span class="badge fail">Verification failed</span>'
                }</p>
              </article>
              <article class="card">
                <h3>Pedersen</h3>
                <p class="equation">g^(s_i) · h^(r_i) = ∏C_j^(i^j)</p>
                <p>${ped.verification.every((x) => x.ok)
                  ? '<span class="badge pass">All verified</span>'
                  : '<span class="badge fail">Verification failed</span>'
                }</p>
              </article>
            </div>

            <div class="table-wrap" tabindex="0" role="region" aria-label="Protocol comparison table">
              <table>
                <thead><tr><th>Property</th><th>Feldman</th><th>Pedersen</th></tr></thead>
                <tbody>
                  <tr><td>Commitment form</td><td class="mono">g^(a_j)</td><td class="mono">g^(a_j) · h^(r_j)</td></tr>
                  <tr><td>Hiding</td><td>Public g^s lets an observer check a guess</td><td>Information-theoretic hiding with fresh, uniform blinding</td></tr>
                  <tr><td>Binding</td><td>Perfect (g^a fixes a uniquely)</td><td>Computational (rests on unknown log_g h)</td></tr>
                  <tr><td>Setup assumption</td><td>Group parameters only</td><td>Independent h with unknown log_g(h)</td></tr>
                  <tr><td>Share size</td><td>1 field element</td><td>2 field elements</td></tr>
                  <tr><td>Use when</td><td>g^s can be public</td><td>The commitment must hide s</td></tr>
                </tbody>
              </table>
            </div>

            ${sectionHappened(
              'Both protocols verified shares against public commitments. ' +
              'Feldman\'s commitments expose the secret; Pedersen\'s commitments hide it. ' +
              'The tradeoff is an extra generator assumption and doubled share size.'
            )}

            ${sectionMatters(
              'Choosing between Feldman and Pedersen is a real engineering decision in threshold cryptography systems. ' +
              'The wrong choice either leaks secrets unnecessarily or adds complexity without benefit.'
            )}

            <div class="callout warning">
              <strong>Demo note:</strong> This lab derives h deterministically. In production, h must come from
              a verifiable random process (e.g., hash-to-curve) so no party knows log_g(h).
            </div>
          `
      }
    </section>
  `;
};

// ── Threat Model ─────────────────────────────────────────

const renderThreatModel = (): string => `
  <section class="exhibit threat-model" id="threat-model">
    <h2>Threat Model &amp; Assumptions</h2>
    <div class="grid-2">
      <article class="card">
        <h3>Attacker capabilities</h3>
        <ul>
          <li>Dishonest dealer distributes tampered shares.</li>
          <li>Passive observer sees all public commitments.</li>
          <li>Colluding minority (fewer than t parties) attempts reconstruction.</li>
        </ul>
      </article>
      <article class="card">
        <h3>What's protected</h3>
        <ul>
          <li>In both schemes, t valid shares at distinct participant indices reconstruct the secret.</li>
          <li><strong>Feldman:</strong> shares are verifiable. The public commitment g<sup>s</sup> can distinguish candidate secrets even before shares are disclosed.</li>
          <li><strong>Pedersen:</strong> with fresh, independent uniform nonconstant coefficients and blinders, the commitments and fewer than t shares reveal no information about the secret.</li>
        </ul>
      </article>
      <article class="card">
        <h3>What's NOT protected</h3>
        <ul>
          <li>Availability — a malicious participant can refuse to contribute.</li>
          <li>Side channels — timing, memory access patterns, etc.</li>
          <li>This demo computes h from a public exponent of g. Pedersen's binding guarantee requires that exponent to be unknown.</li>
        </ul>
      </article>
      <article class="card">
        <h3>Disclaimer</h3>
        <ul>
          <li>This is an <strong>educational tool only</strong>. Do not use this code in production.</li>
          <li>BigInt arithmetic is not constant-time. Real implementations need side-channel protection.</li>
          <li>No formal audit has been performed on this implementation.</li>
        </ul>
      </article>
    </div>
  </section>
`;

// ── Crypto Parameters (collapsed by default) ─────────────

const renderParameters = (): string => `
  <details class="exhibit details-block" id="crypto-params">
    <summary><h2 style="display:inline; cursor:pointer;">Crypto Parameters</h2></summary>
    <div class="grid-2" style="padding: 0.8rem;">
      <article class="card">
        <h3>Group</h3>
        <p class="mono">p = ${short(P)}</p>
        <p class="mono">q = (p−1)/2 = ${short(Q)}</p>
        <p class="mono">g = ${G.toString()}, h = ${short(H)}</p>
        <p class="muted">RFC 3526 Group 14 (2048-bit safe prime). g = 4 generates a subgroup of order q.</p>
        <button class="copy-btn" type="button" data-copy="${escapeHtml(
          JSON.stringify({ p: P.toString(), q: Q.toString(), g: G.toString(), h: H.toString() }, null, 2)
        )}">Copy parameters</button>
      </article>
      <article class="card">
        <h3>Why these values</h3>
        <ul>
          <li><strong>p is a safe prime:</strong> (p−1)/2 is also prime, giving a large prime-order subgroup.</li>
          <li><strong>g = 4 = 2²:</strong> squaring canonical generator 2 lands in the order-q subgroup.</li>
          <li><strong>h derived from g:</strong> deterministic for reproducibility. In production, use hash-to-curve or a CRS.</li>
        </ul>
      </article>
      <article class="card">
        <h3>Randomness</h3>
        <p>
          In random mode, polynomial coefficients above the constant term and blinding factors come from
          <code>crypto.getRandomValues</code> only. There is no fallback: if Web Crypto is
          unavailable the lab halts with an explanation rather than substituting
          <code>Math.random()</code>.
          Random-mode coefficients and every Pedersen blinder are sampled uniformly
          over the full scalar field [0, q), including zero. Even the highest-degree
          coefficient may be zero; forcing it nonzero changes the sharing distribution.
        </p>
        <p class="muted">
          That matters more here than almost anywhere. Predictable coefficients let an attacker
          recover the secret from fewer than <em>t</em> shares, and no Feldman or Pedersen check
          would notice — the commitments would still match the shares, so every badge on this page
          would stay green while the secret leaked. Verifiable sharing verifies the dealer's
          arithmetic, not the dealer's entropy.
        </p>
        <p class="muted">
          The <strong>deterministic</strong> toggle in the lab controls is the one exception, and it
          is explicit: it seeds a reproducible generator so a walkthrough replays identically. Runs
          made in that mode are for reading, not for secrecy.
        </p>
      </article>
    </div>
  </details>
`;

// ── Learning path ────────────────────────────────────────

const renderLearningPath = (): string => `
  <section class="exhibit">
    <h2>Where to go next</h2>
    <ul class="learning-list">
      <li><strong>DKG (Distributed Key Generation):</strong> Combine VSS with interactive protocols so <em>no single dealer</em> exists.</li>
      <li><strong>Threshold ECDSA / BLS:</strong> Use Feldman or Pedersen VSS as the share-distribution layer for threshold signatures.</li>
      <li><strong>Proactive secret sharing:</strong> Periodically refresh shares so a slow adversary can't accumulate enough.</li>
      <li><strong>MPC (Multi-Party Computation):</strong> VSS is a building block for general secure computation protocols.</li>
    </ul>
    <div class="references">
      <h3>References</h3>
      <ul>
        <li>Shamir, "How to Share a Secret," Communications of the ACM, 1979.</li>
        <li>Feldman, "A Practical Scheme for Non-interactive Verifiable Secret Sharing," FOCS 1987.</li>
        <li>Pedersen, "Non-Interactive and Information-Theoretic Secure Verifiable Secret Sharing," CRYPTO 1991.</li>
      </ul>
    </div>
  </section>
`;

// ── Exhibit strip ────────────────────────────────────────

/**
 * The exhibit strip is a jump menu: each link scrolls to its section, whose
 * scroll-margin-top clears the sticky top bar. While the page scrolls, the link
 * of the section being read carries aria-current="true", which the strip
 * underlines in the accent. A repaint rebuilds the strip, so this runs after
 * every render as well as on scroll.
 */
const markExhibitStrip = (): void => {
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.exhibit-strip-item'));
  const targets = links.map((link) => document.getElementById((link.getAttribute('href') ?? '').slice(1)));
  if (links.length === 0 || targets.some((target) => !target)) return;
  let current = 0;
  targets.forEach((target, i) => {
    if (target && target.getBoundingClientRect().top <= 120) current = i;
  });
  links.forEach((link, i) => {
    if (i === current) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
};

// ── Render ───────────────────────────────────────────────

const render = (): void => {
  state.theme = getTheme();

  // A render() replaces all of #app, which would drop focus from whatever input
  // triggered it — making text/number fields impossible to type into (one char
  // per click). Capture the focused control + caret, then restore them after.
  const activeEl = document.activeElement as HTMLElement | null;
  const focusId = activeEl && activeEl.id && app.contains(activeEl) ? activeEl.id : null;
  let selStart: number | null = null;
  let selEnd: number | null = null;
  if (focusId) {
    try {
      const input = activeEl as HTMLInputElement;
      selStart = input.selectionStart;
      selEnd = input.selectionEnd;
    } catch {
      // e.g. number inputs throw on selectionStart access — refocus without caret.
      selStart = null;
    }
  }

  app.innerHTML = `
    <main class="shell" id="main-content" role="main">
      ${renderHero()}
      ${renderDecisionGuide()}
      ${renderLabControls()}
      ${renderShareCurve()}
      ${renderStepOne()}
      ${renderStepTwo()}
      ${renderStepThree()}
      ${renderStepFour()}
      ${renderThreatModel()}
      ${renderParameters()}
      ${renderLearningPath()}
    </main>
  `;

  // Generated tables are header-row only; tag every <th> as a column header so
  // assistive tech announces "Column, P3" etc. (WCAG 1.3.1).
  app.querySelectorAll('th:not([scope])').forEach((th) => th.setAttribute('scope', 'col'));

  bindEvents();
  markExhibitStrip();

  if (focusId) {
    const restored = document.getElementById(focusId) as HTMLInputElement | null;
    if (restored) {
      restored.focus();
      if (selStart !== null && selEnd !== null && typeof restored.setSelectionRange === 'function') {
        try {
          restored.setSelectionRange(selStart, selEnd);
        } catch {
          // setSelectionRange is invalid for number/checkbox inputs — ignore.
        }
      }
    }
  }
};

// Push a message to the persistent live region. Re-setting identical text won't
// re-announce, so we nudge it with a leading space toggle for repeat actions.
let lastAnnounce = '';
const announce = (message: string): void => {
  const el = document.getElementById('sr-status');
  if (!el) {
    return;
  }
  el.textContent = message === lastAnnounce ? `${message} ` : message;
  lastAnnounce = message;
};

const copyText = async (content: string): Promise<void> => {
  await navigator.clipboard.writeText(content);
};

/**
 * Drop every completed protocol run.
 *
 * A verification table is a statement about one exact configuration: this
 * secret, this threshold t, these n participants, and this cheating-dealer
 * setting. Only the secret / determinism / seed controls used to clear it, so
 * moving t, n, the "Cheating dealer" checkbox or the tampered-participant
 * selector left the old table standing — including the "Caught." verdict and
 * its claim that the failing row is "the same event as the curve above", while
 * the curve and the "Watch the check work" panel (both computed live from the
 * controls) had already moved to the new setting. Two panels in the same paint
 * described different runs, and one of them said so explicitly.
 */
const clearRuns = (): void => {
  state.feldmanRun = null;
  state.pedersenRun = null;
  state.sideBySideFeldman = null;
  state.sideBySidePedersen = null;
  state.pedersenPrevCommitments = null;
  state.shamirCache = null;
};

const bindEvents = (): void => {
  const secretInput = document.querySelector<HTMLInputElement>('#secret-input');
  secretInput?.addEventListener('input', () => {
    update(() => {
      state.secretInput = secretInput.value;
      clearRuns();
    });
  });

  const thresholdInput = document.querySelector<HTMLInputElement>('#threshold-input');
  thresholdInput?.addEventListener('input', () => {
    update(() => {
      state.threshold = clampPositiveInt(thresholdInput.value, state.threshold, 2, 6);
      if (state.threshold > state.participants) {
        state.participants = state.threshold;
      }
      clearRuns();
    });
  });

  const participantsInput = document.querySelector<HTMLInputElement>('#participants-input');
  participantsInput?.addEventListener('input', () => {
    update(() => {
      state.participants = clampPositiveInt(participantsInput.value, state.participants, 2, 8);
      if (state.threshold > state.participants) {
        state.threshold = state.participants;
      }
      if (state.cheatParticipant > state.participants) {
        state.cheatParticipant = state.participants;
      }
      clearRuns();
    });
  });

  const deterministicMode = document.querySelector<HTMLInputElement>('#deterministic-mode');
  deterministicMode?.addEventListener('change', () => {
    update(() => {
      state.deterministicMode = deterministicMode.checked;
      clearRuns();
    });
  });

  const deterministicSeed = document.querySelector<HTMLInputElement>('#deterministic-seed');
  deterministicSeed?.addEventListener('input', () => {
    update(() => {
      state.deterministicSeed = deterministicSeed.value || 'vss-gate-lab-seed';
      clearRuns();
    });
  });

  const advancedMode = document.querySelector<HTMLInputElement>('#advanced-mode');
  advancedMode?.addEventListener('change', () => {
    // Display-only: reveals coefficients already computed, so no run is invalidated.
    update(() => {
      state.advancedMode = advancedMode.checked;
    });
  });

  const cheatEnabled = document.querySelector<HTMLInputElement>('#cheat-enabled');
  cheatEnabled?.addEventListener('change', () => {
    update(() => {
      state.cheatEnabled = cheatEnabled.checked;
      clearRuns();
    });
  });

  const cheatParticipant = document.querySelector<HTMLSelectElement>('#feldman-cheat-participant');
  cheatParticipant?.addEventListener('change', () => {
    update(() => {
      state.cheatParticipant = clampPositiveInt(cheatParticipant.value, 2, 1, state.participants);
      clearRuns();
    });
  });

  const shamirCheatEnabled = document.querySelector<HTMLInputElement>('#shamir-cheat-enabled');
  shamirCheatEnabled?.addEventListener('change', () => {
    update(() => {
      state.shamirCheatEnabled = shamirCheatEnabled.checked;
      state.shamirCache = null;
    });
  });

  const shamirCheatParticipant = document.querySelector<HTMLSelectElement>('#shamir-cheat-participant');
  shamirCheatParticipant?.addEventListener('change', () => {
    update(() => {
      state.shamirCheatParticipant = clampPositiveInt(shamirCheatParticipant.value, 2, 1, 4);
      state.shamirCache = null;
    });
  });

  const runFeldmanBtn = document.querySelector<HTMLButtonElement>('#run-feldman');
  runFeldmanBtn?.addEventListener('click', () => {
    const painted = update(() => {
      state.feldmanRun = runFeldman(
        parseSecret(),
        state.threshold,
        state.participants,
        state.cheatEnabled ? state.cheatParticipant : null,
        deterministicOptions()
      );
    });
    if (!painted || !state.feldmanRun) {
      return;
    }
    const failed = state.feldmanRun.verification.some((v) => !v.ok);
    announce(
      failed
        ? 'Feldman verification finished. Tampered share detected and rejected.'
        : `Feldman verification finished. All ${state.participants} shares verified.`
    );
  });

  const runPedersenBtn = document.querySelector<HTMLButtonElement>('#run-pedersen');
  runPedersenBtn?.addEventListener('click', () => {
    const prior = state.pedersenRun?.commitments ?? null;
    const painted = update(() => {
      state.pedersenRun = runPedersen(
        parseSecret(),
        state.threshold,
        state.participants,
        state.cheatEnabled ? state.cheatParticipant : null,
        undefined,
        deterministicOptions()
      );
      state.pedersenPrevCommitments = prior;
    });
    if (!painted || !state.pedersenRun) {
      return;
    }
    const failed = state.pedersenRun.verification.some((v) => !v.ok);
    announce(
      failed
        ? 'Pedersen verification finished. Tampered share detected even with blinded commitments.'
        : `Pedersen verification finished. All ${state.participants} shares verified.`
    );
  });

  const compareBtn = document.querySelector<HTMLButtonElement>('#run-compare');
  compareBtn?.addEventListener('click', () => {
    const painted = update(() => {
      const secret = parseSecret();
      const label = `compare-${state.threshold}-${state.participants}`;
      // Both protocols share ONE secret polynomial f(x) so the comparison isolates
      // the protocol difference, not the randomness — in random mode too.
      const basePoly = state.deterministicMode
        ? buildDeterministicPolynomial(secret, state.threshold, label, state.deterministicSeed)
        : buildRandomPolynomial(secret, state.threshold);

      state.sideBySideFeldman = runFeldmanWithPolynomial(basePoly, state.participants, null);

      state.sideBySidePedersen = runPedersen(
        secret,
        state.threshold,
        state.participants,
        null,
        basePoly,
        deterministicOptions()
      );
    });
    if (!painted) {
      return;
    }
    announce('Comparison ready. Feldman and Pedersen ran with the same secret polynomial and threshold.');
  });

  document.querySelectorAll<HTMLButtonElement>('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const payload = btn.dataset.copy;
      if (!payload) {
        return;
      }
      await copyText(payload);
      announce('Copied to clipboard.');
      const prev = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => {
        btn.textContent = prev;
      }, 1200);
    });
  });
};

// Theme is owned by the shared Crypto Lab header (#cl-theme-toggle), which flips
// data-theme + persists it. All page styling keys off CSS variables, so theme
// changes repaint without a re-render here.

/**
 * Apply a state change and repaint, turning a missing secure RNG into the lab's
 * halt panel instead of an uncaught exception. Returns false when it halted, so
 * a caller does not go on to announce a result that was never produced.
 *
 * `vss.ts` refuses to sample polynomial coefficients without
 * `crypto.getRandomValues` rather than silently falling back to `Math.random()`.
 * That refusal is only useful if the learner sees it — a blank page from an
 * uncaught throw would read as an ordinary bug. This turns it into the lesson.
 *
 * It used to guard the FIRST paint only. Every later interaction called render()
 * directly, so in a browser without Web Crypto the lab booted fine in its default
 * deterministic mode — which needs no randomness — and then threw out of the
 * listener the moment anyone unticked "Deterministic mode", leaving a half-updated
 * page and no explanation. Every repaint goes through here now.
 */
const update = (mutate: () => void = () => {}): boolean => {
  try {
    mutate();
    render();
    return true;
  } catch (error) {
    if (!(error instanceof InsecureRandomnessError)) {
      throw error;
    }
    renderRngHalt();
    return false;
  }
};

const renderRngHalt = (): void => {
  app.innerHTML = `
      <main class="shell" id="main-content" role="main">
        <section class="exhibit rng-halt" role="alert">
          <h1>Stopped: no secure randomness available</h1>
          <p>
            This browser does not expose <code>crypto.getRandomValues</code>, so there is no
            cryptographically secure source of random numbers on this page.
          </p>
          <p>
            The lab refuses to continue rather than quietly substituting
            <code>Math.random()</code>. Shamir's scheme keeps a secret only because the polynomial
            coefficients above the constant term are unpredictable. Sample them from a predictable
            generator and an attacker recovers the secret from fewer than <em>t</em> shares — while
            every Feldman and Pedersen check on this page still shows a reassuring green
            &ldquo;verified&rdquo;. Those checks would not even be lying: the commitments really
            would match the shares. The secret would simply be gone anyway. Showing you that is
            worse than showing you nothing.
          </p>
          <p>
            Every current browser supports Web Crypto. If you are seeing this, the page is most
            likely being served over plain HTTP from a non-localhost origin, which is not a secure
            context — load it over HTTPS instead.
          </p>
        </section>
      </main>
    `;
};

update();
window.addEventListener('scroll', markExhibitStrip, { passive: true });
window.addEventListener('resize', markExhibitStrip);

// ── Challenge ────────────────────────────────────────────
// The panel stands outside #app, so a repaint of the lab never touches a student's program.

const challenge = document.getElementById('challenge');
if (challenge) {
  mountVssGateChallenge(challenge);

  // Earlier Challenge links in the Crypto Lab catalog used these two names.
  const openOldLinks = (): void => {
    if (location.hash !== '#student-adversary' && location.hash !== '#attack-challenge') return;
    history.replaceState(null, '', `${location.pathname}${location.search}#challenge`);
    challenge.scrollIntoView({ block: 'start' });
  };
  openOldLinks();
  window.addEventListener('hashchange', openOldLinks);
}
