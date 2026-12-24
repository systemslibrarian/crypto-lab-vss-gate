# VSS Gate Python kit

This kit plays the same game as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-vss-gate/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/share_check.py` and read it. It already turns the numbers into Python integers.
2. Run it. It accepts every share, so it wins no games yet.

   ```sh
   python3 run_game.py starters/share_check.py
   ```

3. Finish `share_is_honest` so that your program accepts every honest share and rejects every
   tampered one.

On Windows, type `py` instead of `python3`.

## The exercise

A dealer shares a secret among six participants, and all six shares are needed to reconstruct it.
The dealer publishes six commitments, one for each coefficient of the polynomial, and then tampers
with 3, 4 or 5 of the shares.

`scenario.info()` returns a dictionary:

| Name | Value |
| --- | --- |
| `p` | the 2048-bit prime, as decimal text |
| `g` | the number 4 |
| `commitments` | a list `C` of six numbers, as decimal text: `C[j]` is g to the power of coefficient j, modulo p. Coefficient 0 is the secret |
| `shares` | a list of six dictionaries, each with `participant` (a number from 1 to 6) and `share` (decimal text) |

`predict(scenario)` must return a list of six verdicts, in the same order as the shares: `True` to
accept a share, `False` to reject it. The shares are not in the order of the participants.

You win a game when all six verdicts are right. Every game is a new dealing with a new secret. Even
the best guess wins only about 1 game in 41. You may call `scenario.info()` up to 8 times per game.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 20` to play more games.

As on the page, your program runs in its own Python process and gets only the methods of the oracle.
The secret values stay in the other process. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

## What is in the kit

- `starters/`: the program for you to finish.
- `solutions/`: a worked answer. Try it yourself first.
- `oracle.py`: the dealer, the check and the rules of the game.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: small helper functions. You do not need to read it.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.

This is a teaching program. It is not constant-time and nobody has audited it, so do not use it for
real keys. Real systems should use a maintained and reviewed library.
