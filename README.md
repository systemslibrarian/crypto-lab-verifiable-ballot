# Verifiable Ballot

**Homomorphic tally · disjunctive Chaum–Pedersen · Benaloh challenge**

Browser-based end-to-end verifiable voting — encrypted ballots, zero-knowledge proofs that each ballot is 0 or 1, a homomorphic tally decrypted with a proof, and the cast-or-audit challenge side by side, with a cheating voting device caught by an audit and a clash attack shown fooling individual verification.

## What It Is

A Helios-style election in the browser, organised around the three things a verifiable election lets people check:

- **Cast as intended** — the Benaloh challenge. The device encrypts the voter's choice and commits to it by showing the ballot's tracker; only then does the voter choose to cast it or audit it. An audit reveals the randomness and the voter's own tool re-encrypts her choice.
- **Recorded as cast** — the voter looks up her tracker (a SHA-256 hash of her ballot) on the public bulletin board.
- **Tallied as recorded** — every ballot carries a disjunctive Chaum–Pedersen proof that it encrypts 0 or 1; anyone multiplies the ballots (exponential ElGamal adds under multiplication) and checks the trustee's Chaum–Pedersen proof of the decryption.

Primitives: exponential ElGamal over the RFC 5114 §2.3 group (2048-bit p, 256-bit prime-order subgroup), the disjunctive Chaum–Pedersen 0/1 proof exactly as Helios builds it (Bernhard–Pereira–Warinschi, Appendix B) but with a strong Fiat–Shamir hash, a Chaum–Pedersen decryption proof, SHA-256 (`@noble/hashes`). Security model: one trustee holds the key; the attack exhibits name their own threat model. The verifier modules (`orverify.ts`, `cpverify.ts`) are separate from the provers and do not import them. **Not production software — a teaching demo**, and not a statement about any deployed system.

### Exact encodings

- Every hash input is a list of fields; each field is a 4-byte big-endian length followed by its bytes — UTF-8 for strings, minimal big-endian for integers (0 is one 0x00 byte).
- 0/1 proof challenge (strong, the default): SHA-256 of `"crypto-lab-verifiable-ballot/v1", "zero-one", context, g, X, R, S, A0, B0, A1, B1`, read as a big-endian integer, mod q. The weak form, used only in the Weak Fiat–Shamir exhibit, hashes `A0, B0, A1, B1` alone, as Helios did.
- Decryption proof challenge: `"crypto-lab-verifiable-ballot/v1", "decrypt", context, g, X, R, S, T, A, B`.
- Tracker: SHA-256 of `"tracker", R, S, A0, B0, A1, B1, c0, c1, f0, f1`; the page shows its first 16 hex digits.
- Ballot: (R, S) = (g^r, g^v · X^r), v ∈ {0, 1}. Scalars are drawn by rejection sampling 32 bytes from `crypto.getRandomValues`.

## Exhibits

1. **Why verifiable** — the three properties, who checks each, and what each check does not cover.
2. **Cast a ballot** — encrypt yes or no, see the five proof equations hold, and try a ballot that encrypts 2.
3. **Board & tally** — eight voters, a tracker lookup, a used ballot ID refused, a verified tally and a withheld one.
4. **Audit** — a device that changes votes, caught by cast-or-audit; P(caught) = a · f and a simulation with N and a 95% interval.
5. **Clash attack** — three voters, one shared receipt, every check green and a vote missing.
6. **Weak Fiat–Shamir** — the Bernhard–Pereira–Warinschi forgery: a ballot worth 3 votes passes with the weak hash and fails with the strong one.
7. **Scope & sources.**
8. **Challenge** — a Python program that predicts which check raises the alarm; see [below](#challenge-which-check-raises-the-alarm).

## When to Use It

- To see what each verification step proves, and what it leaves open.
- To watch a cast-or-audit challenge catch a dishonest device.
- To understand why Fiat–Shamir hashes must include the statement.
- **Do NOT** use this as voting software, or to judge any real election system.
- **Do NOT** read a passing check here as "secure": every exhibit says which property it supports and which it does not.

## Live Demo

https://systemslibrarian.github.io/crypto-lab-verifiable-ballot/

Cast an encrypted ballot, check the tally, catch a cheating device with an audit, watch a clash attack pass every voter's check, and forge a 0/1 proof against the weak hash.

## Challenge: Which Check Raises the Alarm?

The [Challenge panel](https://systemslibrarian.github.io/crypto-lab-verifiable-ballot/#challenge) lets students write and run Python in the page. It has one exercise, at advanced level.

| The program receives | It must return |
| --- | --- |
| the facts about 16 voters: what the voter wants, what the device put into the audited ballot and into the cast ballot, whether another voter has the same ballot, what the board changed and when, and which ballots the trustee multiplied | a list of 16 dictionaries, each with `True` or `False` for `cast`, `audit`, `tracker` and `tally`. `True` means that the check raises the alarm |

A game is won only when all answers agree with the lab. The lab computes no outcome before it has the answers. It then makes the ballots with `prepare`, changes the board, and runs its own checks: the 0/1 proof when the board admits the ballot, `auditCheck`, the tracker lookup and `verifyTally`.

| Program | Predicted wins | Why |
| --- | --- | --- |
| The worked solution | every game | It asks what each check looks at, and at which moment. |
| The starter, which says that nobody ever notices anything | none | Every check raises the alarm for at least one voter of every game. |
| A program that believes that the audit speaks about the ballot that was cast | none | In every game at least one device is honest for the audit and cheats afterwards. |
| A near miss: the rules as the solution writes them, but one condition is missing or another one stands in its place, so that the rule says something else | none | The voters are drawn so that every game has one for whom that rule is wrong. The tests also add single conditions and cases to the list of right rules in `which-alarm.ts`, which makes 466 wrong rules in all, and they try 31 half-right rules written out by hand. |
| Any other mistake, such as one more case that takes two conditions to describe, or a slip in the same rules written in another way | from none to almost every game | No game can hold every case. For example, a program that also expects a tally alarm for a copied ballot on an unchanged board wins about 98% of its games. So a high rate is not a proof that the rules are right. |
| Three checks right and a fair coin for the fourth | 1 in 65,536 | Sixteen voters, so 16 coins must be right. |
| Any fixed list of answers | less than 1 in 30 million | The voters stand in random order, and the answers of every game have more than 30 million different orders. |

The page counts wins over 10 to 20 fresh games and shows the success rate with a 95% interval. An exception, a wrong return type or a timeout stops the run as an error and is never counted as a win. A right program never loses by bad luck: the checks have fixed outcomes.

A condition says that a fact has a certain value or does not have it, such as "the ballot was replaced", or that two of these are the same or different: the voter's choice, the audited ballot and the cast ballot. The 18 conditions and the rules of the game are in `src/challenge/which-alarm.ts`. Python runs in the browser with Pyodide, which is served from this site and is loaded only after the first run.

**Python kit.** The panel links to `verifiable-ballot-python-kit.zip`, which plays the same game on your own computer. It needs Python 3.10 or newer and nothing else. One difference from the page: it uses a smaller group, because Python would need about two seconds for every game in the page's group. Its source is in [`python/`](python/), with its own [README](python/README.md).

## What Can Go Wrong

Voters can check that their ballot was counted, and anyone can check the tally, without anyone learning how a voter voted. The checks are mathematics — but each check covers a specific step, and attacks live in the steps no one checks.

## Real-World Usage

- Helios (Adida, USENIX Security 2008) is a web-based open-audit voting system built on Benaloh's cast-or-audit approach; its 2008 version tallied with a mixnet.
- Küsters, Truderung and Vogt (IEEE S&P 2012) showed clash attacks on Wombat voting, used in an election at an Israeli college, and on Helios variants with aliases or detached names; they found the original Helios immune.
- Bernhard, Pereira and Warinschi (ASIACRYPT 2012) showed that Helios used the weak Fiat–Shamir transformation in all its proofs, and report that all known Helios elections produced a valid tally.

## How to Run Locally

```bash
npm ci
npm run dev          # http://localhost:5173/crypto-lab-verifiable-ballot/
npm test             # Python kit tests (Python 3.10 or newer), unit tests and KATs (Vitest)
npm run test:e2e:all # accessibility gate + claims suite (Playwright, builds first)
npm run test:mutations
```

## Build & Verify

- **Unit tests of the exhibits (Vitest): 48 tests**, including:
  - Group: RFC 5114 §2.3 structure, p and q probable primes, and the RFC's Appendix A.3 vector g^xA = yA.
  - Encodings: fixed byte strings for the field encoding and SHA-256 checked against node:crypto.
  - A. Soundness: 1,000 seeded 0/1 ballots verify; the honest prover refuses v = 2 and v = −1; every one of the eight proof fields, the ciphertext, the key and the context, perturbed, fails; six named forgery attempts for an encryption of 2 fail.
  - B. Tally: 101 random ballots decrypt to the count of ones, also checked as S / R^x = g^count.
  - C. Audit: an always-flipping device is caught on the first audit; an honest one passes; P = a · f exactly.
  - D. Clash fixture: every receipt found, every proof valid, IDs and trackers distinct, three ballots for three names, tally 2 of 3, and the receipt collision.
  - E. Weak Fiat–Shamir: the BPW forgery passes the weak verifier for m = 3 and m = −2 and fails the strong one at equation (5) only; BPW's rerandomisation works only against the weak hash.
  - G. Fail-closed: a ballot encrypting 2, a duplicate ballot ID, an invalid decryption proof (tally withheld), and a strong-hash board by default.
- **Claims suite (Playwright): 10 tests** — the cast ballot's five equations and its tracker recomputed from the printed hex with code written in the test, the tally, the audit, both retirements, the weak and strong Fiat–Shamir runs, and the negative claim in its fixture (§4.1d).
- **Maintenance controls: 12 tests** on the workflow, pinning and provenance, run before every build.
- **Mutation ledger: 15 of 15 killed** — the brief's four (challenge split not enforced; only one tally component multiplied; a decryption equation skipped; the audit revealing a different ballot's randomness), the two §4.1d bites, two retirement mutations, the strong hash losing the ciphertext, the subgroup check, the prover's refusal, duplicate IDs, the byte source, the tracker's inputs, and one proving the accessibility gate bites. Run by `scripts/mutate.mjs`; its record is `mutations/observed.json`.
- **Challenge:** see the list below.
- **Accessibility gate:** axe-core WCAG 2.1 A/AA plus arithmetic contrast, non-text contrast, reflow at 380px, scroll-region and focus oracles over every driven state at desktop and phone width. Zero violations.

The Challenge adds:

- 14 unit tests: scenarios worked out by hand and run with the lab's own code, the win and lose check, fresh scenarios, the random order of the voters, and every refused answer.
- 18 tests of the Python kit, which run with `npm test` and need only Python 3.10 or newer.
- 17 browser tests that run real Python in the page, with an axe check of the finished panel at three widths. The accessibility gate drives the Challenge too, with a finished batch, a lost game and a stopped run.
- `npm run test:challenge-mutations`, which makes 6 deliberate mistakes in the rules, one at a time, and requires a named test to fail for each. The record is `mutation-evidence-challenge.json`.

The size budget counts the Challenge apart: 35 kB of JavaScript for the lab itself, as before, and an own limit for the shared student workspace, which loads when its tab first opens. Pyodide loads only after the first run.

## Claim-to-evidence table

The full table is in [claims.md](claims.md): claim, execution mode, the test that pins it, the source section and its interpretation limit. Deterministic correctness, source KATs and property tests gate CI; the audit simulation is displayed with N and a 95% interval and never gates.

## Negative claim

> Every voter's personal check passed and the published tally verifies. Individual verification does not prove each voter saw a different ballot — two voters can be shown the same one.

Evidence fixture (the Clash attack tab): V1, V2 and V3 all vote yes. The device gives V1 and V2 the same ballot; the board keeps one copy and replaces the other with an encryption of 0 it made itself. Three names, three ballots, every receipt found, every proof valid, no repeated ballot ID or tracker, a valid decryption proof — and a tally of 2, under **EVERY CHECK PASSED — AND A VOTE IS MISSING**.

## Notes on the brief

- **Clash fixture corrected.** The brief's fixture had the board record two ballots. In the paper's attack (§2.2, §3.2) the board *replaces* the duplicate with a ballot of its choice, so the number of ballots still matches the voters — that is why the attack survives even when everyone knows who voted. The fixture follows the paper.
- **Which Helios.** Helios 2008 (Adida) tallied with a mixnet and proved decryptions with Chaum–Pedersen. The disjunctive 0/1 proof is the one later Helios versions used, transcribed from Bernhard–Pereira–Warinschi, Appendix B.
- **Benaloh's audit** in the 2006 paper has the device decrypt the audited ballot (§4.2.1); Helios instead reveals the randomness (§2.1). This lab does what Helios does.

## Performance

Making a ballot takes about 17 ms and verifying it about 27 ms (Node 22, RFC 5114 group, BigInt arithmetic); the largest exhibit makes and verifies eight ballots, so everything runs on the main thread. The audit simulation draws two numbers per round.

## Non-goals

Coercion resistance (see Selene), mixnets (marked as an extension point, not built), threshold keys, real elections, and any statement about a deployed system.

## Sources

- B. Adida, "Helios: Web-based Open-Audit Voting", 17th USENIX Security Symposium, 2008 — §2.
- J. Benaloh, "Simple Verifiable Elections", USENIX/ACCURATE EVT 2006 — §4.2.
- R. Küsters, T. Truderung, A. Vogt, "Clash Attacks on the Verifiability of E-Voting Systems", IEEE S&P 2012; full version IACR ePrint 2012/116 — https://eprint.iacr.org/2012/116
- D. Bernhard, O. Pereira, B. Warinschi, "How not to Prove Yourself: Pitfalls of the Fiat-Shamir Heuristic and Applications to Helios", ASIACRYPT 2012 — https://doi.org/10.1007/978-3-642-34961-4_38
- R. Cramer, I. Damgård, B. Schoenmakers, "Proofs of Partial Knowledge and Simplified Design of Witness Hiding Protocols", CRYPTO 1994 — https://doi.org/10.1007/3-540-48658-5_19
- V. Cortier, B. Smyth, "Attacking and fixing Helios: An analysis of ballot secrecy", IEEE CSF 2011 — https://doi.org/10.1109/csf.2011.27
- P. Y. A. Ryan, P. B. Rønne, V. Iovino, "Selene: Voting with Transparent Verifiability and Coercion-Mitigation", Financial Cryptography and Data Security 2016 — https://doi.org/10.1007/978-3-662-53357-4_12
- M. Lepinski, S. Kent, RFC 5114, "Additional Diffie-Hellman Groups for Use with IETF Standards", 2008 — https://datatracker.ietf.org/doc/html/rfc5114

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

## Group status · Dec 2026

Reviewed **31 December 2026**. **OFFICIAL ACTION:** this lab’s group, RFC 5114 §2.3, is the one that IKE calls **group 24**. On 30 December 2026, ODNI, ONCD, NSA, CISA and NIST named IKE groups 22, 23 and 24 as deprecated Diffie–Hellman groups to mitigate immediately. NIST also disallows new Diffie–Hellman key establishment with FIPS 186-type parameters, which have the same shape: a large prime with a small prime-order subgroup. This lab uses the group for ElGamal ballots rather than key exchange, but it rests on the same discrete-logarithm problem. It stays here because it matches the shape of the Helios design that the lab studies. Do not choose it for a new system. The statement publishes no attack, cost, or security level. [Joint statement](https://www.nist.gov/news-events/news/2026/12/usg-follow-joint-statement-post-quantum-cryptography) · [NIST transitions](https://csrc.nist.gov/projects/crypto-transitions) · [RFC 5114](https://datatracker.ietf.org/doc/html/rfc5114) · [dated notice and sources](https://github.com/systemslibrarian/crypto-lab/blob/main/docs/curve-status-2026-12.md)

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **ElGamal construction.** T. Elgamal. A public key cryptosystem and a signature scheme based on discrete logarithms. IEEE Transactions on Information Theory, 1985, pp. 469-472. [doi:10.1109/TIT.1985.1057074](https://doi.org/10.1109/TIT.1985.1057074). The original public-key encryption construction used as background for ballot encryption.
- **SHA-2 component.** National Institute of Standards and Technology (US). Secure Hash Standard (SHS). FIPS 180-4, NIST, 2015. [doi:10.6028/NIST.FIPS.180-4](https://doi.org/10.6028/NIST.FIPS.180-4). The defining SHA-256 and SHA-512 function specification for the hash component.
- **Chaum–Pedersen proof foundation.** David Chaum, Torben Pryds Pedersen. Wallet Databases with Observers. CRYPTO ’92, LNCS 740, pp. 89–105, 1993. [doi:10.1007/3-540-48071-4_7](https://doi.org/10.1007/3-540-48071-4_7). Original Chaum–Pedersen proof foundation for the ballot and decryption verification layers. The disjunctive ballot proof additionally uses an OR composition and a separately specified non-interactive transcript.
- **OR-proof construction.** Ronald Cramer, Ivan Damgård, Berry Schoenmakers. Proofs of Partial Knowledge and Simplified Design of Witness Hiding Protocols. CRYPTO ’94, LNCS 839, pp. 174–187, 1994. [doi:10.1007/3-540-48658-5_19](https://doi.org/10.1007/3-540-48658-5_19). Shows how a prover can prove she knows the solution to some of several problem instances without revealing which; this OR composition is what lets the 0/1 proof in Cast a ballot show that a ballot encrypts 0 or 1 without saying which.
- **Verifiable homomorphic election construction.** Ronald Cramer, Rosario Gennaro, Berry Schoenmakers. A Secure and Optimally Efficient Multi-Authority Election Scheme. EUROCRYPT ’97, LNCS 1233, pp. 103–118, 1997. [doi:10.1007/3-540-69053-0_9](https://doi.org/10.1007/3-540-69053-0_9). Foundational homomorphic election construction combining encrypted votes with validity proofs. Read it as the multi-authority extension and construction context; this lab uses a single trustee and does not implement the complete published scheme.
- **Survey of end-to-end verifiable voting.** Peter Y. A. Ryan, Steve Schneider, Vanessa Teague. End-to-End Verifiability in Voting Systems, from Theory to Practice. IEEE Security & Privacy 13(3), pp. 59–62, 2015. [doi:10.1109/msp.2015.54](https://doi.org/10.1109/msp.2015.54). A short overview of end-to-end verifiability, in which voters audit what the system publishes instead of trusting that it behaved correctly, and of its use in real elections; background for the three checks of Why verifiable.
- **Clash attack.** Ralf Küsters, Tomasz Truderung, Andreas Vogt. Clash Attacks on the Verifiability of E-Voting Systems. IEEE Symposium on Security and Privacy, pp. 395–409, 2012. [doi:10.1109/SP.2012.32](https://doi.org/10.1109/SP.2012.32). Voting machines give different voters the same receipt, so the authorities can replace the spare ballots without being detected; the paper applies it to a Helios variant, and it is the attack of the Clash attack exhibit and of the lab's negative claim.
- **Weak Fiat–Shamir attack on Helios.** David Bernhard, Olivier Pereira, Bogdan Warinschi. How Not to Prove Yourself: Pitfalls of the Fiat-Shamir Heuristic and Applications to Helios. ASIACRYPT 2012, LNCS 7658, pp. 626–643, 2012. [doi:10.1007/978-3-642-34961-4_38](https://doi.org/10.1007/978-3-642-34961-4_38). Shows what goes wrong in Helios when the Fiat–Shamir hash leaves out the statement being proved; its §3 is the forgery of the Weak Fiat–Shamir exhibit, and its Appendix B is the 0/1 proof this lab transcribes for Cast a ballot.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Threshold Decrypt](https://systemslibrarian.github.io/crypto-lab-threshold-decrypt/)
- [ElGamal Plain](https://systemslibrarian.github.io/crypto-lab-elgamal-plain/)
- [ZK Proof Lab](https://systemslibrarian.github.io/crypto-lab-zk-proof-lab/)
- [Commit Gate](https://systemslibrarian.github.io/crypto-lab-commit-gate/)
- [Silent Tally](https://systemslibrarian.github.io/crypto-lab-silent-tally/)
- [Proof Tally](https://systemslibrarian.github.io/crypto-lab-proof-tally/)

<!-- END GENERATED RELATED DEMOS -->

---

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
