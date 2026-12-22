import 'crypto-lab-hidden-bit/experiments/style.css';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import shareCheckSolution from '../python/solutions/share_check.py?raw';
import shareCheckStarter from '../python/starters/share_check.py?raw';
import { INFO_LIMIT, MAX_TAMPERED, MIN_TAMPERED, PARTICIPANTS, createShareCheckChallenge } from './challenge/share-check';

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return []; }';

const API_HINT =
  'def predict(scenario) -> list[bool]. Call scenario.info() with nothing between the parentheses. It returns a dictionary with "p" and "g", with "commitments", a list of the six numbers C₀ to C₅ in this order, and with "shares", a list of six dictionaries. Each of these dictionaries has "participant", the number of the participant, and "share", the share. The large numbers arrive as decimal text, and the starter turns them into numbers for you.';

export const shareCheck: StudentExercise<boolean[]> = {
  id: 'vss-share-check',
  label: 'Check every share against the commitments',
  description:
    'A dealer gives one share to each of six participants and publishes six commitments. Each commitment is g to the power of one coefficient of the dealer’s polynomial, modulo p. Your program must decide for each share whether it is honest or tampered with.',
  inputHint: `Return a list of ${PARTICIPANTS} verdicts, in the same order as the shares: True to accept a share, False to reject it.`,
  apiHint: API_HINT,
  metric: {
    kind: 'prediction',
    explanation:
      'The success rate is the percentage of fresh games that you won. A game counts as won only when your program accepts every honest share and rejects every tampered share. The result is about the dealer and the three kinds of tampering in this lab. It does not show that your program is ready for real keys.',
  },
  card: {
    construction:
      'This is Feldman VSS from step 2, in the same 2048-bit group. There are six participants and the threshold is also six, so all six shares are needed to reconstruct the secret. The dealer keeps the secret and the coefficients, and publishes only the commitments.',
    game: `You receive p, g, the six commitments and the six shares. The dealer tampered with ${MIN_TAMPERED} to ${MAX_TAMPERED} of these shares. Return the right verdict for all six.`,
    budget: `Reading the values is free, and you may do it up to ${INFO_LIMIT} times. You get one answer per game.`,
    predict:
      'Suppose that a program leaves out the last commitment and does everything else right. Before you run anything, decide what it does with an honest share.',
    notes: [
      'The shares are not in the order of the participants. Use the participant number that comes with each share.',
      'In Python, i ** j is a power, and i ^ j is something else (XOR). For the large numbers use pow(a, b, p), which gives a to the power b, modulo p. A plain a ** b with these numbers does not finish.',
    ],
    links: [
      { href: 'https://doi.org/10.1109/SFCS.1987.4', label: 'Feldman (1987): A practical scheme for non-interactive verifiable secret sharing' },
      { href: 'https://doi.org/10.17487/RFC9591', label: 'RFC 9591 (FROST), Appendix C.2: the same check in a published specification, written with + instead of ×' },
    ],
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: shareCheckStarter, apiHint: API_HINT },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: shareCheckSolution,
    title: 'Calculate the same number in two ways',
    prediction: 'Every fresh game is won: 100% success.',
    explanation:
      'The left side is g to the power of the share. The right side uses only public values: each commitment is raised to a power of the participant number i, and the six results are multiplied. This product is g to the power f(i), where f is the dealer’s polynomial, and f(i) is the honest share of participant i. So the two sides are equal exactly when the share is the honest one for this participant. Each part of the check is needed. Without the last commitment, the check rejects honest shares, and it accepts the one share that the dealer built for this mistake. A check that tries all six participant numbers accepts every honest share, but it also accepts the two swapped shares. Plain Shamir has no commitments, so there is no such check. Any six shares lie on one polynomial of degree at most five, so the shares alone cannot show that one of them is wrong. The check has a limit too. It shows that a share fits the commitments, but not that the dealer chose the coefficients at random.',
  },
  createGame: () => createShareCheckChallenge(),
};

/** This lab's part of the shared "Python quick reference". */
const RETURN_SHAPE =
  'In this lab, <code>predict(scenario)</code> returns a list of six verdicts, for example <code>return [True, False, False, True, False, True]</code>.';
const LARGE_NUMBERS =
  'Large numbers: <code>int("1234")</code> turns text into a number, <code>pow(a, b, p)</code> is a to the power b, modulo p, and <code>a * b % p</code> multiplies modulo p.';

function adaptPanel(panel: HTMLElement): void {
  const items = [...panel.querySelectorAll('#student-python-reference li')];
  const shapes = items.find((item) => item.textContent?.startsWith('Return shapes:'));
  if (shapes) {
    shapes.innerHTML = RETURN_SHAPE;
    shapes.insertAdjacentHTML('afterend', `<li>${LARGE_NUMBERS}</li>`);
  }
  // The numbers of one game have about 8,000 digits. They get a box of their own height that scrolls,
  // so that the solution and the kit stay close to the result. The keyboard can scroll it too.
  const received = panel.querySelector<HTMLElement>('#student-trace');
  if (received) {
    received.tabIndex = 0;
    received.setAttribute('role', 'region');
    received.setAttribute('aria-label', 'What your program received');
  }
  // The box with the printed text has the same name as the section around it. A screen reader
  // would list two equal regions, so the box gets a name of its own.
  const printed = panel.querySelector('#student-output');
  printed?.removeAttribute('aria-labelledby');
  printed?.setAttribute('aria-label', 'Printed text');
}

export function mountVssGateChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  return mountStudentWorkspace(panel, {
    exercises: [shareCheck],
    kind: 'Predict',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Write the check that accepts every honest share and rejects every tampered one.',
    intro:
      'In step 2 the page checked the shares for you. Now you write this check yourself in Python and measure how often all its verdicts are right. This time you defend: the attacker is the dealer, who tampers with some of the shares before the participants receive them. All six shares are needed to reconstruct the secret, so the shares alone cannot show which of them are wrong. The commitments can.',
    rules:
      `Every game is a new dealing with a new secret. The dealer tampers with ${MIN_TAMPERED}, 4 or ${MAX_TAMPERED} of the ${PARTICIPANTS} shares, in different ways. There are 41 ways to choose these shares and all are equally likely, so even the best guess wins only about 1 game in 41. You win a game when your program accepts every honest share and rejects every tampered share. One wrong verdict loses the game. An exception, a wrong return type or a timeout stops the run as an error, and an error is never counted as a win.`,
    runtimeHint:
      'Every game starts your program again from the beginning, with a new dealing. Your Python runs inside this page, in a separate worker. A program that needs more than 4 seconds for one game is stopped, and the next run starts clean.',
    traceHint:
      'This shows what your program received and whether its verdicts were right. If a verdict was wrong, you also read why.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Write down both sides of the check from step 2 for participant 3 and six commitments C₀ to C₅.',
        'Run the starter without changing it. It accepts every share. Under “Last completed game”, read what the dealer did to one share that it should have rejected.',
        'Write the check and compare your measured success with your prediction.',
        'Leave out the last commitment on purpose and run the program again. Explain why it now rejects honest shares, and why it accepts one tampered share.',
        'Suppose that a check accepts a share when it fits the commitments for any of the six participant numbers. Explain which tampered shares it would accept.',
      ],
      handIn: 'Hand in your program, the exported results and your answers to the last two steps.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: 'vss-gate-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'vss-gate-challenge.json',
    onMount: adaptPanel,
  });
}
