/**
 * Challenge game: predict which checks raise the alarm.
 *
 * Every game follows 16 voters through a small election in which the device, the board or the
 * trustee may cheat. The student predicts what the four checks of this lab say: the 0/1 proof of the
 * cast ballot, the audit, the tracker lookup and the tally check. Then the lab makes the ballots,
 * changes the board and runs its own checks.
 */
import type { StudentGame } from 'crypto-lab-hidden-bit/experiments';

import { encrypt } from '../elgamal/exp';
import { auditCheck, prepare, reveal } from '../election/audit';
import { Board } from '../election/board';
import { makeBallot, newElection, tracker, type Ballot, type Election } from '../election/election';
import { trusteeDecrypts, verifyTally } from '../election/tally';
import { cryptoBytes, randomScalar, RFC5114_2048_256 as G } from '../group/modp';
import { DEFAULT_RNG } from '../rng';
import { createScenarioGame, pick, shuffled, type Outcome, type ScenarioRules } from './scenario-game';

export const VOTERS = 16;
export const CHECKS = ['cast', 'audit', 'tracker', 'tally'] as const;
export type Check = (typeof CHECKS)[number];

/** True for every check that raises the alarm. */
export type Alarms = Readonly<Record<Check, boolean>>;

/** The public facts about one voter, with the names that `scenario.info()` uses. */
export interface Voter {
  readonly voter_wants: 0 | 1;
  /** The first ballot. The voter opens it, and it is not cast. */
  readonly audited_ballot_holds: 0 | 1;
  /** The second ballot. A 2 carries the proof of another ballot. */
  readonly cast_ballot_holds: 0 | 1 | 2;
  readonly same_ballot_as_another_voter: boolean;
  readonly board_change: 'none' | 'removed' | 'replaced';
  readonly change_time: 'never' | 'before_lookup' | 'after_lookup';
  readonly trustee_counts: 'board_at_count' | 'board_at_lookup' | 'all_but_one';
}

const SHAPE = 'a dictionary with True or False for "cast", "audit", "tracker" and "tally". True means that the check raises the alarm.';
const NAMES: Readonly<Record<Check, string>> = {
  cast: 'the cast check',
  audit: 'the audit',
  tracker: 'the tracker',
  tally: 'the tally check',
};

export const rules: ScenarioRules<Alarms> = {
  exercise: 'which-alarm',
  noun: 'voter',
  shape: `each is ${SHAPE}`,
  read(item, place) {
    const given = typeof item === 'object' && item !== null && !Array.isArray(item) ? (item as Record<string, unknown>) : {};
    if (Object.keys(given).length !== CHECKS.length || !CHECKS.every((check) => typeof given[check] === 'boolean')) {
      throw new Error(`Item ${place} of your list is not ${SHAPE}`);
    }
    const { cast, audit, tracker: found, tally } = given as Alarms;
    return { cast, audit, tracker: found, tally };
  },
  agrees: (prediction, answer) => CHECKS.every((check) => prediction[check] === answer[check]),
  say(alarms) {
    const names = CHECKS.filter((check) => alarms[check]).map((check) => NAMES[check]);
    if (names.length === 0) return 'no alarm at all';
    const last = names.pop()!;
    const list = names.length === 0 ? last : `${names.join(', ')} and ${last}`;
    return `an alarm from ${list}${names.length === CHECKS.length - 1 ? '' : ' only'}`;
  },
  toWire: (alarms) => ({ ...alarms }),
};

/* ---------- Drawing the voters ---------- */

/** All 252 stories that a voter can have in this game. */
export function everyVoter(): Voter[] {
  const voters: Voter[] = [];
  for (const voter_wants of [0, 1] as const) {
    for (const audited_ballot_holds of [0, 1] as const) {
      for (const cast_ballot_holds of [0, 1, 2] as const) {
        // The board refuses a ballot that holds 2, so there is nothing to remove later.
        const refused = cast_ballot_holds === 2;
        for (const same_ballot_as_another_voter of refused ? [false] : [false, true]) {
          for (const board_change of refused ? (['none'] as const) : (['none', 'removed', 'replaced'] as const)) {
            for (const change_time of board_change === 'none' ? (['never'] as const) : (['before_lookup', 'after_lookup'] as const)) {
              for (const trustee_counts of ['board_at_count', 'board_at_lookup', 'all_but_one'] as const) {
                voters.push({ voter_wants, audited_ballot_holds, cast_ballot_holds, same_ballot_as_another_voter, board_change, change_time, trustee_counts });
              }
            }
          }
        }
      }
    }
  }
  return voters;
}

/**
 * The conditions that a rule for a check can be made of: every value of every fact, and the
 * comparisons of the voter's choice and the two ballots.
 */
export const CONDITIONS: Readonly<Record<string, (one: Voter) => boolean>> = {
  'the voter wants 1': (one) => one.voter_wants === 1,
  'the audited ballot holds 1': (one) => one.audited_ballot_holds === 1,
  'the cast ballot holds 0': (one) => one.cast_ballot_holds === 0,
  'the cast ballot holds 1': (one) => one.cast_ballot_holds === 1,
  'the cast ballot holds 2': (one) => one.cast_ballot_holds === 2,
  'the cast ballot holds the other vote': (one) => one.cast_ballot_holds === 1 - one.voter_wants,
  'the cast ballot does not hold the choice': (one) => one.cast_ballot_holds !== one.voter_wants,
  'the audited ballot does not hold the choice': (one) => one.audited_ballot_holds !== one.voter_wants,
  'the two ballots hold different votes': (one) => one.audited_ballot_holds !== one.cast_ballot_holds,
  'another voter has the same ballot': (one) => one.same_ballot_as_another_voter,
  'the board was changed': (one) => one.board_change !== 'none',
  'the ballot was removed': (one) => one.board_change === 'removed',
  'the ballot was replaced': (one) => one.board_change === 'replaced',
  'the change came before the lookup': (one) => one.change_time === 'before_lookup',
  'the change came after the lookup': (one) => one.change_time === 'after_lookup',
  'the trustee counts the board': (one) => one.trustee_counts === 'board_at_count',
  'the trustee counts an old copy': (one) => one.trustee_counts === 'board_at_lookup',
  'the trustee leaves one ballot out': (one) => one.trustee_counts === 'all_but_one',
};

/** One condition, or the opposite of it. */
interface Test { readonly condition: string; readonly holds: boolean }
/** The alarm is raised in any one of these cases. A case applies when all its tests do. */
export type Rule = readonly (readonly Test[])[];

const when = (condition: string, holds = true): Test => ({ condition, holds });

/** The right rules. They are used only to draw the voters. The lab's own checks decide the game. */
export const RIGHT: Readonly<Record<Check, Rule>> = {
  cast: [[when('the cast ballot holds 2')]],
  audit: [[when('the audited ballot does not hold the choice')]],
  tracker: [
    [when('the cast ballot holds 2')],
    [when('the change came before the lookup'), when('another voter has the same ballot', false)],
  ],
  tally: [
    [when('the trustee leaves one ballot out')],
    [when('the trustee counts an old copy'), when('the change came after the lookup')],
  ],
};

export const raises = (rule: Rule, one: Voter): boolean =>
  rule.some((all) => all.every((test) => CONDITIONS[test.condition]!(one) === test.holds));

/** The answer by reasoning. */
export const expected = (one: Voter): Alarms => ({
  cast: raises(RIGHT.cast, one),
  audit: raises(RIGHT.audit, one),
  tracker: raises(RIGHT.tracker, one),
  tally: raises(RIGHT.tally, one),
});

/**
 * Every rule that is one step away from the right one: always quiet, always an alarm, one case
 * missing or added, or one condition of a case missing, added or exchanged. Two more rules need two
 * conditions: a copy of the ballot that hides only a removal, or only a replacement.
 */
export function nearMisses(check: Check): Rule[] {
  const right = RIGHT[check];
  const tests = Object.keys(CONDITIONS).flatMap((condition) => [when(condition), when(condition, false)]);
  const rules: Rule[] = [[], [[]], ...tests.map((test) => [...right, [test]])];
  right.forEach((all, place) => {
    const instead = (...cases: Test[][]): Rule => [...right.slice(0, place), ...cases, ...right.slice(place + 1)];
    rules.push(instead());
    for (const test of tests) rules.push(instead([...all, test]));
    all.forEach((_, spot) => {
      const others = all.filter((__, index) => index !== spot);
      if (others.length > 0) rules.push(instead(others));
      for (const test of tests) rules.push(instead([...others, test]));
    });
  });
  if (check === 'tracker') {
    for (const kind of ['the ballot was removed', 'the ballot was replaced']) {
      rules.push([...right, [when('the change came before the lookup'), when(kind)]]);
    }
  }
  return rules;
}

const STORIES: readonly Voter[] = everyVoter();

/**
 * The lessons of the game. Each one is the set of stories that show one near miss to be wrong. A set
 * that contains a smaller one is left out, because a story from the smaller set shows both. The
 * rarest lessons come first.
 */
export const LESSONS: readonly ReadonlySet<Voter>[] = (() => {
  const found = new Map<string, Set<Voter>>();
  for (const check of CHECKS) {
    const right = STORIES.map((one) => raises(RIGHT[check], one));
    for (const rule of nearMisses(check)) {
      const places = [...STORIES.keys()].filter((place) => raises(rule, STORIES[place]!) !== right[place]);
      if (places.length > 0) found.set(places.join(), new Set(places.map((place) => STORIES[place]!)));
    }
  }
  const kept: Set<Voter>[] = [];
  for (const lesson of [...found.values()].sort((a, b) => a.size - b.size)) {
    if (!kept.some((smaller) => [...smaller].every((one) => lesson.has(one)))) kept.push(lesson);
  }
  return kept;
})();

/**
 * Draw voters until every lesson is in the game, so that every near miss loses. Each voter is a
 * random story for the rarest lesson that is still missing, or any story when none is.
 */
export function drawVoters(): Voter[] {
  for (;;) {
    const drawn: Voter[] = [];
    let missing = LESSONS;
    while (drawn.length < VOTERS) {
      const one = pick(missing.length > 0 ? [...missing[0]!] : STORIES);
      drawn.push(one);
      missing = missing.filter((lesson) => !lesson.has(one));
    }
    if (missing.length === 0) return shuffled(drawn);
  }
}

/* ---------- Running it ---------- */

/** One key, and a board with two other voters: one votes 0 and one votes 1. Every voter of a game starts from it. */
export function openElection(): Board {
  const board = new Board(newElection(G, 'crypto-lab-verifiable-ballot/challenge', cryptoBytes));
  for (const vote of [0, 1] as const) {
    const admitted = board.submit(`other-${vote}`, makeBallot(board.election, vote, cryptoBytes).ballot);
    if (!admitted.ok) throw new Error(admitted.reason);
  }
  return board;
}

function copyOf(board: Board, entries = board.entries): Board {
  const copy = new Board(board.election, board.mode);
  copy.entries.push(...entries);
  return copy;
}

/** The ballot that the voter casts, as the device makes it. */
function castBallot(e: Election, one: Voter, others: Board): Ballot {
  const holds = one.cast_ballot_holds;
  if (one.same_ballot_as_another_voter) return others.entries[holds]!.ballot; // a clash
  if (holds !== 2) return prepare(e, { flip: holds === one.voter_wants ? 0 : 1 }, one.voter_wants, DEFAULT_RNG, cryptoBytes).ballot;
  // Nobody can prove that a 2 is 0 or 1, so the device attaches the proof of a ballot that holds 1.
  return { ct: encrypt(e.G, e.X, 2n, randomScalar(e.G, cryptoBytes)), proof: makeBallot(e, 1, cryptoBytes).ballot.proof };
}

/** Follow one voter through the election and run the lab's four checks. */
export function follow(one: Voter, others: Board): Outcome<Alarms> {
  const e = others.election;
  const wants = one.voter_wants;

  const first = prepare(e, { flip: one.audited_ballot_holds === wants ? 0 : 1 }, wants, DEFAULT_RNG, cryptoBytes);
  const audit = auditCheck(e, first.ballot, first.tracker, wants, reveal(first));

  const mine = castBallot(e, one, others);
  const board = copyOf(others);
  const cast = board.submit('mine', mine);
  const changeBoard = (): void => {
    board.entries.splice(board.entries.findIndex((entry) => entry.id === 'mine'), 1);
    if (one.board_change === 'removed') return;
    const own = board.submit('mine', makeBallot(e, pick([0, 1] as const), cryptoBytes).ballot);
    if (!own.ok) throw new Error(own.reason);
  };

  if (one.change_time === 'before_lookup') changeBoard();
  const found = board.has(tracker(mine));
  const atLookup = copyOf(board);
  if (one.change_time === 'after_lookup') changeBoard();

  const counted = { board_at_count: board, board_at_lookup: atLookup, all_but_one: copyOf(board, board.entries.slice(0, -1)) }[one.trustee_counts];
  const tally = verifyTally(board, trusteeDecrypts(counted, cryptoBytes));

  const answer: Alarms = { cast: !cast.ok, audit: !audit.ok, tracker: !found, tally: !tally.ok };
  return {
    answer,
    why: explain(one, answer),
    evidence: {
      cast_check: cast.ok ? 'the 0/1 proof verifies' : cast.reason,
      audit: audit.reason,
      tally_check: tally.ok ? 'the published count verifies' : tally.reason,
      yes_votes_published: tally.ok ? tally.total : 'withheld',
      yes_votes_wanted: wants + 1, // one of the two other voters votes 1
    },
  };
}

function explain(one: Voter, alarms: Alarms): string {
  const said = (check: Check): string => (alarms[check] ? 'alarm' : 'no alarm');
  const cast = alarms.cast ? 'the proof fails, so the board refuses the ballot' : 'the proof shows a 0 or a 1';
  const audit = alarms.audit
    ? 'the opened ballot did not hold the voter’s choice'
    : `the opened ballot held the voter’s choice${one.cast_ballot_holds === one.voter_wants ? '' : ', but the ballot cast afterwards does not'}`;
  let lookup = 'the ballot was on the board at the lookup';
  if (alarms.tracker) lookup = alarms.cast ? 'the refused ballot is not on the board' : 'the ballot is no longer on the board';
  else if (one.change_time === 'before_lookup') lookup = 'another voter has the same ballot, and that copy is still on the board';
  const tally = alarms.tally
    ? 'the trustee’s product is not the product of the ballots on the board'
    : `the trustee’s product fits the board${one.board_change === 'none' ? '' : ', although the board was changed'}`;
  // The panel shortens a long list of what the program received, so the facts stand here too.
  const facts = Object.entries(one).map(([name, value]) => `${name} = ${value === true ? 'True' : value === false ? 'False' : value}`).join(', ');
  return `The facts were: ${facts}. Cast check: ${said('cast')}, ${cast}. Audit: ${said('audit')}, ${audit}. Tracker: ${said('tracker')}, ${lookup}. Tally check: ${said('tally')}, ${tally}.`;
}

/** One fresh game for the browser Challenge. */
export function createWhichAlarmGame(voters: readonly Voter[] = drawVoters()): StudentGame<Alarms[]> {
  return createScenarioGame(rules, {
    info: { voters: voters.map((one) => ({ ...one })) },
    names: voters.map((_, place) => `voter ${place + 1}`),
    run: async () => {
      const others = openElection();
      const outcomes: Outcome<Alarms>[] = [];
      for (const one of voters) {
        outcomes.push(follow(one, others));
        await new Promise((resolve) => setTimeout(resolve)); // let the page draw between two voters
      }
      return outcomes;
    },
  });
}
