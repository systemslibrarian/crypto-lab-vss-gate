import { readFileSync } from 'node:fs';
import type { StudentGame } from 'crypto-lab-hidden-bit/experiments';
import { describe, expect, it } from 'vitest';

import { G, P, Q, modPow, runFeldmanWithPolynomial, type FeldmanRun } from '../vss';
import {
  INFO_LIMIT,
  MAX_TAMPERED,
  MIN_TAMPERED,
  PARTICIPANTS,
  createShareCheckChallenge,
  dealRandomly,
  evaluateVerdicts,
  explainVerdicts,
  fitsCommitments,
  handOut,
  planShares,
  type PlannedShare,
  type ShareRound,
  type Tampering,
} from './share-check';

/** Values computed with GMP and, for the small example, by hand. */
const fixture = JSON.parse(
  readFileSync(new URL('../../python/fixtures/share-check.json', import.meta.url), 'utf8'),
) as {
  p: string;
  g: number;
  coefficients: string[];
  commitments: string[];
  honest_shares: string[];
  shares_without_the_last_term: string[];
  round: { participant: number; owner: number; tampering: Tampering; share: string; fits: boolean }[];
  small_example: Record<'coefficients' | 'commitments' | 'honest_shares' | 'shares_without_the_last_term', number[]>;
};

const deal = (coefficients: readonly (string | number)[]): FeldmanRun =>
  runFeldmanWithPolynomial(coefficients.map(BigInt), PARTICIPANTS, null);

/** The dealing with f(x) = 1 + 2x + ... + 6x^5. Its numbers are small, so the check is fast. */
const small = deal(fixture.small_example.coefficients);
const fixturePlan: PlannedShare[] = fixture.round.map(({ participant, owner, tampering }) => ({ participant, owner, tampering }));
const smallRound: ShareRound = handOut(small, fixturePlan);
/** The right verdicts for the fixture's plan: only participants 1 and 4 hold honest shares. */
const RIGHT = [false, false, false, true, false, true];

interface Info { p: string; g: number; commitments: string[]; shares: { participant: number; share: string }[] }
const info = async (game: StudentGame<boolean[]>): Promise<Info> => await game.oracles.info!(null) as unknown as Info;

/** A student's check, written again here. `last` and `numbers` make the careless versions. */
function studentVerdicts(given: Info, { last = PARTICIPANTS, numbers = (participant: number, _place: number): number[] => [participant] } = {}): boolean[] {
  const p = BigInt(given.p);
  return given.shares.map(({ participant, share }, place) => {
    const left = modPow(BigInt(given.g), BigInt(share), p);
    return numbers(participant, place).some((i) => left === given.commitments.slice(0, last)
      .reduce((product, commitment, j) => product * modPow(BigInt(commitment), BigInt(i) ** BigInt(j), p) % p, 1n));
  });
}

const play = async (round: ShareRound, careless = {}): Promise<{ won: boolean; title: string; detail: string }> => {
  const game = createShareCheckChallenge({ round });
  return game.finish(game.parseResult(studentVerdicts(await info(game), careless)));
};

describe('Share check Challenge', () => {
  it('pins the numbers of the game and the values that info() discloses', async () => {
    expect([PARTICIPANTS, MIN_TAMPERED, MAX_TAMPERED, INFO_LIMIT]).toEqual([6, 3, 5, 8]);
    const given = await info(createShareCheckChallenge({ round: handOut(deal(fixture.coefficients), fixturePlan) }));
    expect(given).toEqual({
      p: fixture.p,
      g: fixture.g,
      commitments: fixture.commitments,
      shares: fixture.round.map(({ participant, share }) => ({ participant, share })),
    });
  }, 30_000);

  it('agrees with GMP and with the hand calculation on every share and every verdict', () => {
    expect([P.toString(), Number(G)]).toEqual([fixture.p, fixture.g]);
    for (const expected of [fixture, fixture.small_example]) {
      const dealing = expected === fixture ? deal(fixture.coefficients) : small;
      expect(dealing.commitments.map(String)).toEqual(expected.commitments.map(String));
      expect(dealing.shares.map((share) => String(share.value))).toEqual(expected.honest_shares.map(String));
      const shortened = handOut(dealing, dealing.shares.map(({ participant }) => ({ participant, owner: participant, tampering: 'last-commitment' as const })));
      expect(shortened.shares.map((share) => String(share.value))).toEqual(expected.shares_without_the_last_term.map(String));
      const { shares } = handOut(dealing, fixturePlan);
      expect(shares.map((share) => fitsCommitments(dealing, share.participant, share.value))).toEqual(fixture.round.map((row) => row.fits));
      if (expected === fixture) expect(shares.map((share) => String(share.value))).toEqual(fixture.round.map((row) => row.share));
    }
  }, 30_000);

  it('is won by the complete check in fresh games, and lost without the last commitment', async () => {
    for (let trial = 0; trial < 2; trial += 1) {
      const game = createShareCheckChallenge();
      const verdicts = studentVerdicts(await info(game));
      expect(await game.finish(game.parseResult(verdicts))).toMatchObject({ won: true, title: 'All 6 verdicts are right' });
    }
    const control = createShareCheckChallenge();
    const careless = studentVerdicts(await info(control), { last: PARTICIPANTS - 1 });
    expect(careless.filter(Boolean)).toHaveLength(1);
    const lost = await control.finish(control.parseResult(careless));
    expect(lost).toMatchObject({ won: false, title: 'A tampered share was accepted' });
    expect(lost.detail).toContain('It fits when the last commitment is left out');
  }, 60_000);

  it('is lost by careless checks and by constant answers', async () => {
    const everyNumber = [1, 2, 3, 4, 5, 6];
    for (let trial = 0; trial < 20; trial += 1) {
      const round = handOut(small, planShares());
      expect((await play(round)).won).toBe(true);
      expect((await play(round, { last: 5 })).detail).toContain('last commitment is left out');
      // Any participant's number: every honest share is accepted, and so are the two swapped ones.
      const anyNumber = await play(round, { numbers: () => everyNumber });
      expect(anyNumber.won).toBe(false);
      expect(anyNumber.detail).toMatch(/swapped two shares.* 4 of 6 verdicts/);
      // The place in the list instead of the participant's number, counted from 0 or from 1.
      for (const first of [0, 1]) {
        expect((await play(round, { numbers: (_participant: number, place: number) => [place + first] })).won).toBe(false);
      }
      for (const constant of [true, false]) {
        expect(evaluateVerdicts(Array<boolean>(PARTICIPANTS).fill(constant), round).won).toBe(false);
      }
    }
  }, 60_000);

  it('picks every possible set of tampered shares, and a new order each time', () => {
    const sets = new Set<string>();
    const sizes = [0, 0, 0, 0, 0, 0, 0];
    const orders = new Set<string>();
    const swaps = new Set<string>();
    // Every plan that breaks a rule is kept, so a failure shows it.
    const broken: PlannedShare[][] = [];
    for (let trial = 0; trial < 3_000; trial += 1) {
      const plan = planShares();
      const of = (tampering: Tampering): PlannedShare[] => plan.filter((share) => share.tampering === tampering);
      const swapped = of('swapped');
      const [one, other] = swapped;
      const tampered = plan.filter((share) => share.tampering !== 'none').map((share) => share.participant).sort();
      const follows = plan.map((share) => share.participant).sort().join('') === '123456'
        && swapped.length === 2 && one!.owner === other!.participant && other!.owner === one!.participant
        && of('last-commitment').length === 1
        && plan.every((share) => share.tampering === 'swapped' || share.owner === share.participant)
        && plan.every((share, place) => share.participant !== place && share.participant !== place + 1)
        && tampered.length >= 3 && tampered.length <= 5;
      if (!follows) broken.push(plan);
      sets.add(tampered.join(''));
      sizes[tampered.length]! += 1;
      orders.add(plan.map((share) => share.participant).join(''));
      swaps.add(swapped.map((share) => share.participant).sort().join(''));
    }
    expect(broken).toEqual([]);
    // C(6,3) + C(6,4) + C(6,5) = 41 sets. One given set is missing after 3,000 plans with a chance below 10^-31.
    expect(sets.size).toBe(41);
    // Equally likely sets: 20, 15 and 6 of the 41 have three, four and five shares. The expected numbers are
    // about 1,463, 1,098 and 439. Each bound is more than 6 standard deviations away.
    expect(Math.abs(sizes[3]! - 3_000 * 20 / 41)).toBeLessThan(180);
    expect(Math.abs(sizes[4]! - 3_000 * 15 / 41)).toBeLessThan(180);
    expect(Math.abs(sizes[5]! - 3_000 * 6 / 41)).toBeLessThan(130);
    expect(swaps.size).toBe(15);
    expect(orders.size).toBeGreaterThan(50);
  }, 30_000);

  it('deals a new secret and five new random numbers for every game', () => {
    const [first, second] = [dealRandomly(), dealRandomly()];
    for (const dealing of [first, second]) {
      expect([dealing.threshold, dealing.participants, dealing.cheatedParticipant]).toEqual([6, 6, null]);
      // A uniform number below q is shorter than 1,900 bits with a chance below 2^-147.
      for (const coefficient of dealing.coefficients) expect(coefficient.toString(2).length).toBeGreaterThan(1_900);
      expect(dealing.shares.every((share) => share.value < Q)).toBe(true);
    }
    for (let j = 0; j < PARTICIPANTS; j += 1) expect(first.coefficients[j]).not.toBe(second.coefficients[j]);
  }, 30_000);

  it('starts every game with a new dealing and a new plan, and keeps them during the game', async () => {
    const games = Array.from({ length: 5 }, () => createShareCheckChallenge());
    const given: Info[] = [];
    for (const game of games) {
      given.push(await info(game));
      expect(await info(game)).toEqual(given.at(-1));
    }
    const numbers = given.flatMap(({ commitments, shares }) => [...commitments, ...shares.map(({ share }) => share)]);
    expect(new Set(numbers).size).toBe(5 * 12);
    // 96 orders are possible and equally likely, so five equal orders have a chance of 96^-4, about 10^-8.
    expect(new Set(given.map(({ shares }) => shares.map(({ participant }) => participant).join(''))).size).toBeGreaterThan(1);
  }, 30_000);

  it('needs every honest share accepted and every tampered share rejected, each on its own', () => {
    const decide = (verdicts: boolean[]): unknown => {
      const { acceptsEveryHonestShare, rejectsEveryTamperedShare, right, won } = evaluateVerdicts(verdicts, smallRound);
      return { acceptsEveryHonestShare, rejectsEveryTamperedShare, right, won };
    };
    const all = { acceptsEveryHonestShare: true, rejectsEveryTamperedShare: true, right: 6, won: true };
    expect(decide(RIGHT)).toEqual(all);
    // One wrong verdict is enough to lose, at any place in the list.
    RIGHT.forEach((honest, wrong) => {
      const verdicts = RIGHT.map((verdict, place) => (place === wrong ? !verdict : verdict));
      expect(decide(verdicts)).toEqual({
        ...all, right: 5, won: false, [honest ? 'acceptsEveryHonestShare' : 'rejectsEveryTamperedShare']: false,
      });
    });
    expect(decide(RIGHT.map((verdict) => !verdict))).toEqual({
      acceptsEveryHonestShare: false, rejectsEveryTamperedShare: false, right: 0, won: false,
    });
  });

  it('names the first wrong verdict and what the dealer did, in plain words', () => {
    const explain = (verdicts: boolean[], round = smallRound): string => {
      const { title, detail } = explainVerdicts(evaluateVerdicts(verdicts, round));
      return `${title}: ${detail}`;
    };
    const flip = (wrong: number): boolean[] => RIGHT.map((verdict, place) => (place === wrong ? !verdict : verdict));
    expect(explain(RIGHT)).toBe('All 6 verdicts are right: Your program accepted the honest shares of participants 1 and 4. It rejected the tampered shares of participants 2, 3, 5 and 6.');
    expect(explain(flip(0))).toBe('A tampered share was accepted: Your program accepted the share of participant 3. It fits when the last commitment is left out. It does not fit all 6 commitments. 5 of 6 verdicts were right.');
    expect(explain(flip(1))).toBe('A tampered share was accepted: Your program accepted the share of participant 6. The dealer added 1 to it, so it does not fit the commitments. 5 of 6 verdicts were right.');
    expect(explain(flip(2))).toBe('A tampered share was accepted: Your program accepted the share of participant 5. The dealer swapped two shares: this one belongs to participant 2. Check a share with the number of the participant who received it. 5 of 6 verdicts were right.');
    expect(explain(flip(3))).toBe('An honest share was rejected: Your program rejected the share of participant 1, but this share fits all 6 commitments. 5 of 6 verdicts were right.');
    // With both kinds of mistakes, the accepted tampered share comes first.
    expect(explain(RIGHT.map((verdict) => !verdict))).toMatch(/^A tampered share was accepted.*participant 3.* 0 of 6 verdicts were right\.$/);
    const oneHonest = handOut(small, fixturePlan.map((share) => (share.participant === 1 ? { ...share, tampering: 'plus-one' } : share)));
    expect(explain([false, false, false, false, false, true], oneHonest)).toContain('accepted the honest share of participant 4. It rejected the tampered shares of participants 1, 2, 3, 5 and 6.');
  });

  it('stops the game on a wrong return type, a wrong length, an argument to info() or too many calls', async () => {
    const game = createShareCheckChallenge({ round: smallRound });
    expect(game.parseResult(RIGHT)).toEqual(RIGHT);
    for (const wrong of [true, 1, 'TFFTFF', null, new Uint8Array(6), { 1: true }]) {
      expect(() => game.parseResult(wrong)).toThrow(/must return a list of 6 verdicts/);
    }
    for (const wrong of [[], RIGHT.slice(1), [...RIGHT, true]]) {
      expect(() => game.parseResult(wrong)).toThrow(`exactly 6 verdicts, one for each share, but the list has ${wrong.length}.`);
    }
    for (const wrong of [1, 0, 'True', null, [true]]) {
      expect(() => game.parseResult([true, true, wrong, true, true, true])).toThrow('Item 2 of your list is not True or False');
    }
    await expect(game.oracles.info!(1)).rejects.toThrow(/nothing between the parentheses/);
    await expect(game.oracles.info!(null)).rejects.toThrow(/ended/);

    const busy = createShareCheckChallenge({ round: smallRound });
    for (let call = 0; call < INFO_LIMIT; call += 1) await busy.oracles.info!([]);
    await expect(busy.oracles.info!([])).rejects.toThrow(/at most 8 calls/);
  });

  it('records what the dealer did and both verdicts for every share', async () => {
    const game = createShareCheckChallenge({ round: smallRound });
    const outcome = await game.finish(game.parseResult([true, false, false, true, false, false]));
    expect(outcome.record).toEqual({
      exercise: 'share-check',
      right_verdicts: 4,
      accepts_every_honest_share: false,
      rejects_every_tampered_share: false,
      shares: [
        { participant: 3, tampering: 'last-commitment', fits_the_commitments: false, accepted_by_your_program: true },
        { participant: 6, tampering: 'plus-one', fits_the_commitments: false, accepted_by_your_program: false },
        { participant: 5, tampering: 'swapped', fits_the_commitments: false, accepted_by_your_program: false },
        { participant: 1, tampering: 'none', fits_the_commitments: true, accepted_by_your_program: true },
        { participant: 2, tampering: 'swapped', fits_the_commitments: false, accepted_by_your_program: false },
        { participant: 4, tampering: 'none', fits_the_commitments: true, accepted_by_your_program: false },
      ],
    });
  });
});
