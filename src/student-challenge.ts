import starter from '../python/starters/which_alarm.py?raw';
import solution from '../python/solutions/which_alarm.py?raw';
import { mountScenarioPanel } from './challenge/panel';
import { createWhichAlarmGame } from './challenge/which-alarm';

export function mountVerifiableBallotChallenge(panel: HTMLElement): void {
  mountScenarioPanel(panel, {
    lab: 'verifiable-ballot',
    level: 'Advanced',
    goal: 'Predict which of the four checks raises the alarm when a ballot is altered, dropped or left alone.',
    intro:
      'The tabs above show what each check proves and what it leaves open. Now you put the four checks together. You follow 16 voters whose ballots pass through a device, a board and a trustee, and any of the three may cheat. You write down what each check will say, and then the lab makes the ballots, changes the board and runs its own checks.',
    rules:
      'Every game has 16 new voters. You win a game when all four answers are right for all 16 voters. No fixed list of answers wins more than 1 game in 30 million. A program that is right about three checks and tosses a coin for the fourth wins 1 game in 65,536. The voters are drawn to catch small mistakes. Take the rules as the solution writes them, leave out one condition or put a condition about another fact in its place, and you lose every game. Other mistakes can win some games, and a few win almost every game. An exception, a wrong return type or a timeout stops the run as an error, and an error is never counted as a win.',
    exercise: {
      id: 'which-alarm',
      label: 'Predict which checks raise the alarm',
      description:
        'Every voter gets two ballots from the device. The voter audits the first one, so it is opened and not cast. The voter casts the second one, looks up its tracker on the board, and later the trustee publishes the count. Two other voters are on the same board, one with a 0 and one with a 1. Your program reads what the device, the board and the trustee did, and predicts the four checks.',
      inputHint:
        'Return a list of 16 dictionaries, in the order of the voters. Each one has True or False for "cast", "audit", "tracker" and "tally". True means that the check raises the alarm.',
      apiHint:
        'def predict(scenario) -> list[dict[str, bool]]. Call scenario.info() with nothing between the parentheses. It returns a dictionary with "voters". Each voter has "voter_wants" (0 or 1), "audited_ballot_holds" (0 or 1), "cast_ballot_holds" (0, 1 or 2), "same_ballot_as_another_voter" (True or False), "board_change" ("none", "removed" or "replaced"), "change_time" ("never", "before_lookup" or "after_lookup") and "trustee_counts" ("board_at_count", "board_at_lookup" or "all_but_one").',
      explanation:
        'The success rate is the percentage of fresh games for which all your answers were right. A high rate means that your rules agree with the checks of this lab in the games that were drawn. It is not a proof that they are right for every voter. It says nothing about how often anybody cheats, or about any voting system in use.',
      card: {
        construction:
          'The cast check is the 0/1 proof of the ballot that was cast. The board refuses a ballot whose proof fails. The audit compares the opened first ballot with the voter’s choice. The tracker lookup asks whether a ballot with this tracker is on the board at that moment. The tally check asks whether the trustee multiplied exactly the ballots that are on the board at the count, and used the right key.',
        game: 'The device may put the other vote or a 2 into a ballot. For a 2 it attaches the proof of another ballot. It may also give two voters the same ballot. The board may remove the voter’s ballot or replace it with a valid ballot of its own, before the lookup or after it. After the lookup means before the count. The trustee multiplies the board at the count, an old copy from the time of the lookup, or the board at the count without one ballot.',
        budget: 'Reading the facts is free, and you may do it up to 8 times. You get one list of answers per game.',
        predict:
          'A ballot is removed after the voter has looked it up, and the trustee counts the board as it is. Before you run anything, say which checks notice it.',
        notes: [
          'The cast check is not the property “cast as intended”. That property needs the audit.',
          'Two ballots that are the same have the same tracker.',
          'Nobody in this game compares receipts, and only the trustee keeps an old copy of the board.',
        ],
        links: [
          { href: 'https://doi.org/10.1109/SP.2012.32', label: 'Küsters, Truderung and Vogt: clash attacks' },
          { href: 'https://doi.org/10.1109/msp.2015.54', label: 'Ryan, Schneider and Teague: end-to-end verifiability' },
        ],
      },
      starter,
      solution,
      solutionTitle: 'Ask what each check looks at, and when.',
      prediction: 'Every fresh game is won: 100% success.',
      solutionExplanation:
        'The program asks one question for each check. The proof says only that a ballot holds 0 or 1, so it catches a 2 and never a changed vote. The audit opens the first ballot, so a device that is honest once and cheats afterwards passes. The tracker is about one moment: a ballot that leaves after the lookup was still there, and the copy of another voter answers for a ballot that is gone. A refused ballot never reached the board. The tally check compares the count with the board as it is at the count. It notices a ballot that the trustee left out, and an old copy of a board that has changed since. It does not notice that the board itself lost a ballot. So a vote can be changed or lost while all four checks are quiet.',
      createGame: () => createWhichAlarmGame(),
    },
    returnShape:
      'In this lab, <code>predict(scenario)</code> returns a list of 16 dictionaries. Each one looks like <code>{"cast": False, "audit": True, "tracker": False, "tally": False}</code>.',
    classroom: {
      steps: [
        'Run the starter without changing it. Pick one voter from the printed facts and write down the four answers on paper.',
        'Write a rule in one sentence for each check, before you change the program.',
        'Finish the program and compare your measured success with your prediction.',
        'Change the solution so that the audit looks at the ballot that was cast. Find a voter for whom the answer changes, and say what that voter would believe.',
        'Find the facts for which a vote is changed or lost and no check raises the alarm. For each one, say what somebody would have to do to notice it.',
      ],
      handIn: 'Hand in your four rules, your program, the exported results and your answers to the last two steps.',
    },
  });
}
