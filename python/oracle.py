"""The VSS Gate game: a dealer, six shares, and the question which of them are honest.

Every game is a new Feldman dealing with threshold 6 and 6 participants. A cheating dealer then
tampers with three, four or five of the six shares. Your job is to write the check that accepts
every honest share and rejects every tampered one.

This file is a separate Python version of the game on the page. It uses only the Python standard
library, and the same 2048-bit group as step 2 of the page.
"""

import secrets
from collections import namedtuple

EXERCISES = ("share-check",)
INFO_LIMIT = 8
PARTICIPANTS = 6  # also the threshold
MIN_TAMPERED, MAX_TAMPERED = 3, 5

# The 2048-bit prime of RFC 3526, section 3. Q = (P - 1) / 2 is also prime, and G = 4 has order Q.
P = int(
    "FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74"
    "020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F1437"
    "4FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED"
    "EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF05"
    "98DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB"
    "9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B"
    "E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF695581718"
    "3995497CEA956AE515D2261898FA051015728E5A8AACAA68FFFFFFFFFFFFFFFF",
    16,
)
Q = (P - 1) // 2
G = 4

# `owner` is the participant whose honest share a handed-out share starts from.
Share = namedtuple("Share", "participant owner tampering value")
Round = namedtuple("Round", "commitments shares")
Result = namedtuple("Result", "won title detail")


def value_at(coefficients, i):
    """The value of the dealer's polynomial at i, modulo Q."""
    return sum(a * i**j for j, a in enumerate(coefficients)) % Q


def commit(coefficients):
    return [pow(G, a, P) for a in coefficients]


def fits_commitments(commitments, participant, value):
    """The Feldman check: g^y = C_0 * C_1^i * C_2^(i^2) * ... modulo P."""
    right = 1
    for j, commitment in enumerate(commitments):
        right = right * pow(commitment, participant**j, P) % P
    return pow(G, value, P) == right


def plan_shares():
    """Decide which shares are tampered with, how, and in which order you see them.

    All 41 sets of three, four or five participants are equally likely. No share stands at the
    place in the list that its participant number names, counted from 0 or from 1.
    """
    random = secrets.SystemRandom()
    everyone = range(1, PARTICIPANTS + 1)
    tampered = []
    while not MIN_TAMPERED <= len(tampered) <= MAX_TAMPERED:
        tampered = [participant for participant in everyone if random.randrange(2)]
    random.shuffle(tampered)
    first, second, shortened = tampered[:3]
    plan = {participant: (participant, "none") for participant in everyone}
    plan.update({participant: (participant, "plus-one") for participant in tampered[3:]})
    plan[first], plan[second] = (second, "swapped"), (first, "swapped")
    plan[shortened] = (shortened, "last-commitment")

    order = list(everyone)
    while any(participant in (place, place + 1) for place, participant in enumerate(order)):
        random.shuffle(order)
    return [(participant, *plan[participant]) for participant in order]


def hand_out(coefficients, plan):
    """Turn the dealer's polynomial and a plan into the shares that the participants receive."""
    shares = []
    for participant, owner, tampering in plan:
        value = value_at(coefficients, owner)
        if tampering == "plus-one":
            value = (value + 1) % Q
        elif tampering == "last-commitment":
            value = value_at(coefficients[:-1], participant)
        shares.append(Share(participant, owner, tampering, value))
    return Round(commit(coefficients), shares)


def _shares_of(kind, participants):
    numbers = sorted(participants)
    if len(numbers) == 1:
        return f"the {kind} share of participant {numbers[0]}"
    return f"the {kind} shares of participants {', '.join(map(str, numbers[:-1]))} and {numbers[-1]}"


def _what_happened(share):
    if share.tampering == "plus-one":
        return "The dealer added 1 to it, so it does not fit the commitments."
    if share.tampering == "last-commitment":
        return f"It fits when the last commitment is left out. It does not fit all {PARTICIPANTS} commitments."
    if share.tampering == "swapped":
        return (f"The dealer swapped two shares: this one belongs to participant {share.owner}. "
                "Check a share with the number of the participant who received it.")
    return "It does not fit the commitments."


def judge(verdicts, dealt):
    """Compare the verdicts with the Feldman check and name the first wrong one."""
    fits = [fits_commitments(dealt.commitments, share.participant, share.value) for share in dealt.shares]
    rows = list(zip(dealt.shares, fits, verdicts))
    score = f"{sum(fit == accepted for _, fit, accepted in rows)} of {PARTICIPANTS} verdicts were right."
    for share, fit, accepted in rows:
        if accepted and not fit:
            return Result(False, "A tampered share was accepted",
                          f"Your program accepted the share of participant {share.participant}. {_what_happened(share)} {score}")
    for share, fit, accepted in rows:
        if fit and not accepted:
            return Result(False, "An honest share was rejected",
                          f"Your program rejected the share of participant {share.participant}, "
                          f"but this share fits all {PARTICIPANTS} commitments. {score}")
    honest = _shares_of("honest", [share.participant for share, fit, _ in rows if fit])
    tampered = _shares_of("tampered", [share.participant for share, fit, _ in rows if not fit])
    return Result(True, f"All {PARTICIPANTS} verdicts are right", f"Your program accepted {honest}. It rejected {tampered}.")


class Game:
    """One fresh game. Your program receives this object as `scenario`."""

    def __init__(self, exercise, dealt=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._round = dealt or hand_out([secrets.randbelow(Q) for _ in range(PARTICIPANTS)], plan_shares())
        self._calls = 0

    def info(self, *arguments):
        """The public values and the six shares. The large numbers are decimal text."""
        self._calls += 1
        if self._calls > INFO_LIMIT:
            raise RuntimeError(f"This game allows at most {INFO_LIMIT} calls to its public helper oracles.")
        # As on the page: no argument, None and an empty list all count as "nothing".
        if arguments and not (len(arguments) == 1 and (arguments[0] is None or arguments[0] in ([], ()))):
            raise TypeError("Call scenario.info() with nothing between the parentheses.")
        return {
            "p": str(P),
            "g": G,
            "commitments": [str(commitment) for commitment in self._round.commitments],
            "shares": [{"participant": share.participant, "share": str(share.value)} for share in self._round.shares],
        }

    def finish(self, answer):
        if not isinstance(answer, (list, tuple)):
            raise TypeError(f"predict(scenario) must return a list of {PARTICIPANTS} verdicts, one for each share: "
                            "True to accept it, False to reject it.")
        if len(answer) != PARTICIPANTS:
            raise ValueError(f"predict(scenario) must return exactly {PARTICIPANTS} verdicts, one for each share, "
                             f"but the list has {len(answer)}.")
        for place, item in enumerate(answer):
            if not isinstance(item, bool):
                raise TypeError(f"Item {place} of your list is not True or False. "
                                "Return True to accept a share and False to reject it.")
        return judge(answer, self._round)


def create_game(exercise):
    return Game(exercise)
