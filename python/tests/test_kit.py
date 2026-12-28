"""Checks for the take-home kit. Run from the kit's folder: python3 -m unittest discover -s tests"""

import json
import unittest
from itertools import combinations

from kit_checks import ROOT, FrameChecks, oracle, run_game

KNOWN = json.loads((ROOT / "fixtures" / "which_alarm.json").read_text(encoding="utf-8"))["voters"]
FACTS = ("voter_wants", "audited_ballot_holds", "cast_ballot_holds", "same_ballot_as_another_voter",
         "board_change", "change_time", "trustee_counts")


def right(one):
    return dict(zip(oracle.CHECKS, oracle.expected(one)))


# What a student who has understood only half of the lab may write: one check wrong, the other three right.
# Each entry is the check and the careless rule for it.
CARELESS = {
    "the cast check notices a changed vote": ("cast", lambda one: one["cast_ballot_holds"] != one["voter_wants"]),
    "the audit speaks about the ballot that was cast": ("audit", lambda one: one["cast_ballot_holds"] != one["voter_wants"]),
    "the audit speaks about both ballots": ("audit", lambda one: one["voter_wants"] != one["audited_ballot_holds"]
                                            or one["voter_wants"] != one["cast_ballot_holds"]),
    "the tracker shows every change of the board": ("tracker", lambda one: one["cast_ballot_holds"] == 2 or one["board_change"] != "none"),
    "the tracker shows only a ballot that is missing": ("tracker", lambda one: one["cast_ballot_holds"] == 2 or (
        one["board_change"] == "removed" and one["change_time"] == "before_lookup" and not one["same_ballot_as_another_voter"])),
    "the copy of another voter does not matter": ("tracker", lambda one: one["cast_ballot_holds"] == 2 or one["change_time"] == "before_lookup"),
    "the time of the change does not matter": ("tracker", lambda one: one["cast_ballot_holds"] == 2 or (
        one["board_change"] != "none" and not one["same_ballot_as_another_voter"])),
    "a refused ballot is on the board": ("tracker", lambda one: one["change_time"] == "before_lookup" and not one["same_ballot_as_another_voter"]),
    "the tracker shows a changed vote": ("tracker", lambda one: right(one)["tracker"] or one["cast_ballot_holds"] != one["voter_wants"]),
    "the tally check notices every change of the board": ("tally", lambda one: one["trustee_counts"] == "all_but_one" or one["board_change"] != "none"),
    "the tally check notices every late change": ("tally", lambda one: one["trustee_counts"] == "all_but_one" or one["change_time"] == "after_lookup"),
    "an old copy of the board is always wrong": ("tally", lambda one: one["trustee_counts"] != "board_at_count"),
    "an old copy of the board is always right": ("tally", lambda one: one["trustee_counts"] == "all_but_one"),
    "the tally check notices only a ballot that is missing": ("tally", lambda one: one["trustee_counts"] == "all_but_one" or (
        one["trustee_counts"] == "board_at_lookup" and one["change_time"] == "after_lookup" and one["board_change"] == "removed")),
    "the tally check notices a refused ballot": ("tally", lambda one: right(one)["tally"] or (
        one["trustee_counts"] == "board_at_lookup" and one["cast_ballot_holds"] == 2)),
    "the tally check notices a changed vote": ("tally", lambda one: right(one)["tally"] or one["cast_ballot_holds"] == 1 - one["voter_wants"]),
    "an old copy of the board is wrong when the board was ever changed": ("tally", lambda one: one["trustee_counts"] == "all_but_one" or (
        one["trustee_counts"] == "board_at_lookup" and one["board_change"] != "none")),
    "leaving one ballot out does not matter for a refused ballot": ("tally", lambda one: right(one)["tally"] and not (
        one["trustee_counts"] == "all_but_one" and one["cast_ballot_holds"] == 2)),
    "the trustee leaves out the ballot of this voter": ("tally", lambda one: right(one)["tally"] and not (
        one["trustee_counts"] == "all_but_one" and (one["cast_ballot_holds"] == 2 or one["board_change"] != "none"))),
    "the copy of another voter also hides a late change": ("tally", lambda one: one["trustee_counts"] == "all_but_one" or (
        right(one)["tally"] and not one["same_ballot_as_another_voter"])),
    "the copy of another voter hides only a removal": ("tracker", lambda one: right(one)["tracker"] or (
        one["change_time"] == "before_lookup" and one["board_change"] == "replaced")),
    "the copy of another voter hides only a replacement": ("tracker", lambda one: right(one)["tracker"] or (
        one["change_time"] == "before_lookup" and one["board_change"] == "removed")),
    "a refused ballot makes the audit fail": ("audit", lambda one: right(one)["audit"] or one["cast_ballot_holds"] == 2),
    **{f"the {check} check is always quiet": (check, lambda one: False) for check in oracle.CHECKS},
    **{f"the {check} check always raises the alarm": (check, lambda one: True) for check in oracle.CHECKS},
}


class VerifiableBallotTests(FrameChecks, unittest.TestCase):
    EXERCISE = "which-alarm"
    SOLUTION = STARTER = "which_alarm.py"
    # This program believes that the audit speaks about the ballot that was cast.
    CONTROL = ('voter["audited_ballot_holds"] !=', 'voter["cast_ballot_holds"] !=')
    WRONG_ITEMS = (True, None, "cast", [False] * 4, {}, {"cast": True, "audit": False, "tracker": False},
                   {"cast": True, "audit": False, "tracker": False, "tally": 0},
                   {"cast": True, "audit": False, "tracker": False, "tally": False, "board": False})

    def wrong(self, answer):
        return {**answer, "tally": not answer["tally"]}

    def test_the_voters_worked_out_by_hand(self):
        voters = [{name: one[name] for name in FACTS} for one in KNOWN]
        self.assertEqual(self.program()(run_game.open_oracle(oracle.create_game(self.EXERCISE, voters))[0]), [one["alarms"] for one in KNOWN])
        election = oracle.new_election()
        for facts, one in zip(voters, KNOWN):
            outcome = oracle.follow(facts, election)
            self.assertEqual(outcome.answer, one["alarms"], one["why"])
            for name, value in facts.items():
                self.assertIn(f"{name} = {value}", outcome.why)

    def test_the_real_checks_agree_with_the_reasoning_for_every_story(self):
        election, stories = oracle.new_election(), list(oracle.every_voter())
        self.assertEqual((len(stories), len({oracle.expected(one) for one in stories})), (252, 12))
        for one in stories:
            self.assertEqual(oracle.follow(one, election).answer, right(one), one)

    def test_every_half_right_rule_loses_every_game(self):
        for _ in range(100):
            voters = oracle.draw_voters()
            self.assertEqual(len(voters), oracle.VOTERS)
            for name, (check, rule) in CARELESS.items():
                self.assertTrue(any(rule(one) != right(one)[check] for one in voters), name)

    def test_every_near_miss_loses_every_game(self):
        stories, wrong = oracle.STORIES, {}
        for check in oracle.CHECKS:
            for rule in oracle.near_misses(check):
                shown = tuple(place for place, one in enumerate(stories) if oracle.raises(rule, one) != right(one)[check])
                if shown:
                    wrong[check, shown] = rule
        self.assertEqual((len(wrong), len(oracle.LESSONS)), (466, 93))
        for _ in range(100):
            drawn = {stories.index(one) for one in oracle.draw_voters()}
            for (check, shown), rule in wrong.items():
                self.assertFalse(drawn.isdisjoint(shown), (check, rule))

    def test_the_voters_stand_in_random_order(self):
        games, places = 1000, range(oracle.VOTERS)
        kinds, alike = {}, dict.fromkeys(combinations(places, 2), 0)
        for _ in range(games):
            answers = [oracle.expected(one) for one in oracle.draw_voters()]
            for place, answer in enumerate(answers):
                kinds.setdefault(answer, [0] * oracle.VOTERS)[place] += 1
            for one, two in alike:
                alike[one, two] += answers[one] == answers[two]
        # Every kind of answer is equally frequent at every place, and every two places agree equally often.
        # The bound is six standard deviations, so a fair order fails only a few times in a million runs.
        self.assertEqual(len(kinds), 12)
        for counts in (*kinds.values(), [*alike.values()]):
            mean = sum(counts) / len(counts)
            self.assertLess(max(abs(count - mean) for count in counts), 6 * (mean * (1 - mean / games)) ** 0.5)

    def test_one_wrong_check_is_enough_to_lose(self):
        voters = [{name: one[name] for name in FACTS} for one in KNOWN[:6]]
        for check in oracle.CHECKS:
            answer = [dict(one["alarms"]) for one in KNOWN[:6]]
            answer[3][check] = not answer[3][check]
            self.assertFalse(oracle.create_game(self.EXERCISE, voters).finish(answer).won, check)

    def test_the_group_and_the_proofs_are_sound(self):
        self.assertEqual((oracle.P.bit_length(), oracle.Q.bit_length(), (oracle.P - 1) % oracle.Q), (1024, 160, 0))
        self.assertEqual(oracle.G, pow(2, (oracle.P - 1) // oracle.Q, oracle.P))
        # Fermat's test with a few bases: a number that is not prime almost never passes.
        for number in (oracle.P, oracle.Q):
            self.assertTrue(all(pow(base, number - 1, number) == 1 for base in (2, 3, 5, 7, 11)))
        secret, key, others = oracle.new_election()
        for place in range(8):
            proof = list(others[1].proof)
            proof[place] = proof[place] * oracle.G % oracle.P if place < 4 else (proof[place] + 1) % oracle.Q
            self.assertFalse(oracle.proof_holds(key, others[1]._replace(proof=oracle.Proof(*proof))), place)
        self.assertFalse(oracle.proof_holds(key, others[0]._replace(proof=others[1].proof)))
        self.assertEqual(oracle.tally_total(key, others, oracle.publish_tally(secret, key, others)), 1)
        counted, factor, proof = oracle.publish_tally(secret, key, others)
        self.assertIsNone(oracle.tally_total(key, others, (counted, factor * oracle.G % oracle.P, proof)))


if __name__ == "__main__":
    unittest.main()
