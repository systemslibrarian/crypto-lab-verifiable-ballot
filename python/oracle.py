"""The Verifiable Ballot game: 16 voters, four checks, and somebody who may have cheated.

Your job is to predict which checks raise the alarm.

This file is a separate Python version of the game on the page. It really encrypts the ballots, proves
them, posts them, changes them and counts them. Then it runs the four checks and reports what they said.
"""

import secrets
from collections import namedtuple
from hashlib import sha256

from labkit.scenario import Game, Outcome, Round, Rules

EXERCISES = ("which-alarm",)
VOTERS = 16
CHECKS = ("cast", "audit", "tracker", "tally")
SHAPE = 'a dictionary with True or False for "cast", "audit", "tracker" and "tally". True means that the check raises the alarm.'

# ---------- The group ----------

# A group made for this kit, so that a game takes a fraction of a second: P has 1024 bits and Q has 160.
# The page uses the larger group of RFC 5114, section 2.3. Both numbers are prime, Q divides P - 1, and
# G = 2^((P - 1) / Q) generates the numbers of order Q.
P = int(
    "AD9491EDD8F261EBF46FF3F40E29FB79A9C344CE7B181D8BE142A7398B5CDCADC9B3550B44952C0C51593252AE40092D"
    "CCA07BC4EE86EC04B63EC15F574FC1A9A904054CD3631D45C1C11222A9E3CB3E4CA3ADAF07DF9E61BD6B54E9E3039CBE"
    "91DC09F4B19D803DB8FA6BFFBBB38AEF19DB4D3589919C3E7EC0100E84BF4169", 16)
Q = int("8A4A188CC6727D85D4E709420D465A37A247C20F", 16)
G = int(
    "86DFB899A44AA683EEE5BB2B80103158E4BF28B74F9BD14765ED27589FC6FF977509F78D533BA70462F63CCE4B83A8D2"
    "307207020545B359974D882F11CE8D6371C20126E9660814E83FC0E5C84A59688B87EBA0C9DF507EF5EAB2034A93BCFA"
    "578B48C45EAA9EC8C895F3FD8664D43B33E8105818877D2C3EBA58E0DC3AFF82", 16)
LABEL = "verifiable-ballot-python-kit"


def challenge(*values):
    """A hash of everything that a proof speaks about, as a number below Q."""
    return int.from_bytes(sha256("|".join(format(value, "x") if isinstance(value, int) else value
                                          for value in (LABEL, *values)).encode()).digest(), "big") % Q


def in_group(*values):
    return all(0 < value < P and pow(value, Q, P) == 1 for value in values)


# ---------- Ballots and their proof ----------

Ballot = namedtuple("Ballot", "r s proof")        # (r, s) = (G^k, G^vote * key^k)
Proof = namedtuple("Proof", "a0 b0 a1 b1 c0 c1 f0 f1")


def encrypt(key, vote, coin):
    return pow(G, coin, P), pow(G, vote, P) * pow(key, coin, P) % P


def prove_zero_or_one(key, r, s, vote, coin):
    """Two proofs, "it holds 0" and "it holds 1". One is real, and the other one is made up backwards."""
    other = 1 - vote
    c_other, f_other, k = (secrets.randbelow(Q) for _ in range(3))
    shifted = s * pow(G, -other, P) % P
    made_up = (pow(G, f_other, P) * pow(r, -c_other, P) % P, pow(key, f_other, P) * pow(shifted, -c_other, P) % P)
    real = (pow(G, k, P), pow(key, k, P))
    (a0, b0), (a1, b1) = (real, made_up) if vote == 0 else (made_up, real)
    c_real = (challenge("zero-one", key, r, s, a0, b0, a1, b1) - c_other) % Q
    f_real = (k + c_real * coin) % Q
    if vote == 0:
        return Proof(a0, b0, a1, b1, c_real, c_other, f_real, f_other)
    return Proof(a0, b0, a1, b1, c_other, c_real, f_other, f_real)


def proof_holds(key, ballot):
    """The cast check: do the five equations say that this ballot holds 0 or 1?"""
    r, s, (a0, b0, a1, b1, c0, c1, f0, f1) = ballot
    if not in_group(r, s, a0, b0, a1, b1):
        return False
    return (pow(G, f0, P) == a0 * pow(r, c0, P) % P
            and pow(G, f1, P) == a1 * pow(r, c1, P) % P
            and pow(key, f0, P) == b0 * pow(s, c0, P) % P
            and pow(key, f1, P) == b1 * pow(s * pow(G, -1, P), c1, P) % P
            and (c0 + c1) % Q == challenge("zero-one", key, r, s, a0, b0, a1, b1))


def make_ballot(key, vote):
    """Return a ballot and the random number that an audit would ask for."""
    coin = secrets.randbelow(Q)
    r, s = encrypt(key, vote, coin)
    if vote in (0, 1):
        return Ballot(r, s, prove_zero_or_one(key, r, s, vote, coin)), coin
    # Nobody can prove that a 2 is 0 or 1. The device attaches the proof of another ballot.
    return Ballot(r, s, make_ballot(key, 1)[0].proof), coin


def tracker(ballot):
    return challenge("tracker", ballot.r, ballot.s, *ballot.proof)


# ---------- The count ----------

def product(board):
    r = s = 1
    for ballot in board:
        r, s = r * ballot.r % P, s * ballot.s % P
    return r, s


def publish_tally(secret, key, board):
    """The trustee multiplies the ballots, opens only the product and proves that this was done with the right key."""
    r, s = product(board)
    factor, k = pow(r, secret, P), secrets.randbelow(Q)
    a, b = pow(G, k, P), pow(r, k, P)
    c = challenge("decrypt", key, r, s, factor, a, b)
    return (r, s), factor, (a, b, (k + c * secret) % Q)


def tally_total(key, board, published):
    """The tally check: the number of yes votes, or None when the published count does not fit the board."""
    (r, s), factor, (a, b, f) = published
    if (r, s) != product(board) or not in_group(factor, a, b):
        return None
    c = challenge("decrypt", key, r, s, factor, a, b)
    if pow(G, f, P) != a * pow(key, c, P) % P or pow(r, f, P) != b * pow(factor, c, P) % P:
        return None
    result = s * pow(factor, -1, P) % P
    return next((total for total in range(len(board) + 1) if pow(G, total, P) == result), None)


# ---------- Drawing the voters ----------

def every_voter():
    """All 252 stories that a voter can have in this game."""
    changes = [("none", "never")] + [(change, time) for change in ("removed", "replaced") for time in ("before_lookup", "after_lookup")]
    for wants in (0, 1):
        for audited in (0, 1):
            for cast in (0, 1, 2):
                for same in (False, True) if cast < 2 else (False,):
                    # The board refuses a ballot that holds 2, so there is nothing to remove later.
                    for change, time in changes if cast < 2 else changes[:1]:
                        for trustee in ("board_at_count", "board_at_lookup", "all_but_one"):
                            yield {"voter_wants": wants, "audited_ballot_holds": audited, "cast_ballot_holds": cast,
                                   "same_ballot_as_another_voter": same, "board_change": change, "change_time": time,
                                   "trustee_counts": trustee}


# The conditions that a rule for a check can be made of: every value of every fact, and the comparisons of the
# voter's choice and the two ballots.
CONDITIONS = {
    "the voter wants 1": lambda one: one["voter_wants"] == 1,
    "the audited ballot holds 1": lambda one: one["audited_ballot_holds"] == 1,
    "the cast ballot holds 0": lambda one: one["cast_ballot_holds"] == 0,
    "the cast ballot holds 1": lambda one: one["cast_ballot_holds"] == 1,
    "the cast ballot holds 2": lambda one: one["cast_ballot_holds"] == 2,
    "the cast ballot holds the other vote": lambda one: one["cast_ballot_holds"] == 1 - one["voter_wants"],
    "the cast ballot does not hold the choice": lambda one: one["cast_ballot_holds"] != one["voter_wants"],
    "the audited ballot does not hold the choice": lambda one: one["audited_ballot_holds"] != one["voter_wants"],
    "the two ballots hold different votes": lambda one: one["audited_ballot_holds"] != one["cast_ballot_holds"],
    "another voter has the same ballot": lambda one: one["same_ballot_as_another_voter"],
    "the board was changed": lambda one: one["board_change"] != "none",
    "the ballot was removed": lambda one: one["board_change"] == "removed",
    "the ballot was replaced": lambda one: one["board_change"] == "replaced",
    "the change came before the lookup": lambda one: one["change_time"] == "before_lookup",
    "the change came after the lookup": lambda one: one["change_time"] == "after_lookup",
    "the trustee counts the board": lambda one: one["trustee_counts"] == "board_at_count",
    "the trustee counts an old copy": lambda one: one["trustee_counts"] == "board_at_lookup",
    "the trustee leaves one ballot out": lambda one: one["trustee_counts"] == "all_but_one",
}

# The right rules. A rule is a list of cases, and the alarm is raised in any one of them. A case is a list
# of conditions, and it applies when all of them are as stated: True, or False for the opposite. The game
# uses these rules only to draw the voters, never to judge.
RIGHT = {
    "cast": [[("the cast ballot holds 2", True)]],
    "audit": [[("the audited ballot does not hold the choice", True)]],
    "tracker": [[("the cast ballot holds 2", True)],
                [("the change came before the lookup", True), ("another voter has the same ballot", False)]],
    "tally": [[("the trustee leaves one ballot out", True)],
              [("the trustee counts an old copy", True), ("the change came after the lookup", True)]],
}


def raises(rule, one):
    return any(all(CONDITIONS[name](one) is holds for name, holds in case) for case in rule)


def expected(one):
    """The four answers by reasoning."""
    return tuple(raises(RIGHT[check], one) for check in CHECKS)


def near_misses(check):
    """Every rule that is one step away from the right one.

    Always quiet, always an alarm, one case missing or added, or one condition of a case missing, added
    or exchanged. Two more rules need two conditions: a copy that hides only a removal, or only a replacement.
    """
    right, tests = RIGHT[check], [(name, holds) for name in CONDITIONS for holds in (True, False)]
    rules = [[], [[]]] + [[*right, [test]] for test in tests]
    for place, case in enumerate(right):
        before, after = right[:place], right[place + 1:]
        rules.append([*before, *after])
        rules += [[*before, [*case, test], *after] for test in tests]
        for spot in range(len(case)):
            others = case[:spot] + case[spot + 1:]
            if others:
                rules.append([*before, others, *after])
            rules += [[*before, [*others, test], *after] for test in tests]
    if check == "tracker":
        rules += [[*right, [("the change came before the lookup", True), (kind, True)]]
                  for kind in ("the ballot was removed", "the ballot was replaced")]
    return rules


STORIES = list(every_voter())


def find_lessons():
    """The lessons of the game: for each near miss, the stories that show it to be wrong.

    A set that contains a smaller one is left out, because a story from the smaller set shows both. The
    rarest lessons come first.
    """
    true = {name: frozenset(place for place, one in enumerate(STORIES) if holds(one)) for name, holds in CONDITIONS.items()}
    everybody = frozenset(range(len(STORIES)))

    def alarms(rule):
        return frozenset().union(*(everybody.intersection(*(true[name] if holds else everybody - true[name] for name, holds in case))
                                   for case in rule))

    found = {alarms(rule) ^ alarms(RIGHT[check]) for check in CHECKS for rule in near_misses(check)} - {frozenset()}
    kept = []
    for lesson in sorted(found, key=len):
        if not any(smaller <= lesson for smaller in kept):
            kept.append(lesson)
    return kept


LESSONS = find_lessons()


def draw_voters():
    """Draw voters until every lesson is in the game, so that every near miss loses.

    Each voter is a random story for the rarest lesson that is still missing, or any story when none is.
    """
    while True:
        drawn, missing = [], LESSONS
        while len(drawn) < VOTERS:
            place = secrets.choice(sorted(missing[0])) if missing else secrets.randbelow(len(STORIES))
            drawn.append(place)
            missing = [lesson for lesson in missing if place not in lesson]
        if not missing:
            secrets.SystemRandom().shuffle(drawn)
            return [dict(STORIES[place]) for place in drawn]


# ---------- Running it ----------

def new_election():
    """A key, and two other voters: one votes 0 and one votes 1. Everybody in a game shares them."""
    secret = secrets.randbelow(Q - 1) + 1
    key = pow(G, secret, P)
    others = [make_ballot(key, vote)[0] for vote in (0, 1)]
    if not all(proof_holds(key, ballot) for ballot in others):
        raise RuntimeError("The other ballots of this election are broken. Run again.")
    return secret, key, others


def follow(one, election):
    """Follow one voter through the election and run the four checks."""
    secret, key, others = election
    wants, cast, change = one["voter_wants"], one["cast_ballot_holds"], one["board_change"]

    # The device makes a first ballot, and the voter opens it. It is not cast.
    first, coin = make_ballot(key, one["audited_ballot_holds"])
    audit_ok = encrypt(key, wants, coin) == (first.r, first.s)

    # The device makes the ballot that is cast. A clash: another voter already got exactly this ballot.
    mine = others[cast] if one["same_ballot_as_another_voter"] else make_ballot(key, cast)[0]
    cast_ok = proof_holds(key, mine)
    board = [*others, mine] if cast_ok else list(others)

    def change_board():
        if change != "none":
            board.pop()
        if change == "replaced":
            board.append(make_ballot(key, secrets.randbelow(2))[0])

    if one["change_time"] == "before_lookup":
        change_board()
    found = tracker(mine) in [tracker(ballot) for ballot in board]
    at_lookup = list(board)
    if one["change_time"] == "after_lookup":
        change_board()

    counted = {"board_at_count": board, "board_at_lookup": at_lookup, "all_but_one": board[:-1]}[one["trustee_counts"]]
    total = tally_total(key, board, publish_tally(secret, key, counted))
    alarms = {"cast": not cast_ok, "audit": not audit_ok, "tracker": not found, "tally": total is None}
    return Outcome(alarms, explain(one, alarms))


def explain(one, alarms):
    said = {check: "alarm" if alarms[check] else "no alarm" for check in CHECKS}
    wrong_vote = one["cast_ballot_holds"] != one["voter_wants"]
    changed = one["board_change"] != "none"
    cast = "the proof fails, so the board refuses the ballot" if alarms["cast"] else "the proof shows a 0 or a 1"
    if alarms["audit"]:
        audit = "the opened ballot did not hold the voter's choice"
    else:
        audit = "the opened ballot held the voter's choice" + (", but the ballot cast afterwards does not" if wrong_vote else "")
    if alarms["tracker"]:
        found = "the refused ballot is not on the board" if alarms["cast"] else "the ballot is no longer on the board"
    elif one["change_time"] == "before_lookup":
        found = "another voter has the same ballot, and that copy is still on the board"
    else:
        found = "the ballot was on the board at the lookup"
    if alarms["tally"]:
        tally = "the trustee's product is not the product of the ballots on the board"
    else:
        tally = "the trustee's product fits the board" + (", although the board was changed" if changed else "")
    facts = ", ".join(f"{name} = {value}" for name, value in one.items())
    return (f"The facts were: {facts}. Cast check: {said['cast']}, {cast}. Audit: {said['audit']}, {audit}. "
            f"Tracker: {said['tracker']}, {found}. Tally check: {said['tally']}, {tally}.")


# ---------- The rules ----------

def _read(item, place):
    if not isinstance(item, dict) or set(item) != set(CHECKS) or not all(isinstance(value, bool) for value in item.values()):
        raise TypeError(f"Item {place} of your list is not {SHAPE}")
    return {check: item[check] for check in CHECKS}


def say(alarms):
    names = [{"cast": "the cast check", "audit": "the audit", "tracker": "the tracker", "tally": "the tally check"}[check]
             for check in CHECKS if alarms[check]]
    if not names:
        return "no alarm at all"
    return "an alarm from " + " and ".join([", ".join(names[:-1]), names[-1]] if len(names) > 1 else names) + ("" if len(names) == 4 else " only")


RULES = Rules("voter", f"each is {SHAPE}", _read, lambda prediction, answer: prediction == answer, say)


def create_game(exercise, voters=None):
    if exercise not in EXERCISES:
        raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
    voters = voters or draw_voters()

    def run():
        election = new_election()
        return [follow(one, election) for one in voters]

    return Game(RULES, Round({"voters": voters}, [f"voter {number}" for number in range(1, len(voters) + 1)], run))
