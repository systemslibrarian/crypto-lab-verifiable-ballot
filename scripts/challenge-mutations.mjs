/**
 * One deliberate mistake per entry, in the code that decides who wins the Challenge.
 * check-challenge-mutations.mjs applies them one at a time and requires the named test to fail.
 */
export const sourceFile = 'src/challenge/which-alarm.ts';
export const testFile = 'src/challenge';

const frame = 'src/challenge/scenario-game.ts';
const byHand = "runs the lab's own checks and gets every answer that was worked out by hand";

export const mutations = [
  // The win and lose check.
  { name: 'a game with a wrong prediction is won', owner: 'is won only when every prediction is right', file: frame,
    before: 'won: right === cases.length',
    after: 'won: right >= cases.length - 1' },
  { name: 'a wrong prediction counts as right', owner: "counts a voter as right only when all four checks are right, and refuses other items",
    before: "CHECKS.every((check) => prediction[check] === answer[check])",
    after: "CHECKS.some((check) => prediction[check] === answer[check])" },
  // The draw of the voters.
  { name: 'the voters stand in the order in which they were drawn', owner: 'puts the voters of a game into random order, so that no place says anything about the answer',
    before: 'return shuffled(drawn);',
    after: 'return shuffled(drawn).map((_, place) => drawn[place]!);' },
  // The lab's own outcome.
  { name: "the voter looks up the tracker after the late change", owner: byHand,
    before: "const found = board.has(tracker(mine));\n  const atLookup",
    after: "const found = one.change_time !== 'after_lookup' && board.has(tracker(mine));\n  const atLookup" },
  { name: "the tally check gets the ballots that the trustee counted, not the board", owner: byHand,
    before: "verifyTally(board, trusteeDecrypts(counted",
    after: "verifyTally(counted, trusteeDecrypts(counted" },
  { name: "the audit opens a ballot that always holds the voter's choice", owner: byHand,
    before: "flip: one.audited_ballot_holds === wants ? 0 : 1",
    after: "flip: 0" },
];
