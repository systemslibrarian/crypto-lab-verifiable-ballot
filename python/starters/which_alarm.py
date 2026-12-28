def predict(scenario) -> list[dict[str, bool]]:
    info = scenario.info()

    answers = []
    for number, voter in enumerate(info["voters"], 1):
        if number <= 4:  # look at a few voters first
            print("voter", number)
            for name, value in voter.items():
                print("   ", name, "=", value)
        # TODO: which checks raise the alarm for this voter? True means alarm.
        # For now this says that nobody ever notices anything.
        answers.append({"cast": False, "audit": False, "tracker": False, "tally": False})

    return answers  # one dictionary for each voter, in the same order
