/**
 * Challenge game: predict which checks raise the alarm.
 *
 * Every game follows six voters through a small election in which the device, the board or the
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
import { createScenarioGame, pick, type Outcome, type ScenarioRules } from './scenario-game';

export const VOTERS = 6;
export const CHECKS = ['cast', 'audit', 'tracker', 'tally'] as const;

/** True for every check that raises the alarm. */
export type Alarms = Readonly<Record<(typeof CHECKS)[number], boolean>>;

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
const NAMES: Readonly<Record<(typeof CHECKS)[number], string>> = {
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

/** The answer by reasoning. It is used only to draw the voters. The lab's own checks decide the game. */
export function expected(one: Voter): Alarms {
  const refused = one.cast_ballot_holds === 2;
  return {
    cast: refused,
    audit: one.audited_ballot_holds !== one.voter_wants,
    tracker: refused || (one.change_time === 'before_lookup' && !one.same_ballot_as_another_voter),
    tally: one.trustee_counts === 'all_but_one' || (one.trustee_counts === 'board_at_lookup' && one.change_time === 'after_lookup'),
  };
}

/** Each lesson is a voter for whom a common half-right rule is wrong. Every game holds all of them. */
export function lessons(one: Voter): boolean[] {
  const alarms = expected(one);
  const { board_change: change, same_ballot_as_another_voter: same, trustee_counts: trustee } = one;
  const changedVote = one.cast_ballot_holds === 1 - one.voter_wants;
  const before = one.change_time === 'before_lookup';
  const after = one.change_time === 'after_lookup';
  const oldCopy = trustee === 'board_at_lookup';
  return [
    !alarms.audit && one.cast_ballot_holds !== one.voter_wants, // a good audit says nothing about the ballot that was cast
    alarms.audit, // an audit can raise the alarm
    changedVote && !alarms.tracker, // a changed vote that the voter still finds on the board
    changedVote && !alarms.tally, // a changed vote in a count that fits
    one.cast_ballot_holds === 2 && oldCopy, // a refused ballot was never on the board
    before && same, // the copy of another voter hides the loss
    before && !same && change === 'replaced', // a replaced ballot has another tracker
    after && !same, // the lookup came too early
    change !== 'none' && !alarms.tally, // a count can fit a board that was changed
    after && oldCopy && change === 'replaced', // the trustee multiplied what is no longer there
    after && trustee === 'board_at_count', // a late change that the trustee follows
    oldCopy && !after, // an old copy of an unchanged board is still right
    trustee === 'all_but_one', // a ballot left out of the product
    change === 'removed',
  ];
}

interface Story {
  readonly voter: Voter;
  /** The lessons of this voter, one bit for each. */
  readonly holds: number;
}

const STORIES = new Map<string, Story[]>();
for (const voter of everyVoter()) {
  const answer = JSON.stringify(expected(voter));
  const holds = lessons(voter).reduce((bits, held, place) => (held ? bits + 2 ** place : bits), 0);
  STORIES.set(answer, [...(STORIES.get(answer) ?? []), { voter, holds }]);
}
/** The 12 possible answers for one voter, each with its stories. */
export const ANSWERS: readonly (readonly Story[])[] = [...STORIES.values()];
const ALL_LESSONS = 2 ** lessons(ANSWERS[0]![0]!.voter).length - 1;

/** Draw an answer for each voter, all 12 equally likely, then a story with that answer. Keep a game that holds every lesson. */
export function drawVoters(): Voter[] {
  for (;;) {
    const drawn = Array.from({ length: VOTERS }, () => pick(pick(ANSWERS)));
    if (drawn.reduce((bits, one) => bits | one.holds, 0) === ALL_LESSONS) return drawn.map((one) => one.voter);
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
  const said = (check: (typeof CHECKS)[number]): string => (alarms[check] ? 'alarm' : 'no alarm');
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
  return `Cast check: ${said('cast')}, ${cast}. Audit: ${said('audit')}, ${audit}. Tracker: ${said('tracker')}, ${lookup}. Tally check: ${said('tally')}, ${tally}.`;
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
