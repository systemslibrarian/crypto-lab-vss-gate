/**
 * Challenge game: write the check that tells an honest share from a tampered one.
 *
 * Every game is a new dealing by the lab's own Feldman dealer, with fresh random numbers. A cheating
 * dealer then tampers with three to five of the six shares. The student receives the public values
 * and the shares, and returns one verdict for each share. The verdicts are compared with the lab's
 * own check: the right side comes from the lab's verification of the same dealing.
 */

import {
  createBudgetedGame,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';

import { G, P, Q, buildRandomPolynomial, mod, modPow, runFeldman, type FeldmanRun } from '../vss';

/**
 * Threshold and number of participants. Both are six, so the six shares always lie on one polynomial
 * of degree at most five. The shares alone can never show which of them are tampered with.
 */
export const PARTICIPANTS = 6;
export const MIN_TAMPERED = 3;
export const MAX_TAMPERED = 5;
/** `scenario.info()` is free and always returns the same values within one game. */
export const INFO_LIMIT = 8;

/** What the dealer did to one share before handing it out. */
export type Tampering =
  | 'none'
  /** The lab's own cheating dealer: the share plus 1. */
  | 'plus-one'
  /** The share without the last term of the polynomial. It fits all commitments but the last. */
  | 'last-commitment'
  /** Two participants received each other's share. */
  | 'swapped';

/** The plan for one share. `owner` is the participant whose honest share it starts from. */
export interface PlannedShare {
  readonly participant: number;
  readonly owner: number;
  readonly tampering: Tampering;
}

export interface HandedShare extends PlannedShare {
  readonly value: bigint;
}

export interface ShareRound {
  readonly dealing: FeldmanRun;
  /** In the order in which the student receives them. */
  readonly shares: readonly HandedShare[];
}

const randomBelow = (limit: number): number => {
  const end = 256 - (256 % limit);
  for (;;) {
    const [byte] = globalThis.crypto.getRandomValues(new Uint8Array(1));
    if (byte! < end) return byte! % limit;
  }
};

const shuffled = <T>(items: readonly T[]): T[] => {
  const left = [...items];
  return items.map(() => left.splice(randomBelow(left.length), 1)[0]!);
};

/**
 * Decide which shares are tampered with, how, and in which order the student sees them.
 *
 * All 41 sets of three, four or five participants are equally likely. Two tampered shares are
 * swapped, one leaves out the last term, and the others get 1 added. No share stands at the place
 * in the list that its participant number names, counted from 0 or from 1.
 */
export function planShares(): PlannedShare[] {
  const everyone = Array.from({ length: PARTICIPANTS }, (_, place) => place + 1);
  let tampered: number[];
  do {
    tampered = everyone.filter(() => randomBelow(2) === 1);
  } while (tampered.length < MIN_TAMPERED || tampered.length > MAX_TAMPERED);
  const [first, second, shortened, ...others] = shuffled(tampered);

  const plan = everyone.map((participant): PlannedShare => {
    if (participant === first) return { participant, owner: second!, tampering: 'swapped' };
    if (participant === second) return { participant, owner: first!, tampering: 'swapped' };
    if (participant === shortened) return { participant, owner: participant, tampering: 'last-commitment' };
    return { participant, owner: participant, tampering: others.includes(participant) ? 'plus-one' : 'none' };
  });
  for (;;) {
    const order = shuffled(plan);
    if (order.every((share, place) => share.participant !== place && share.participant !== place + 1)) return order;
  }
}

/** A new Feldman dealing with a random secret. Every number comes from the lab's own random source. */
export function dealRandomly(): FeldmanRun {
  const [, secret] = buildRandomPolynomial(0n, 2);
  return runFeldman(secret!, PARTICIPANTS, PARTICIPANTS, null);
}

/** Turn a dealing and a plan into the shares that the participants receive. */
export function handOut(dealing: FeldmanRun, plan: readonly PlannedShare[]): ShareRound {
  const shares = plan.map((planned): HandedShare => {
    const honest = dealing.shares[planned.owner - 1]!.value;
    if (planned.tampering === 'plus-one') return { ...planned, value: mod(honest + 1n, Q) };
    if (planned.tampering === 'last-commitment') {
      const last = dealing.coefficients.length - 1;
      const lastTerm = dealing.coefficients[last]! * BigInt(planned.participant) ** BigInt(last);
      return { ...planned, value: mod(honest - lastTerm, Q) };
    }
    return { ...planned, value: honest };
  });
  return { dealing, shares };
}

/** The lab's check: g to the power of the share against the right side from the lab's verification. */
export function fitsCommitments(dealing: FeldmanRun, participant: number, value: bigint): boolean {
  const { rhs } = dealing.verification[participant - 1]!;
  return modPow(G, value, P) === rhs;
}

export interface JudgedShare extends HandedShare {
  /** The lab's own verdict on this share. */
  readonly fits: boolean;
  /** The student's verdict. */
  readonly accepted: boolean;
}

export interface VerdictEvaluation {
  readonly judged: readonly JudgedShare[];
  readonly acceptsEveryHonestShare: boolean;
  readonly rejectsEveryTamperedShare: boolean;
  readonly right: number;
  readonly won: boolean;
}

/** Compare the verdicts with the lab's own check and state both win conditions separately. */
export function evaluateVerdicts(verdicts: readonly boolean[], round: ShareRound): VerdictEvaluation {
  const judged = round.shares.map((share, place): JudgedShare => ({
    ...share,
    fits: fitsCommitments(round.dealing, share.participant, share.value),
    accepted: verdicts[place]!,
  }));
  const acceptsEveryHonestShare = judged.every((share) => !share.fits || share.accepted);
  const rejectsEveryTamperedShare = judged.every((share) => share.fits || !share.accepted);
  return {
    judged,
    acceptsEveryHonestShare,
    rejectsEveryTamperedShare,
    right: judged.filter((share) => share.fits === share.accepted).length,
    won: acceptsEveryHonestShare && rejectsEveryTamperedShare,
  };
}

/** "the share of participant 4" or "the shares of participants 2, 4 and 5". */
function sharesOf(kind: string, shares: readonly JudgedShare[]): string {
  const numbers = shares.map((share) => share.participant).sort((a, b) => a - b);
  if (numbers.length === 1) return `the ${kind} share of participant ${numbers[0]}`;
  return `the ${kind} shares of participants ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}

function whatHappened(share: JudgedShare): string {
  switch (share.tampering) {
    case 'plus-one':
      return 'The dealer added 1 to it, so it does not fit the commitments.';
    case 'last-commitment':
      return `It fits when the last commitment is left out. It does not fit all ${PARTICIPANTS} commitments.`;
    case 'swapped':
      return `The dealer swapped two shares: this one belongs to participant ${share.owner}. Check a share with the number of the participant who received it.`;
    default:
      return 'It does not fit the commitments.';
  }
}

/** Say what happened in plain words, naming the first wrong verdict. */
export function explainVerdicts(result: VerdictEvaluation): { readonly title: string; readonly detail: string } {
  if (result.won) {
    const honest = sharesOf('honest', result.judged.filter((share) => share.fits));
    const tampered = sharesOf('tampered', result.judged.filter((share) => !share.fits));
    return {
      title: `All ${PARTICIPANTS} verdicts are right`,
      detail: `Your program accepted ${honest}. It rejected ${tampered}.`,
    };
  }
  const score = `${result.right} of ${PARTICIPANTS} verdicts were right.`;
  if (!result.rejectsEveryTamperedShare) {
    const share = result.judged.find((candidate) => candidate.accepted && !candidate.fits)!;
    return {
      title: 'A tampered share was accepted',
      detail: `Your program accepted the share of participant ${share.participant}. ${whatHappened(share)} ${score}`,
    };
  }
  const share = result.judged.find((candidate) => !candidate.accepted && candidate.fits)!;
  return {
    title: 'An honest share was rejected',
    detail: `Your program rejected the share of participant ${share.participant}, but this share fits all ${PARTICIPANTS} commitments. ${score}`,
  };
}

function readVerdicts(raw: unknown): boolean[] {
  if (!Array.isArray(raw)) {
    throw new Error(`predict(scenario) must return a list of ${PARTICIPANTS} verdicts, one for each share: True to accept it, False to reject it.`);
  }
  if (raw.length !== PARTICIPANTS) {
    throw new Error(`predict(scenario) must return exactly ${PARTICIPANTS} verdicts, one for each share, but the list has ${raw.length}.`);
  }
  return raw.map((item: unknown, place) => {
    if (typeof item !== 'boolean') {
      throw new Error(`Item ${place} of your list is not True or False. Return True to accept a share and False to reject it.`);
    }
    return item;
  });
}

export interface ShareCheckOptions {
  /** A fixed round for tests. Real games always deal a new one. */
  readonly round?: ShareRound;
}

/** One fresh game for the browser Challenge. */
export function createShareCheckChallenge(options: ShareCheckOptions = {}): StudentGame<boolean[]> {
  const round = options.round ?? handOut(dealRandomly(), planShares());
  const info: WireValue = {
    p: P.toString(),
    g: Number(G),
    commitments: round.dealing.commitments.map((commitment) => commitment.toString()),
    shares: round.shares.map(({ participant, value }) => ({ participant, share: value.toString() })),
  };

  return createBudgetedGame<boolean[]>({
    budget: 0,
    publicLimit: INFO_LIMIT,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          const empty = argument === null || argument === undefined || (Array.isArray(argument) && argument.length === 0);
          if (!empty) throw new Error('Call scenario.info() with nothing between the parentheses.');
          return info;
        },
      },
    },
    parseResult: readVerdicts,
    judge(verdicts: boolean[]): KitJudgement {
      const result = evaluateVerdicts(verdicts, round);
      return {
        won: result.won,
        ...explainVerdicts(result),
        record: {
          exercise: 'share-check',
          right_verdicts: result.right,
          accepts_every_honest_share: result.acceptsEveryHonestShare,
          rejects_every_tampered_share: result.rejectsEveryTamperedShare,
          shares: result.judged.map(({ participant, tampering, fits, accepted }) => ({
            participant, tampering, fits_the_commitments: fits, accepted_by_your_program: accepted,
          })),
        },
      };
    },
  });
}
