import { useState } from "react";
import { format, parseISO } from "date-fns";
import {
  Plus, Receipt, ArrowRight, Hotel, UtensilsCrossed, Car, PartyPopper, Plane, Wallet, HandCoins,
  Trash2, Scale, Users,
} from "lucide-react";
import { GroupAPI } from "../../adapters/apiAdapter";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Avatar from "../ui/Avatar";
import Sheet, { labelClasses, selectClasses } from "./Sheet";
import { formatCents, nameFor } from "./format";

const CATEGORIES = {
  food: { label: "Food & drink", icon: UtensilsCrossed, tone: "bg-amber-50 text-amber-700 ring-amber-200" },
  lodging: { label: "Lodging", icon: Hotel, tone: "bg-violet-50 text-violet-700 ring-violet-200" },
  transport: { label: "Transport", icon: Car, tone: "bg-teal-50 text-teal-700 ring-teal-100" },
  activity: { label: "Activities", icon: PartyPopper, tone: "bg-brand-50 text-brand-700 ring-brand-200" },
  flight: { label: "Flights", icon: Plane, tone: "bg-sky-50 text-sky-700 ring-sky-200" },
  other: { label: "Other", icon: Receipt, tone: "bg-slate-50 text-slate-700 ring-slate-200" },
};
const categoryFor = (c) => CATEGORIES[c] || CATEGORIES.other;

function ExpenseForm({ tripId, members, me, onSaved, onCancel }) {
  const [form, setForm] = useState({
    description: "", amount: "", category: "food", paid_by: me, date: format(new Date(), "yyyy-MM-dd"),
  });
  const [split, setSplit] = useState(members.map((m) => m.id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  const toggle = (id) => setSplit((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const amount = Number(form.amount) || 0;
  const each = split.length ? amount / split.length : 0;

  const submit = async (e) => {
    e.preventDefault();
    if (!split.length) return setError("Split it with at least one person.");
    setSaving(true);
    setError("");
    try {
      onSaved(await GroupAPI.addExpense(tripId, { ...form, split_among: split }));
    } catch (err) {
      setError(err.message || "Couldn't save that expense.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="What was it for?" name="description" value={form.description} onChange={set} required
        maxLength={120} placeholder="Dinner, tickets, taxi…" autoFocus />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (USD)" name="amount" type="number" min="0.01" step="0.01" inputMode="decimal"
          value={form.amount} onChange={set} required placeholder="0.00" />
        <Field label="Date" name="date" type="date" value={form.date} onChange={set} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="expense-paid-by" className={labelClasses}>Paid by</label>
          <select id="expense-paid-by" name="paid_by" value={form.paid_by} onChange={set} className={selectClasses}>
            {members.map((m) => <option key={m.id} value={m.id}>{nameFor(m, me)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="expense-category" className={labelClasses}>Category</label>
          <select id="expense-category" name="category" value={form.category} onChange={set} className={selectClasses}>
            {Object.entries(CATEGORIES).map(([v, { label }]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </div>
      </div>
      <fieldset>
        <legend className={labelClasses}>Split equally between</legend>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => {
            const on = split.includes(m.id);
            return (
              <label key={m.id} className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-inset transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 ${
                on ? "bg-brand-50 text-brand-700 ring-brand-200" : "bg-surface text-slate-600 ring-slate-300"}`}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(m.id)} />
                {nameFor(m, me)}
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-sm text-slate-600" aria-live="polite">
          {split.length && amount > 0
            ? `${formatCents(Math.round(each * 100))} each, split ${split.length} way${split.length === 1 ? "" : "s"}`
            : "Pick who shares this cost."}
        </p>
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Add expense"}</Button>
      </div>
    </form>
  );
}

/** Diverging bars: owed to the right in teal, owing to the left in red. */
function Balances({ balances, me }) {
  const max = Math.max(1, ...balances.map((b) => Math.abs(b.balance_cents)));
  return (
    <ul className="space-y-3">
      {balances.map((b) => {
        const width = `${(Math.abs(b.balance_cents) / max) * 50}%`;
        const owed = b.balance_cents > 0;
        return (
          <li key={b.id}>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <Avatar name={b.username} size="sm" />
                <span className="truncate font-medium text-slate-900">{nameFor(b, me)}</span>
              </span>
              <span className={`shrink-0 font-medium ${owed ? "text-teal-700" : b.balance_cents < 0 ? "text-red-600" : "text-slate-500"}`}>
                {b.balance_cents === 0 ? "Square" : `${owed ? "Gets back" : "Owes"} ${formatCents(b.balance_cents)}`}
              </span>
            </div>
            <div className="relative mt-1.5 h-2 rounded-full bg-slate-100" aria-hidden="true">
              <span className="absolute inset-y-0 left-1/2 w-px bg-slate-300" />
              {b.balance_cents !== 0 && (
                <span
                  className={`absolute inset-y-0 rounded-full ${owed ? "left-1/2 bg-teal-500" : "right-1/2 bg-red-400"}`}
                  style={{ width }}
                />
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Paid {formatCents(b.paid_cents)} · share {formatCents(b.share_cents)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function ExpenseRow({ expense, me, canDelete, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const settlement = expense.kind === "settlement";
  const { icon: Icon, tone } = settlement
    ? { icon: HandCoins, tone: "bg-teal-50 text-teal-700 ring-teal-100" }
    : categoryFor(expense.category);
  const myShare = expense.split_among.find((p) => p.id === me)?.share_cents;
  const payer = expense.paid_by === me ? "You" : expense.paid_by_username;
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${tone}`}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-slate-900">
          {settlement
            ? `${payer} paid ${nameFor(expense.split_among[0], me) === "You" ? "you" : expense.split_among[0].username} back`
            : expense.description}
        </p>
        <p className="text-sm text-slate-600">
          {settlement
            ? "Settle-up payment"
            : `${payer} paid · split ${expense.split_among.length} way${expense.split_among.length === 1 ? "" : "s"}`}
          {expense.date && ` · ${format(parseISO(expense.date), "MMM d")}`}
        </p>
        {confirming && (
          <div className="mt-2 flex items-center gap-2">
            <Button size="sm" variant="danger" onClick={() => onDelete(expense)}>Yes, delete</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Keep it</Button>
          </div>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className="font-semibold tabular-nums text-slate-900">{formatCents(expense.amount_cents)}</p>
        {!settlement && myShare !== undefined && (
          <p className="text-xs text-slate-500">Your share {formatCents(myShare)}</p>
        )}
      </div>
      {canDelete && !confirming && (
        <button type="button" onClick={() => setConfirming(true)}
          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
          aria-label={`Delete ${settlement ? "payment" : expense.description}`}>
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

export default function ExpensesPanel({ tripId, trip, data, onData, actions }) {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  if (!data) {
    return <div className="mt-8 h-40 animate-pulse rounded-xl bg-surface ring-1 ring-slate-200" aria-label="Loading expenses" />;
  }
  const { expenses, balances, payments, members, me, total_cents: total, my_balance_cents: mine } = data;
  const isOwner = trip && me === trip.created_by;
  const perPerson = members.length ? Math.round(total / members.length) : 0;

  const settle = async (p) => {
    setBusy(`${p.from.id}-${p.to.id}`);
    setError("");
    try {
      onData(await GroupAPI.settle(tripId, { from: p.from.id, to: p.to.id, amount: p.amount_cents / 100 }));
    } catch (err) {
      setError(err.message || "Couldn't record that payment.");
    } finally {
      setBusy("");
    }
  };

  const remove = async (expense) => {
    setError("");
    try {
      onData(await GroupAPI.deleteExpense(tripId, expense._id));
    } catch (err) {
      setError(err.message || "Couldn't delete that expense.");
    }
  };

  const summary = [
    { label: "Group spend", icon: Wallet, value: formatCents(total) },
    { label: "Per person", icon: Users, value: formatCents(perPerson) },
    {
      label: "Your balance",
      icon: Scale,
      value: mine === 0 ? "All square" : `${mine > 0 ? "+" : "−"}${formatCents(mine)}`,
      note: mine > 0 ? "You're owed" : mine < 0 ? "You owe" : "Nothing to settle",
      tone: mine > 0 ? "text-teal-700" : mine < 0 ? "text-red-600" : "text-slate-900",
    },
  ];

  return (
    <section aria-labelledby="expenses-heading">
      <div className="flex flex-wrap gap-2 py-4">
        <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add expense</Button>
        {actions}
      </div>
      <h2 id="expenses-heading" className="sr-only">Shared expenses</h2>
      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {summary.map(({ label, icon: Icon, value, note, tone }, i) => (
          <div key={label} className={`rounded-xl bg-surface p-4 shadow-card ring-1 ring-slate-200 ${i === 2 ? "col-span-2 sm:col-span-1" : ""}`}>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500"><Icon className="h-3.5 w-3.5" /> {label}</dt>
            <dd className={`mt-1 text-xl font-semibold tabular-nums ${tone || "text-slate-900"}`}>
              {value}
              {note && <span className="block text-xs font-normal text-slate-500">{note}</span>}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-xl bg-surface p-5 shadow-card ring-1 ring-slate-200">
            <h3 className="font-semibold text-slate-900">Settle up</h3>
            {payments.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">Everyone's square. Nothing to pay back.</p>
            ) : (
              <>
                <p className="mt-1 text-sm text-slate-600">
                  The fewest payments that square everyone up.
                </p>
                <ul className="mt-4 space-y-3">
                  {payments.map((p) => {
                    const involved = p.from.id === me || p.to.id === me;
                    return (
                      <li key={`${p.from.id}-${p.to.id}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-canvas p-3 text-sm ring-1 ring-slate-200">
                        <span className="font-medium text-slate-900">{nameFor(p.from, me)}</span>
                        <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" /><span className="sr-only">pays</span>
                        <span className="font-medium text-slate-900">{nameFor(p.to, me)}</span>
                        <span className="ml-auto font-semibold tabular-nums text-slate-900">{formatCents(p.amount_cents)}</span>
                        {involved && (
                          <Button size="sm" variant="secondary" className="w-full sm:w-auto" disabled={!!busy} onClick={() => settle(p)}>
                            {busy === `${p.from.id}-${p.to.id}` ? "Saving…" : p.from.id === me ? "I paid this" : "Mark as received"}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
          <div className="rounded-xl bg-surface p-5 shadow-card ring-1 ring-slate-200">
            <h3 className="font-semibold text-slate-900">Balances</h3>
            <div className="mt-4"><Balances balances={balances} me={me} /></div>
          </div>
        </div>

        <div className="lg:col-span-3">
          <h3 className="font-semibold text-slate-900">Expenses</h3>
          {expenses.length === 0 ? (
            <div className="mt-3 flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 bg-surface px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-accent"><Receipt className="h-6 w-6" /></span>
              <p className="mt-4 font-semibold text-slate-900">No shared costs yet</p>
              <p className="mt-1 max-w-sm text-sm text-slate-600">Log who paid for what and Made It Out works out who owes whom.</p>
              <Button className="mt-5" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add the first expense</Button>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 rounded-xl bg-surface shadow-card ring-1 ring-slate-200">
              {expenses.map((e) => (
                <ExpenseRow key={e._id} expense={e} me={me} onDelete={remove}
                  canDelete={isOwner || e.created_by === me || e.paid_by === me} />
              ))}
            </ul>
          )}
        </div>
      </div>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add an expense"
        description="Log what someone paid and who it was for.">
        {adding && (
          <ExpenseForm tripId={tripId} members={members} me={me} onCancel={() => setAdding(false)}
            onSaved={(res) => { setAdding(false); onData(res); }} />
        )}
      </Sheet>
    </section>
  );
}
