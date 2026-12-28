import { describe, expect, it } from 'vitest';

import fixture from '../../python/fixtures/which_alarm.json';
import {
  CHECKS, CONDITIONS, LESSONS, RIGHT, VOTERS, createWhichAlarmGame, drawVoters, everyVoter, expected, follow, nearMisses, openElection,
  raises, rules, type Alarms, type Check, type Rule, type Voter,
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
  'an old copy is wrong when the board was ever changed': ['tally', (one) => left(one) || (old(one) && one.board_change !== 'none')],
  'leaving one ballot out does not matter for a refused ballot': ['tally', (one) => expected(one).tally && !(left(one) && holds2(one))],
  'the trustee leaves out the ballot of this voter': ['tally', (one) => expected(one).tally && !(left(one) && (holds2(one) || one.board_change !== 'none'))],
  'the copy of another voter also hides a late change': ['tally', (one) => left(one) || (expected(one).tally && !one.same_ballot_as_another_voter)],
  'the copy of another voter hides only a removal': ['tracker', (one) => expected(one).tracker || (one.change_time === 'before_lookup' && one.board_change === 'replaced')],
  'the copy of another voter hides only a replacement': ['tracker', (one) => expected(one).tracker || (one.change_time === 'before_lookup' && one.board_change === 'removed')],
  'a refused ballot makes the audit fail': ['audit', (one) => expected(one).audit || holds2(one)],
  ...Object.fromEntries(CHECKS.flatMap((check) => [
    [`${check} is always quiet`, [check, () => false]],
    [`${check} always raises the alarm`, [check, () => true]],
  ])),
};

describe('Which-alarm Challenge', () => {
  it("runs the lab's own checks and gets every answer that was worked out by hand", () => {
    const others = openElection();
    expect(known).toHaveLength(10);
    for (const one of known) {
      const outcome = follow(facts(one), others);
      expect(outcome.answer, one.why).toEqual(one.alarms);
      for (const [place, check] of ['Cast check', 'Audit', 'Tracker', 'Tally check'].entries()) {
        expect(outcome.why).toContain(`${check}: ${one.alarms[CHECKS[place]!] ? 'alarm' : 'no alarm'}, `);
      }
      for (const [name, value] of Object.entries(facts(one))) {
        expect(outcome.why).toContain(`${name} = ${typeof value === 'boolean' ? (value ? 'True' : 'False') : value}`);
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

  it('gives the program the facts about the voters, and nothing about the outcome', async () => {
    const voters = known.slice(0, 6).map(facts);
    expect(await createWhichAlarmGame(voters).oracles.info!(null)).toEqual({ voters });
  });

  it('is won in fresh games with the right rules, and never by a program that trusts the audit too much', async () => {
    for (let trial = 0; trial < 4; trial += 1) {
      const voters = drawVoters();
      const game = createWhichAlarmGame(voters);
      const info = (await game.oracles.info!(null)) as unknown as { voters: Voter[] };
      expect(await game.finish(game.parseResult(predict(info)))).toMatchObject({ won: true, title: 'All 16 predictions are right' });
      const careless = createWhichAlarmGame(voters);
      const lost = await careless.finish(careless.parseResult(predict(info, true)));
      expect(lost.won).toBe(false);
      expect(lost.detail).toMatch(/^Your program predicted (no alarm at all|an alarm from .+)\. The facts were: voter_wants = [01], .+, trustee_counts = \w+\. Cast check: .+ Audit: .+ Tracker: .+ Tally check: .+\. \d+ of 16 predictions were right\.$/);
    }
  }, 60_000);

  it('draws games in which every half-right rule and every near miss is wrong for at least one voter', () => {
    const stories = everyVoter();
    expect(stories).toHaveLength(252);
    // Rules that say something else than the right one, for at least one story.
    const wrong = new Map<string, [Check, Rule]>();
    for (const check of CHECKS) {
      for (const rule of nearMisses(check)) {
        const says = stories.map((one) => Number(raises(rule, one))).join('');
        if (stories.some((one, place) => says[place] !== String(Number(expected(one)[check])))) wrong.set(check + says, [check, rule]);
      }
    }
    expect(wrong.size).toBe(466);
    expect(LESSONS).toHaveLength(93);
    for (let draw = 0; draw < 200; draw += 1) {
      const voters = drawVoters();
      expect(voters).toHaveLength(VOTERS);
      for (const [name, [check, rule]] of Object.entries(HALF_RIGHT)) {
        expect(voters.some((one) => rule(one) !== expected(one)[check]), name).toBe(true);
      }
      for (const [check, rule] of wrong.values()) {
        if (!voters.some((one) => raises(rule, one) !== expected(one)[check])) expect.fail(`${check}: ${JSON.stringify(rule)} wins`);
      }
      // The order of the voters is random. A fixed list wins at most 1 of the orders of these answers.
      const counts = new Map<string, number>();
      for (const one of voters) counts.set(JSON.stringify(expected(one)), (counts.get(JSON.stringify(expected(one))) ?? 0) + 1);
      const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1));
      const orders = [...counts.values()].reduce((left, count) => left / factorial(count), factorial(VOTERS));
      expect(orders).toBeGreaterThan(30_000_000);
    }
  }, 30_000);

  it('puts the voters of a game into random order, so that no place says anything about the answer', () => {
    const games = 3000;
    const kinds = new Map<string, number[]>();
    const alike: number[] = [];
    for (let draw = 0; draw < games; draw += 1) {
      const answers = drawVoters().map((one) => JSON.stringify(expected(one)));
      answers.forEach((answer, place) => {
        const seen = kinds.get(answer) ?? new Array<number>(VOTERS).fill(0);
        seen[place]! += 1;
        kinds.set(answer, seen);
      });
      let pair = 0;
      for (let one = 0; one < VOTERS; one += 1) {
        for (let two = one + 1; two < VOTERS; two += 1, pair += 1) alike[pair] = (alike[pair] ?? 0) + Number(answers[one] === answers[two]);
      }
    }
    // Every kind of answer is equally frequent at every place, and every two places agree equally often.
    // The bound is six standard deviations, so a fair order fails only a few times in a million runs.
    const even = (counts: number[], what: string): void => {
      const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
      for (const count of counts) expect(Math.abs(count - mean), what).toBeLessThan(6 * Math.sqrt(mean * (1 - mean / games)));
    };
    expect(kinds.size).toBe(12);
    for (const [answer, counts] of kinds) even(counts, answer);
    expect(alike).toHaveLength(120);
    even(alike, 'two places');
  }, 30_000);

  it('knows every condition about one fact, so that no value of a fact is forgotten', () => {
    const stories = everyVoter();
    const pattern = (test: (one: Voter) => boolean): string => stories.map((one) => Number(test(one))).join('');
    const listed = new Set(Object.values(CONDITIONS).flatMap((test) => [pattern(test), pattern((one) => !test(one))]));
    for (const name of Object.keys(stories[0]!) as (keyof Voter)[]) {
      for (const value of new Set(stories.map((one) => one[name]))) expect(listed.has(pattern((one) => one[name] === value)), `${name} is ${value}`).toBe(true);
    }
    for (const rule of Object.values(RIGHT)) {
      for (const { condition } of rule.flat()) expect(CONDITIONS[condition], condition).toBeDefined();
    }
  });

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
