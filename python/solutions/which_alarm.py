def alarms(voter):
    # Cast check: the proof only says that the ballot holds 0 or 1. It does not say which.
    refused = voter["cast_ballot_holds"] not in (0, 1)

    # Audit: it opens the first ballot. The ballot that was cast stays closed.
    audit = voter["audited_ballot_holds"] != voter["voter_wants"]

    # Tracker: is a ballot with this tracker on the board at the moment of the lookup?
    # The board never took a refused ballot. The copy of another voter has the same tracker.
    gone = voter["change_time"] == "before_lookup"
    another_copy = voter["same_ballot_as_another_voter"]
    tracker = refused or (gone and not another_copy)

    # Tally check: did the trustee multiply exactly the ballots that are on the board at the count?
    # An old copy is wrong only when the board has changed since then.
    old_copy = voter["trustee_counts"] == "board_at_lookup"
    changed_since = voter["change_time"] == "after_lookup"
    one_missing = voter["trustee_counts"] == "all_but_one"
    tally = one_missing or (old_copy and changed_since)

    return {"cast": refused, "audit": audit, "tracker": tracker, "tally": tally}


def predict(scenario) -> list[dict[str, bool]]:
    return [alarms(voter) for voter in scenario.info()["voters"]]
