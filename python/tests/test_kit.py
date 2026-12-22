"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "share-check.json").read_text(encoding="utf-8"))
SMALL = FIXTURE["small_example"]
PLAN = [(row["participant"], row["owner"], row["tampering"]) for row in FIXTURE["round"]]
RIGHT = [row["fits"] for row in FIXTURE["round"]]  # only participants 1 and 4 hold honest shares
SOLUTION = (ROOT / "solutions" / "share_check.py").read_text(encoding="utf-8")


def small_round(plan=PLAN):
    """The dealing with f(x) = 1 + 2x + ... + 6x^5. Its numbers are small, so the check is fast."""
    return oracle.hand_out(SMALL["coefficients"], plan)


def program(before="", after=""):
    """The worked solution as a program, with one place changed when asked."""
    if SOLUTION.count(before) != 1 and before:
        raise AssertionError(f"the solution no longer contains {before!r} exactly once")
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "share_check.py"
        path.write_text(SOLUTION.replace(before, after) if before else SOLUTION, encoding="utf-8")
        return run_game.load_program(path)()


def verdicts(start, dealt):
    """The answer of a program for a given round."""
    return start(run_game.open_oracle(oracle.Game("share-check", dealt))[0])


class FixtureTests(unittest.TestCase):
    def test_gmp_and_hand_calculated_values_are_reproduced(self):
        self.assertEqual((str(oracle.P), oracle.G), (FIXTURE["p"], FIXTURE["g"]))
        self.assertEqual(oracle.P, 2 * oracle.Q + 1)
        for expected in (FIXTURE, SMALL):
            coefficients = [int(a) for a in expected["coefficients"]]
            honest = [oracle.value_at(coefficients, i) for i in range(1, 7)]
            shortened = [oracle.value_at(coefficients[:-1], i) for i in range(1, 7)]
            self.assertEqual(honest, [int(y) for y in expected["honest_shares"]])
            self.assertEqual(shortened, [int(y) for y in expected["shares_without_the_last_term"]])
            dealt = oracle.hand_out(coefficients, PLAN)
            self.assertEqual(dealt.commitments, [int(c) for c in expected["commitments"]])
            fits = [oracle.fits_commitments(dealt.commitments, share.participant, share.value) for share in dealt.shares]
            self.assertEqual(fits, RIGHT)
            if expected is FIXTURE:
                self.assertEqual([str(share.value) for share in dealt.shares], [row["share"] for row in FIXTURE["round"]])


class GameTests(unittest.TestCase):
    def test_every_plan_follows_the_rules_and_every_set_occurs(self):
        sets, sizes = set(), [0] * 7
        for _ in range(3000):
            plan = oracle.plan_shares()
            self.assertEqual(sorted(participant for participant, _, _ in plan), [1, 2, 3, 4, 5, 6])
            self.assertFalse(any(participant in (place, place + 1) for place, (participant, _, _) in enumerate(plan)))
            swapped = [(participant, owner) for participant, owner, tampering in plan if tampering == "swapped"]
            self.assertEqual(len(swapped), 2)
            self.assertEqual(swapped[0], swapped[1][::-1])
            self.assertEqual(sum(tampering == "last-commitment" for _, _, tampering in plan), 1)
            tampered = sorted(participant for participant, _, tampering in plan if tampering != "none")
            sets.add(tuple(tampered))
            sizes[len(tampered)] += 1
        self.assertEqual({len(chosen) for chosen in sets}, {3, 4, 5})
        self.assertEqual(len(sets), 41)  # C(6,3) + C(6,4) + C(6,5)
        # The sets are equally likely. Each bound is more than 6 standard deviations away.
        for size, count, bound in ((3, 20, 180), (4, 15, 180), (5, 6, 130)):
            self.assertLess(abs(sizes[size] - 3000 * count / 41), bound)

    def test_careless_checks_and_constant_answers_lose(self):
        complete = program()
        no_last = program("enumerate(C)", "enumerate(C[:-1])")
        any_number = program("return [share_is_honest(item[\"participant\"], int(item[\"share\"]), C, g, p) for",
                             "return [any(share_is_honest(i, int(item[\"share\"]), C, g, p) for i in range(1, 7)) for")
        place = program("return [share_is_honest(item[\"participant\"], int(item[\"share\"]), C, g, p) for item in info[\"shares\"]]",
                        "return [share_is_honest(i, int(item[\"share\"]), C, g, p) for i, item in enumerate(info[\"shares\"], 1)]")
        for _ in range(10):
            dealt = small_round(oracle.plan_shares())
            self.assertTrue(oracle.judge(verdicts(complete, dealt), dealt).won)
            self.assertIn("last commitment is left out", oracle.judge(verdicts(no_last, dealt), dealt).detail)
            result = oracle.judge(verdicts(any_number, dealt), dealt)
            self.assertFalse(result.won)
            self.assertRegex(result.detail, "swapped two shares.* 4 of 6 verdicts")
            self.assertFalse(oracle.judge(verdicts(place, dealt), dealt).won)
            for constant in (True, False):
                self.assertFalse(oracle.judge([constant] * 6, dealt).won)

    def test_each_win_condition_and_each_explanation(self):
        dealt = small_round()

        def result(*wrong):
            return oracle.Game("share-check", dealt).finish([verdict != (place in wrong) for place, verdict in enumerate(RIGHT)])

        self.assertEqual(result(), (True, "All 6 verdicts are right",
                                    "Your program accepted the honest shares of participants 1 and 4. "
                                    "It rejected the tampered shares of participants 2, 3, 5 and 6."))
        for place, title, words in (
            (0, "A tampered share was accepted", "participant 3. It fits when the last commitment is left out."),
            (1, "A tampered share was accepted", "participant 6. The dealer added 1 to it"),
            (2, "A tampered share was accepted", "participant 5. The dealer swapped two shares: this one belongs to participant 2."),
            (3, "An honest share was rejected", "participant 1, but this share fits all 6 commitments."),
            (4, "A tampered share was accepted", "participant 2. The dealer swapped two shares: this one belongs to participant 5."),
            (5, "An honest share was rejected", "participant 4, but this share fits all 6 commitments."),
        ):
            won, found, detail = result(place)
            self.assertEqual((won, found), (False, title))
            self.assertIn(words, detail)
            self.assertIn("5 of 6 verdicts were right.", detail)
        both = result(*range(6))
        self.assertEqual(both.title, "A tampered share was accepted")
        self.assertIn("0 of 6 verdicts were right.", both.detail)
        one_honest = small_round([(i, owner, "plus-one" if i == 1 else tampering) for i, owner, tampering in PLAN])
        self.assertIn("the honest share of participant 4.", oracle.judge([False] * 5 + [True], one_honest).detail)

    def test_info_gives_the_public_values_only_and_every_game_is_new(self):
        first, second = oracle.create_game("share-check").info(), oracle.create_game("share-check").info()
        self.assertEqual(set(first), {"p", "g", "commitments", "shares"})
        self.assertEqual({tuple(item) for item in first["shares"]}, {("participant", "share")})
        self.assertFalse(set(first["commitments"]) & set(second["commitments"]))
        self.assertFalse({item["share"] for item in first["shares"]} & {item["share"] for item in second["shares"]})
        fixed = oracle.Game("share-check", oracle.hand_out([int(a) for a in FIXTURE["coefficients"]], PLAN)).info()
        self.assertEqual(fixed, {
            "p": FIXTURE["p"], "g": FIXTURE["g"], "commitments": FIXTURE["commitments"],
            "shares": [{"participant": row["participant"], "share": row["share"]} for row in FIXTURE["round"]],
        })

    def test_wrong_answers_arguments_and_extra_calls_stop_the_game(self):
        def finish(answer):
            return oracle.Game("share-check", small_round()).finish(answer)

        self.assertTrue(finish(tuple(RIGHT)).won)
        for wrong in (None, True, 1, "TFFTFF", bytes(6), {"a": True}):
            with self.assertRaisesRegex(TypeError, "must return a list of 6 verdicts"):
                finish(wrong)
        for wrong in ([], RIGHT[1:], RIGHT + [True]):
            with self.assertRaisesRegex(ValueError, f"exactly 6 verdicts, one for each share, but the list has {len(wrong)}"):
                finish(wrong)
        for wrong in (1, 0, "True", None, [True]):
            with self.assertRaisesRegex(TypeError, "Item 2 of your list is not True or False"):
                finish([True, True, wrong, True, True, True])
        for wrong in ((1,), ("p",), ([1],), (None, None)):
            with self.assertRaisesRegex(TypeError, "nothing between the parentheses"):
                oracle.Game("share-check", small_round()).info(*wrong)
        game = oracle.Game("share-check", small_round())
        for number in range(oracle.INFO_LIMIT):
            game.info(*([None], [[]], [])[number % 3])
        with self.assertRaisesRegex(RuntimeError, "at most 8 calls"):
            game.info()


class ProgramTests(unittest.TestCase):
    def test_the_solution_wins_fresh_games_and_the_control_does_not(self):
        for _ in range(2):
            self.assertTrue(run_game.play(program(), "share-check").won)
            self.assertFalse(run_game.play(program("enumerate(C)", "enumerate(C[:-1])"), "share-check").won)

    def test_the_command_line_counts_the_wins(self):
        for folder, line in (("solutions", "share-check: 2/2 wins"), ("starters", "share-check: 0/2 wins")):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(ROOT / folder / "share_check.py"), "--trials", "2"]
            done = subprocess.run(command, capture_output=True, text=True, check=True)
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
