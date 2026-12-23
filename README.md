# crypto-lab-vss-gate

## What It Is

An educational cryptography lab demonstrating **Feldman VSS (FOCS 1987)** and **Pedersen VSS (CRYPTO 1991)** — the two foundational constructions that add verifiability to Shamir's Secret Sharing.

An interactive, browser-based lab that teaches:

- Why Shamir SSS alone fails when the dealer is malicious
- How Feldman commitments let participants verify shares immediately
- How Pedersen adds information-theoretic hiding with blinded commitments
- What setup assumptions each protocol requires

In the **Challenge**, students write the Feldman share check themselves in Python. They run it against a dealer who hands out honest and tampered shares, and measure how often every verdict is right.

The lab includes a guided four-step flow (Break Shamir → Feldman Fix → Pedersen Upgrade → Compare), an interactive curve visualization that draws shares as points on the secret polynomial (and shows a tampered share jumping off the curve), pass/fail verification badges, beginner/advanced mode toggle, deterministic reproducibility, and a full test suite. Because a 2048-bit integer is unreadable, the verification mechanism is also mirrored over a tiny illustrative prime field (`p = 2039`) so you can watch the check succeed or fail digit by digit — the same algebra, small enough to read.

## Exhibits

1. **Break Shamir** — a malicious dealer flips one share; reconstruction is silently poisoned because plain Shamir carries no proof of polynomial consistency.
2. **The picture** — every participant is a point on one polynomial of degree at most `t−1` (secret at `x = 0`); a tampered share visibly lifts off the curve.
3. **Feldman Fix** — publishes commitments `C_j = g^{a_j}` and verifies `g^{y_i} = ∏ C_j^{i^j}`. Reveal panels: **Watch the check work** decomposes the equation term by term in the readable field (LHS `g^y` vs the RHS product, with the mismatching tail highlighted when a share is tampered), and **Why the equation is even true** walks the homomorphism `g^{a+b} = g^a·g^b` in three stages, showing how recombined commitments land exactly on `g^{f(i)}`.
4. **Pedersen Upgrade** — blinded commitments `C_j = g^{f_j}·h^{r_j}`. A **What secret could this be?** panel opens one published commitment to several different secrets, each with its own randomness but the identical commitment — information-theoretic hiding, demonstrated rather than asserted.
5. **Side-by-side comparison** — Feldman vs Pedersen on hiding, binding, setup assumption, and share size.
6. **Threat model, crypto parameters, and learning path** — attacker capabilities, group choices, and where VSS leads (DKG, threshold signatures, MPC).
7. **Challenge** — write the share check in Python and test it against a cheating dealer. See below.

## Challenge: Write the Share Check in Python

The [Challenge panel](https://systemslibrarian.github.io/crypto-lab-vss-gate/#challenge) lets students write and run Python in the page. It has one exercise, at advanced level. It is a defence exercise: the attacker is the dealer.

| The program receives | It must return |
| --- | --- |
| `p`, `g`, the six commitments, and six shares with their participant numbers | a list of six verdicts, in the order of the shares: `True` to accept, `False` to reject |

Every game is a new Feldman dealing in the same 2048-bit group as step 2, with threshold 6 and 6 participants. The dealer tampers with 3, 4 or 5 of the shares:

- Two participants receive each other's share. Each of these shares fits only the other participant's number.
- One share leaves out the last term of the polynomial. It passes a check that leaves out the last commitment.
- Any other tampered share has 1 added to it, as in step 2.

A game is won only when both of these are true:

1. The program accepts every honest share.
2. The program rejects every tampered share.

| Program | Predicted wins | Why |
| --- | --- | --- |
| The complete check | every game | `g` has order `q`, so the two sides are equal only for the honest share. |
| The starter, which accepts every share | none | Every game has at least three tampered shares. |
| The check without the last commitment | none | It always accepts the share that the dealer built for this mistake. |
| The best guess without the commitments | 1 in 41 | All six shares are needed to reconstruct the secret, so the shares alone show nothing. The 41 possible sets of tampered shares are equally likely. |

The page counts wins over 10 to 20 fresh games and shows the success rate with a 95% interval. An exception, a wrong return type or a timeout stops the run as an error and is never counted as a win. The result is about the dealer and the kinds of tampering in this lab. It does not make a program ready for real keys.

The dealer and the verifier are the ones that step 2 uses, in `src/vss.ts`. The rules of the game are in `src/challenge/share-check.ts`. Python runs in the browser with Pyodide, which is served from this site and is loaded only after the first run.

**Python kit.** The panel links to `vss-gate-python-kit.zip`, which plays the same game on your own computer. It needs Python 3.10 or newer and nothing else. Its source is in [`python/`](python/), with its own [README](python/README.md).

## When to Use It

- Use it to teach the dealer-cheating problem, because it shows that Shamir shares alone carry no proof of polynomial consistency.
- Use it to compare Feldman and Pedersen side by side, because the four-step flow makes the no-extra-setup / coefficient-leak tradeoff concrete.
- Use it to explain VSS as the verification layer beneath DKG and threshold signatures, because every serious threshold deployment relies on it.
- Do NOT use it for real key management — it is a teaching demo: not audited, not constant-time, and the Pedersen generator `h` is derived with a knowable discrete log.

## Live Demo

**[systemslibrarian.github.io/crypto-lab-vss-gate](https://systemslibrarian.github.io/crypto-lab-vss-gate/)**

The lab runs a guided four-step flow — Break Shamir → Feldman Fix → Pedersen Upgrade → Compare — that first shows a malicious dealer slipping a bad share past plain Shamir, then watches Feldman commitments catch it, then upgrades to Pedersen for information-theoretic hiding, and finally contrasts the two. A live curve visualization makes the geometry concrete: the graph uses a small illustrative secret. Each honest share is a point on one polynomial of degree at most `t−1`, with that illustrative secret at `x = 0`, and tampering with a share visibly lifts its point off the curve. Pass/fail verification badges, a beginner/advanced mode toggle, and deterministic reproducibility let you change shares and watch verification accept or reject them live.

## What Can Go Wrong

- With exactly the threshold number of plain Shamir shares at distinct indices, interpolation returns a value even if one share is wrong. The lab can flag the mismatch because it knows the entered secret. For example, the line through (1, 8) and (2, 11) has intercept 5. Changing the second point to (2, 12) gives intercept 4. Both pairs define a line.
- Feldman publishes `C_0 = g^s mod p` for the secret `s`. Anyone can check a candidate against that public value. A uniformly sampled field element remains hard to recover under the discrete logarithm assumption. In both schemes, any `t` valid shares at distinct indices reconstruct the secret.
- Pedersen commitments have the same distribution for every secret when the blinders are fresh, uniform and independent. With uniformly and independently sampled nonconstant coefficients as well, the public commitments and fewer than `t` shares reveal no information about the secret. The public seed reproduces the walkthrough for classroom use. Binding requires the discrete logarithm of `h` relative to `g` to be unknown. The demo makes that exponent public to illustrate why the setup matters.
- A weak or predictable source of randomness for the polynomial coefficients destroys secrecy without breaking a single verification check — Feldman and Pedersen verify the dealer's arithmetic, not the dealer's entropy, so every badge stays green while an attacker recovers the secret from fewer than `t` shares. In random mode the lab therefore samples coefficients from `crypto.getRandomValues` only, with no `Math.random()` fallback: if Web Crypto is unavailable it halts and says why rather than degrading silently.
- BigInt arithmetic in JavaScript is not constant-time, so an implementation like this leaks via side channels and must not handle real secrets.
- Commitment verification requires correctly chosen group parameters. Shamir reconstruction uses the share values and their distinct participant indices in the scalar field modulo `q`. Pairing a value with the wrong index can change the reconstructed secret.

## Real-World Usage

- Verifiable secret sharing is the integrity layer beneath Distributed Key Generation (DKG) in threshold systems.
- Threshold signature protocols such as FROST and GG20 rely on VSS-style checks during key generation.
- Modern threshold-ECDSA libraries (for example DKLS23-based implementations) use verifiable sharing to detect cheating dealers.
- Institutional threshold wallets and custody systems use VSS so no single dealer can compromise the shared key.

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-vss-gate
cd crypto-lab-vss-gate
npm install
npm run dev
```

## What This Project Is NOT

- **Not production-ready.** This code has not been audited and is not suitable for real key management.
- **Not constant-time.** BigInt arithmetic in JavaScript is not side-channel resistant.
- **Not a secure Pedersen implementation.** The second generator `h` is derived deterministically from `g`, meaning `log_g(h)` is knowable. A real deployment must choose `h` so no one knows this discrete log. See the warning below.

> **⚠️ Demo Integrity Note**
>
> This demo illustrates Pedersen verification mechanics.
> In a real system, the generator `h` must be chosen so that no one knows its discrete log relative to `g`.
> This implementation derives `h` deterministically for demonstration purposes only and is **NOT secure for production use**.

## Why This Matters

VSS is a foundational building block in modern threshold cryptography:

```
Shamir Secret Sharing
        ↓
Verifiable Secret Sharing (Feldman / Pedersen)
        ↓
Distributed Key Generation (DKG)
        ↓
Threshold Signatures (FROST, etc.)
        ↓
Secure MPC Systems
```

Every serious threshold deployment — FROST, GG20, DKLS23, threshold wallets — relies on VSS integrity checks. Understanding Feldman and Pedersen explains the verification layer behind all of them.

## Learning Goals

After completing the four-step guided lab, you should understand:

1. **The dealer cheating problem**: Shamir shares alone carry no proof of polynomial consistency.
2. **Commitment-based verification**: Feldman publishes `C_j = g^{a_j} mod p` so participants verify `g^{y_i} = ∏ C_j^{x_i^j}`.
3. **Pedersen's stronger hiding**: Dual commitments `C_j = g^{a_j} · h^{r_j}` yield information-theoretic hiding, trading Feldman's perfect binding for binding that is only computational — and that is what the trusted setup for `h` buys back.
4. **Feldman vs Pedersen tradeoffs**: Feldman requires no extra setup but leaks coefficient information. Pedersen hides coefficients but requires independent `h`.

## Build & Verify

```bash
npm run build                     # type check and production build
npm test                          # 8 tests for the Python kit, then 47 unit tests (vitest)
npm run test:watch                # watch mode for the unit tests
npm run test:browser              # 45 Playwright tests in Chromium
npm run test:challenge-mutations  # proves that the Challenge tests notice a broken rule
```

The 45 browser tests are 25 claims tests, 15 for the Challenge, 3 for full-field randomness and 2 accessibility runs. The Challenge tests run real Python in the page. The accessibility runs also check the panel after a finished run and after an error.

Unit tests cover:
- Feldman valid shares pass / tampered share fails
- Pedersen valid shares pass / tampered share fails
- Lagrange reconstruction returns original secret
- Deterministic polynomial generation is stable
- Subgroup generator validation (G^Q = 1, H^Q = 1)
- Readable small-field instance: safe-prime/subgroup checks, Feldman decomposition product equals RHS, tampered share fails, homomorphism recombination lands on `g^{f(i)}`, and Pedersen equivocation yields one commitment from many secrets
- The Challenge (11 tests): the dealer's choices, new numbers in every game, each win condition, careless checks that must lose, the rules for the answer, and every explanation

`python/fixtures/share-check.json` holds a complete dealing that the page and the kit must both judge in the same way. It was calculated with GMP, not with this lab's code, and it also contains a small example that can be checked by hand.

`npm run test:challenge-mutations` applies 49 deliberate mistakes to the rules of the Challenge, one at a time. Each one changes the production build and makes a named test fail. The measured hashes are in `mutation-evidence-challenge.json`.

`e2e/claims.spec.ts` covers what the *page* claims, driving the real UI in headless Chromium. It asserts no fixed cryptographic values — every expectation is one page-computed value checked against another, or a small-field number recomputed from the page's own printed operands. In particular: each verification badge must equal the comparison of the LHS and RHS printed beside it; each `C_j^(i^j)` and running product in the "Watch the check work" chain must be the modular arithmetic it says it is; the homomorphism panel's recombination must land on the `g^{f(i)}` it prints; and every equivocation row's `(s, r)` must genuinely open the one published commitment. It also drives the failure paths (tampered share at every victim, non-integer secret, no secure RNG) and asserts that no verification table outlives the controls that produced it. Both suites, plus the axe-core WCAG A/AA scan in both themes, run in CI before every deploy.

## Crypto Parameter Choices

In random mode, rejection sampling draws polynomial coefficients and every Pedersen
blinder (including `r0`) uniformly from the whole scalar field `[0, q)`. Zero is
valid, including as the highest-degree coefficient; nonzero restrictions belong
to group generators, not these scalars. Perfect-hiding statements assume this
full-field randomness. The seeded deterministic walkthrough is reproducible and
explicitly **not for secrecy**. The known-log `h` binding limitation remains separate.

| Parameter | Value | Reason |
|-----------|-------|--------|
| `p` | RFC 3526 Group 14 (2048-bit safe prime) | Prime field with clean algebraic structure and inverses |
| `q = (p-1)/2` | Large prime | Prime-order subgroup for stable exponent arithmetic |
| `g = 4` | Subgroup generator (2² mod p) | Spans the full order-q subgroup |
| `h` | Derived from `g` deterministically | **Demo only.** Real systems need `h` with unknown `log_g(h)` |

## Protocol References

- **Feldman, P.** "A Practical Scheme for Non-interactive Verifiable Secret Sharing." *FOCS 1987.*
- **Pedersen, T. P.** "Non-Interactive and Information-Theoretic Secure Verifiable Secret Sharing." *CRYPTO 1991.*

## GitHub Pages Setup

Deploys automatically via GitHub Actions using [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).

Required one-time setting: `Settings → Pages → Source → GitHub Actions`.

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Shamir sharing construction.** Adi Shamir. How to share a secret. Communications of the ACM 22(11), 1979, pp. 612–613. [doi:10.1145/359168.359176](https://doi.org/10.1145/359168.359176). The original threshold-sharing paper used as the starting comparison.
- **Cheating attack on plain Shamir sharing.** Martin Tompa, Heather Woll. How to Share a Secret with Cheaters. Advances in Cryptology — CRYPTO ’86, LNCS 263, 1987, pp. 261–265. [doi:10.1007/3-540-47721-7_20](https://doi.org/10.1007/3-540-47721-7_20). Shows that Shamir’s scheme on its own lets a participant who hands in a false share at reconstruction make the others recover a wrong secret, while the cheater can still compute the true one. Break Shamir shows the same missing consistency check from the dealer’s side.
- **Origin of verifiable secret sharing.** Benny Chor, Shafi Goldwasser, Silvio Micali, Baruch Awerbuch. Verifiable secret sharing and achieving simultaneity in the presence of faults. 26th Annual Symposium on Foundations of Computer Science, 1985, pp. 383–395. [doi:10.1109/SFCS.1985.64](https://doi.org/10.1109/SFCS.1985.64). The paper that introduced verifiable secret sharing: participants can check that a possibly dishonest dealer gave them consistent shares. Feldman’s and Pedersen’s schemes in this lab are later, non-interactive ways to do this.
- **Feldman VSS construction.** Paul Feldman. A practical scheme for non-interactive verifiable secret sharing. 28th Annual Symposium on Foundations of Computer Science, 1987, pp. 427-438. [doi:10.1109/SFCS.1987.4](https://doi.org/10.1109/SFCS.1987.4). The original non-interactive verifiable secret-sharing paper.
- **Pedersen VSS construction.** Torben Pryds Pedersen. Non-Interactive and Information-Theoretic Secure Verifiable Secret Sharing. Advances in Cryptology — CRYPTO ’91, 1992, pp. 129-140. [doi:10.1007/3-540-46766-1_9](https://doi.org/10.1007/3-540-46766-1_9). The CRYPTO ’91 paper in its 1992 proceedings edition.
- **Attack on key generation from Feldman sharings.** Rosario Gennaro, Stanisław Jarecki, Hugo Krawczyk, Tal Rabin. Secure Distributed Key Generation for Discrete-Log Based Cryptosystems. Journal of Cryptology 20(1), 2007, pp. 51–83. [doi:10.1007/s00145-006-0347-3](https://doi.org/10.1007/s00145-006-0347-3). Shows that distributed key generation built from parallel Feldman sharings lets an adversary bias the distribution of the generated key, and repairs it by sharing with Pedersen commitments first. It is the next step after this lab (DKG in Where to go next) and one concrete cost of what Feldman’s public commitments reveal.
- **From verification to proactive maintenance.** Amir Herzberg, Stanisław Jarecki, Hugo Krawczyk, Moti Yung. Proactive Secret Sharing Or: How to Cope With Perpetual Leakage. Advances in Cryptology — CRYPTO ’95, LNCS 963, pp. 339–352, 1995. [doi:10.1007/3-540-44750-4_27](https://doi.org/10.1007/3-540-44750-4_27). A foundational follow-on use of verifiable shares: periodic renewal preserves the secret while replacing its sharing. Read it as the next step toward the linked Reshare Circle lab; this page implements Feldman and Pedersen verification, not the complete proactive maintenance protocol.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Shamir Gate](https://systemslibrarian.github.io/crypto-lab-shamir-gate/)
- [Reshare Circle](https://systemslibrarian.github.io/crypto-lab-reshare-circle/)
- [FROST Threshold](https://systemslibrarian.github.io/crypto-lab-frost-threshold/)
- [GG20 Wallet](https://systemslibrarian.github.io/crypto-lab-gg20-wallet/)
- [Threshold Decrypt](https://systemslibrarian.github.io/crypto-lab-threshold-decrypt/)
- [Silent Tally](https://systemslibrarian.github.io/crypto-lab-silent-tally/)

<!-- END GENERATED RELATED DEMOS -->
