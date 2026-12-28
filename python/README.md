# Verifiable Ballot Python kit

This kit plays the same game as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-verifiable-ballot/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/which_alarm.py` and read it. It prints the facts about the first four of the 16 voters of each game.
2. Run it. It says that nobody ever notices anything, so it wins no games yet.

   ```sh
   python3 run_game.py starters/which_alarm.py
   ```

3. Replace the TODO by your own rules.

On Windows, type `py` instead of `python3`.

## The exercise

Sixteen voters use a voting system with encrypted ballots. Each of them is a separate story in the same small
election, next to two other voters. The device, the board or the trustee may cheat. Which of the four
checks raises the alarm?

1. The device makes a first ballot. The voter audits it: the device opens it, and it is not cast.
2. The device makes a second ballot, and the voter casts it. The board takes a ballot only if its 0/1
   proof is valid.
3. The voter looks up the tracker of the cast ballot on the board.
4. The trustee multiplies ballots and publishes the count with a proof. Anybody can compare it with the
   board as it is at the count.

`scenario.info()` returns a dictionary with one entry, `voters`: a list of 16 dictionaries.

| Name | Value |
| --- | --- |
| `voter_wants` | the voter's choice, 0 or 1 |
| `audited_ballot_holds` | what the device put into the first ballot, 0 or 1 |
| `cast_ballot_holds` | what the device put into the second ballot: 0, 1 or 2. For a 2 it attaches the proof of another ballot |
| `same_ballot_as_another_voter` | `True` if the device gave this voter exactly the ballot that another voter already has |
| `board_change` | what the board does to the voter's ballot: `"none"`, `"removed"` or `"replaced"` by a valid ballot of its own |
| `change_time` | `"never"`, `"before_lookup"` or `"after_lookup"`, which is before the count |
| `trustee_counts` | the ballots that the trustee multiplies: `"board_at_count"`, `"board_at_lookup"` or `"all_but_one"`, which is the board at the count without one ballot |

`predict(scenario)` must return a list of 16 dictionaries, in the order of the voters. Each one has
`True` or `False` for these four checks. `True` means that the check raises the alarm.

| Name | The check |
| --- | --- |
| `cast` | the 0/1 proof of the ballot that was cast |
| `audit` | the opened first ballot against the voter's choice |
| `tracker` | is a ballot with this tracker on the board at the lookup? |
| `tally` | is the published count the count of the ballots on the board? |

You win a game when all 16 dictionaries are right. No fixed list of answers wins more than 1 game in 30
million. The voters are drawn so that a near miss loses every game. A near miss is a program with the rules
as the solution writes them, but one condition is missing or another one stands in its place, so that the
rule says something else. A condition says that a fact has a certain value or does not have it, such as "the
ballot was replaced", or that two of these are the same or different: the voter's choice, the audited ballot
and the cast ballot. Other mistakes can win some games, and a few win almost every game. So a high rate is
not a proof that your rules are right.

You may call `scenario.info()` up to 8 times per game. `run_game.py` prints what happened in each
game, then your success rate with a 95% interval. Add `--trials 20` to play more games.

As on the page, your program runs in its own Python process and gets only the methods of the scenario.
The checks run only after your answer is in. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

The separate process keeps your program away from the game that is being played. It does not hide the kit
itself: all files are open, and a program that imports `oracle.py` can call the function `expected`, which
knows the answers. That wins every game and shows nothing. If you hand in your program, it must use only
what `scenario.info()` returns.

## One difference from the page

The page uses a group with numbers of 2048 bits, from RFC 5114. This kit uses a smaller group with numbers
of 1024 bits, made for the kit, because Python would otherwise need about two seconds for every game. The
encryption, the proofs, the board and the count work in the same way.

## What is in the kit

- `starters/`: the program for you to finish.
- `solutions/`: a worked answer. Try it yourself first.
- `oracle.py`: the drawing of the game, the ballots and the four checks.
- `run_game.py`: plays the games and counts the wins.
- `labkit/`: the frame of the game, the separate process and small helper functions. You do not need
  to read it.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.
