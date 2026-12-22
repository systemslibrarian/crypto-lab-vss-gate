def share_is_honest(i: int, y: int, C: list[int], g: int, p: int) -> bool:
    # Left side: g to the power of the share.
    left = pow(g, y, p)

    # Right side: the same number, calculated from the commitments only.
    # C[j] is g to the power a_j, so C[j] to the power i**j is g to the power a_j * i**j.
    # Multiplying these numbers adds their exponents. The sum of all a_j * i**j is f(i),
    # and f(i) is the honest share of participant i.
    right = 1
    for j, commitment in enumerate(C):
        right = right * pow(commitment, i**j, p) % p

    return left == right


def predict(scenario) -> list[bool]:
    info = scenario.info()
    g, p = info["g"], int(info["p"])
    C = [int(text) for text in info["commitments"]]

    # Use the number of the participant who received the share, not its place in the list.
    return [share_is_honest(item["participant"], int(item["share"]), C, g, p) for item in info["shares"]]
