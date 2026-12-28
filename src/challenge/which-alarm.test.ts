import { describe, expect, it } from 'vitest';

import fixture from '../../python/fixtures/which_alarm.json';
import {
  ANSWERS, CHECKS, VOTERS, createWhichAlarmGame, drawVoters, everyVoter, expected, follow, lessons, openElection, rules,
  type Alarms, type Voter,
} from './which-alarm';

/** Voters worked out by hand. The Python kit reproduces the same file. */
const known = fixture.voters as (Voter & { alarms: Alarms; why: string })[];
const facts = ({ alarms: _alarms, why: _why, ...voter }: (typeof known)[number]): Voter => voter;

/** A student's program, written again here. The careless one believes that the audit speaks about the ballot that was cast. */
const predict = (info: { voters: Voter[] }, careless = false): Alarms[] => info.voters.map((one) => {
  const seen = careless ? one.cast_ballot_holds : one.audited_ballot_holds;
  const refused = one.cast_ballot_holds > 1;
  const lost = one.change_time === 'before_lookup' && !one.same_ballot_as_another_voter;
  const stale = one.trustee_counts === 'board_at_lookup' && one.change_time === 'after_lookup';
  return { cast: refused, audit: seen !== one.voter_wants, tracker: refused || lost, tally: stale || one.trustee_counts === 'all_but_one' };
});

/** What a student who has understood only half of the lab may write for one check, with the other three right. */
const holds2 = (one: Voter): boolean => one.cast_ballot_holds === 2;
const wrongVote = (one: Voter): boolean => one.cast_ballot_holds !== one.voter_wants;
const left = (one: Voter): boolean => one.trustee_counts === 'all_but_one';
const old = (one: Voter): boolean => one.trustee_counts === 'board_at_lookup';
const HALF_RIGHT: Record<string, [keyof Alarms, (one: Voter) => boolean]> = {
  'the cast check notices a changed vote': ['cast', wrongVote],
  'the audit speaks about the ballot that was cast': ['audit', wrongVote],
  'the audit speaks about both ballots': ['audit', (one) => wrongVote(one) || one.audited_ballot_holds !== one.voter_wants],
  'the tracker shows every change of the board': ['tracker', (one) => holds2(one) || one.board_change !== 'none'],
  'the tracker shows only a missing ballot': ['tracker', (one) => holds2(one) || (expected(one).tracker && one.board_change === 'removed')],
  'the copy of another voter does not matter': ['tracker', (one) => holds2(one) || one.change_time === 'before_lookup'],
  'the time of the change does not matter': ['tracker', (one) => holds2(one) || (one.board_change !== 'none' && !one.same_ballot_as_another_voter)],
  'a refused ballot is on the board': ['tracker', (one) => expected(one).tracker && !holds2(one)],
  'the tracker shows a changed vote': ['tracker', (one) => expected(one).tracker || wrongVote(one)],
  'the tally check notices every change of the board': ['tally', (one) => left(one) || one.board_change !== 'none'],
  'the tally check notices every late change': ['tally', (one) => left(one) || one.change_time === 'after_lookup'],
  'an old copy is always wrong': ['tally', (one) => left(one) || old(one)],
  'an old copy is always right': ['tally', left],
  'the tally check notices only a missing ballot': ['tally', (one) => left(one) || (expected(one).tally && one.board_change === 'removed')],
  'an old copy lacks the refused ballot': ['tally', (one) => expected(one).tally || (old(one) && holds2(one))],
  'the tally check notices a changed vote': ['tally', (one) => expected(one).tally || one.cast_ballot_holds === 1 - one.voter_wants],
  ...Object.fromEntries(CHECKS.flatMap((check) => [
    [`${check} is always quiet`, [check, () => false]],
    [`${check} always raises the alarm`, [check, () => true]],
  ])),
};

describe('Which-alarm Challenge', () => {
  it("runs the lab's own checks and gets every answer that was worked out by hand", () => {
    const others = openElection();
    expect(known).toHaveLength(8);
    for (const one of known) {
      const outcome = follow(facts(one), others);
      expect(outcome.answer, one.why).toEqual(one.alarms);
      for (const [place, check] of ['Cast check', 'Audit', 'Tracker', 'Tally check'].entries()) {
        expect(outcome.why).toContain(`${check}: ${one.alarms[CHECKS[place]!] ? 'alarm' : 'no alarm'}, `);
      }
    }
    // The first voter is honest all the way: 1 from this voter and 1 from another one.
    expect(follow(facts(known[0]!), others).evidence).toMatchObject({ yes_votes_published: 2, yes_votes_wanted: 2 });
    // The clash: every check is quiet, and the board put a vote of its own in the place of this one.
    expect(follow(facts(known[5]!), others).why).toContain('another voter has the same ballot, and that copy is still on the board');
    expect(others.entries).toHaveLength(2);
  }, 60_000);

  it('agrees with the reasoning for every way to change the board and to count it', () => {
    const others = openElection();
    const ways = everyVoter().filter((one) => one.voter_wants === 1 && one.audited_ballot_holds === 1 && one.cast_ballot_holds !== 0);
    expect(ways).toHaveLength(33);
    for (const one of ways) expect(follow(one, others).answer, JSON.stringify(one)).toEqual(expected(one));
  }, 60_000);

  it('gives the program the facts about the six voters, and nothing about the outcome', async () => {
    const voters = known.slice(0, 6).map(facts);
    expect(await createWhichAlarmGame(voters).oracles.info!(null)).toEqual({ voters });
  });

  it('is won in fresh games with the right rules, and never by a program that trusts the audit too much', async () => {
    for (let trial = 0; trial < 4; trial += 1) {
      const voters = drawVoters();
      const game = createWhichAlarmGame(voters);
      const info = (await game.oracles.info!(null)) as unknown as { voters: Voter[] };
      expect(await game.finish(game.parseResult(predict(info)))).toMatchObject({ won: true, title: 'All 6 predictions are right' });
      const careless = createWhichAlarmGame(voters);
      const lost = await careless.finish(careless.parseResult(predict(info, true)));
      expect(lost.won).toBe(false);
      expect(lost.detail).toMatch(/^Your program predicted (no alarm at all|an alarm from .+)\. Cast check: .+ Audit: .+ Tracker: .+ Tally check: .+\. \d of 6 predictions were right\.$/);
    }
  }, 60_000);

  it('draws games in which every half-right rule is wrong for at least one voter', () => {
    expect(everyVoter()).toHaveLength(252);
    expect(ANSWERS).toHaveLength(12);
    for (let draw = 0; draw < 200; draw += 1) {
      const voters = drawVoters();
      expect(voters).toHaveLength(VOTERS);
      for (const place of lessons(voters[0]!).keys()) expect(voters.some((one) => lessons(one)[place])).toBe(true);
      for (const [name, [check, rule]] of Object.entries(HALF_RIGHT)) {
        expect(voters.some((one) => rule(one) !== expected(one)[check]), name).toBe(true);
      }
    }
  }, 30_000);

  it('counts a voter as right only when all four checks are right, and refuses other items', () => {
    const quiet: Alarms = { cast: false, audit: false, tracker: false, tally: false };
    expect(rules.agrees(quiet, { ...quiet })).toBe(true);
    for (const check of CHECKS) expect(rules.agrees({ ...quiet, [check]: true }, quiet), check).toBe(false);
    expect(rules.say(quiet)).toBe('no alarm at all');
    expect(rules.say({ ...quiet, audit: true })).toBe('an alarm from the audit only');
    expect(rules.say({ ...quiet, cast: true, tracker: true })).toBe('an alarm from the cast check and the tracker only');
    expect(rules.say({ cast: true, audit: true, tracker: true, tally: true })).toBe('an alarm from the cast check, the audit, the tracker and the tally check');
    expect(rules.read({ ...quiet, tally: true }, 0)).toEqual({ ...quiet, tally: true });
    for (const wrong of [true, null, 'cast', [false, false, false, false], {}, { cast: true, audit: false, tracker: false }, { ...quiet, tally: 0 }, { ...quiet, board: false }]) {
      expect(() => rules.read(wrong, 3)).toThrow(/^Item 3 of your list is not a dictionary with True or False/);
    }
  });
});
