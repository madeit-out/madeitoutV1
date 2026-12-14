"""Group planning maths: splitting shared costs and settling up.

Money is kept in integer cents so balances always add up to exactly zero.
"""


def to_cents(amount):
    """Parse a user-entered amount ("12.5", 12.5, "1,200") into cents.

    Returns None for anything that is not a positive amount.
    """
    if isinstance(amount, bool):
        return None
    try:
        value = float(str(amount).replace(",", "").replace("$", "").strip())
    except (TypeError, ValueError):
        return None
    cents = round(value * 100)
    if cents <= 0 or cents > 10_000_000_00:  # $10M cap keeps typos out
        return None
    return cents


def split_cents(total, people):
    """Split total cents evenly between people, in order.

    Leftover cents go one each to the first people, so shares differ by at
    most a cent and always sum to the total.
    """
    people = list(people)
    if not people:
        return {}
    base, extra = divmod(total, len(people))
    return {p: base + (1 if i < extra else 0) for i, p in enumerate(people)}


def compute_balances(expenses, members):
    """Net balance per member in cents: positive means the group owes them.

    Each expense is a dict with paid_by, amount_cents and split_among. A
    settle-up payment is just an expense paid by the debtor and split to the
    creditor alone, so it needs no special case here.
    """
    balances = {m: 0 for m in members}
    for exp in expenses:
        payer = exp["paid_by"]
        balances[payer] = balances.get(payer, 0) + exp["amount_cents"]
        for person, share in split_cents(exp["amount_cents"], exp["split_among"]).items():
            balances[person] = balances.get(person, 0) - share
    return balances


def settle_up(balances):
    """Fewest-ish payments that clear every balance.

    Greedy: repeatedly match the biggest debtor with the biggest creditor.
    This needs at most n - 1 payments, which is what people expect from
    apps like Splitwise. Returns [{"from", "to", "amount_cents"}].
    """
    debtors = sorted(((-b, p) for p, b in balances.items() if b < 0), reverse=True)
    creditors = sorted(((b, p) for p, b in balances.items() if b > 0), reverse=True)
    debtors = [[amt, p] for amt, p in debtors]
    creditors = [[amt, p] for amt, p in creditors]
    payments = []
    i = j = 0
    while i < len(debtors) and j < len(creditors):
        amount = min(debtors[i][0], creditors[j][0])
        payments.append({"from": debtors[i][1], "to": creditors[j][1], "amount_cents": amount})
        debtors[i][0] -= amount
        creditors[j][0] -= amount
        if debtors[i][0] == 0:
            i += 1
        if creditors[j][0] == 0:
            j += 1
    return payments
