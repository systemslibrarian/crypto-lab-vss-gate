def share_is_honest(i: int, y: int, C: list[int], g: int, p: int) -> bool:
    """Decide whether the share y of participant i fits the commitments C[0], C[1], ... C[5]."""
    # TODO: calculate both sides of the check from step 2 of the page, and compare them.
    # pow(a, b, p) gives a to the power b, modulo p. It is fast, also for very large numbers.
    # For now this accepts every share, so it also accepts the tampered ones.
    return True


def predict(scenario) -> list[bool]:
    info = scenario.info()
    g, p = info["g"], int(info["p"])
    C = [int(text) for text in info["commitments"]]

    verdicts = []
    for item in info["shares"]:
        i, y = item["participant"], int(item["share"])
        accept = share_is_honest(i, y, C, g, p)
        print(f"participant {i}, share {str(y)[:14]}..., accept: {accept}")
        verdicts.append(accept)

    # One verdict for each share, in the order in which you received them.
    return verdicts
