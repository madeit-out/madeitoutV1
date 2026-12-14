import { useState } from "react";
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import {
  ThumbsUp, ThumbsDown, Lightbulb, MapPin, CalendarPlus, Trash2, CheckCircle2, Plus, Trophy,
} from "lucide-react";
import { GroupAPI } from "../../adapters/apiAdapter";
import Button from "../ui/Button";
import Field from "../ui/Field";
import { AvatarStack } from "../ui/Avatar";
import Sheet, { labelClasses, selectClasses } from "./Sheet";
import { listNames } from "./format";

const TYPES = [
  ["activity", "Activity"],
  ["food", "Food & drink"],
  ["transport", "Day trip"],
  ["lodging", "Stay"],
];

function IdeaForm({ tripId, onCreated, onCancel }) {
  const [form, setForm] = useState({ title: "", location: "", type: "activity", cost: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await GroupAPI.propose(tripId, form);
      onCreated();
    } catch (err) {
      setError(err.message || "Couldn't save that idea.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="What should we do?" name="title" value={form.title} onChange={set} required maxLength={120}
        placeholder="Sunset boat ride" autoFocus />
      <Field label="Where" name="location" icon={MapPin} value={form.location} onChange={set} maxLength={120}
        placeholder="Neighborhood or venue" />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="idea-type" className={labelClasses}>Kind</label>
          <select id="idea-type" name="type" value={form.type} onChange={set} className={selectClasses}>
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <Field label="Cost per person" name="cost" type="number" min="0" step="0.01" inputMode="decimal"
          value={form.cost} onChange={set} placeholder="Optional" />
      </div>
      <Field label="Why it's worth it" name="notes" value={form.notes} onChange={set} maxLength={500}
        placeholder="Optional" />
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving || !form.title.trim()}>{saving ? "Saving…" : "Suggest it"}</Button>
      </div>
    </form>
  );
}

function PromoteForm({ tripId, idea, trip, onDone, onCancel }) {
  const days = trip?.arrival && trip?.departure
    ? Array.from(
        { length: differenceInCalendarDays(parseISO(trip.departure), parseISO(trip.arrival)) + 1 },
        (_, i) => format(addDays(parseISO(trip.arrival), i), "yyyy-MM-dd"),
      )
    : [];
  const [day, setDay] = useState(days[1] || days[0] || format(new Date(), "yyyy-MM-dd"));
  const [start, setStart] = useState("10:00");
  const [end, setEnd] = useState("12:00");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    if (end <= start) return setError("The end time must be after the start.");
    setSaving(true);
    setError("");
    try {
      const res = await GroupAPI.promote(tripId, idea._id, { start_time: `${day}T${start}`, end_time: `${day}T${end}` });
      onDone(res);
    } catch (err) {
      setError(err.message || "Couldn't add it to the itinerary.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="promote-day" className={labelClasses}>Day</label>
        <select id="promote-day" value={day} onChange={(e) => setDay(e.target.value)} className={selectClasses}>
          {days.map((d, i) => (
            <option key={d} value={d}>Day {i + 1} · {format(parseISO(d), "EEE, MMM d")}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts" type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
        <Field label="Ends" type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
      </div>
      {idea.up.length > 0 && (
        <p className="text-sm text-slate-600">
          {listNames(idea.up.map((u) => u.username), 3)} will be added as going.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Adding…" : "Add to itinerary"}</Button>
      </div>
    </form>
  );
}

function VoteButton({ active, onClick, label, children, tone }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ring-1 ring-inset transition ${
        active ? tone : "text-slate-500 ring-slate-200 hover:bg-slate-50 hover:text-slate-700"
      }`}
    >
      {children}
    </button>
  );
}

function IdeaCard({ idea, rank, memberCount, me, canRemove, onVote, onPromote, onRemove }) {
  // "You and Priya are in": put yourself first.
  const voters = [...idea.up].sort((a, b) => (b.id === me) - (a.id === me));
  const yes = voters.map((u) => (u.id === me ? "You" : u.username));
  const share = memberCount ? Math.round((idea.up.length / memberCount) * 100) : 0;
  const everyone = memberCount > 1 && idea.up.length === memberCount;
  return (
    <li className="rounded-xl bg-surface p-4 shadow-card ring-1 ring-slate-200">
      <div className="flex items-start gap-4">
        <div className="flex flex-col items-center gap-1" role="group" aria-label={`Vote on ${idea.title}`}>
          <VoteButton
            active={idea.my_vote === 1}
            onClick={() => onVote(idea, idea.my_vote === 1 ? 0 : 1)}
            label={idea.my_vote === 1 ? `Remove your vote for ${idea.title}` : `I'm in for ${idea.title}`}
            tone="bg-teal-50 text-teal-700 ring-teal-500"
          >
            <ThumbsUp className="h-4 w-4" />
          </VoteButton>
          <span className="text-sm font-semibold tabular-nums text-slate-900">
            <span className="sr-only">Score </span>{idea.score}
          </span>
          <VoteButton
            active={idea.my_vote === -1}
            onClick={() => onVote(idea, idea.my_vote === -1 ? 0 : -1)}
            label={idea.my_vote === -1 ? `Remove your vote against ${idea.title}` : `Not for me: ${idea.title}`}
            tone="bg-red-50 text-red-700 ring-red-300"
          >
            <ThumbsDown className="h-4 w-4" />
          </VoteButton>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-slate-900">{idea.title}</h3>
            {rank === 0 && idea.score > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-200">
                <Trophy className="h-3 w-3" /> Top pick
              </span>
            )}
            {everyone && (
              <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700 ring-1 ring-inset ring-teal-100">
                Everyone's in
              </span>
            )}
          </div>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
            {idea.location && (
              <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-slate-400" />{idea.location}</span>
            )}
            {idea.cost ? <span>~${Number(idea.cost).toLocaleString()} each</span> : idea.cost === 0 ? <span>Free</span> : null}
            <span>Suggested by {idea.created_by === me ? "you" : idea.created_by_username}</span>
          </p>
          {idea.notes && <p className="mt-2 text-sm text-slate-700">{idea.notes}</p>}

          <div className="mt-3 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              <div className="h-full rounded-full bg-teal-500" style={{ width: `${share}%` }} />
            </div>
            <span className="shrink-0 text-xs font-medium text-slate-600">
              {idea.up.length} of {memberCount} in
            </span>
          </div>
          {yes.length > 0 && (
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              <AvatarStack names={voters.map((u) => u.username)} max={4} />
              <span>{listNames(yes)} {yes.length === 1 && yes[0] !== "You" ? "is" : "are"} in</span>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => onPromote(idea)}>
              <CalendarPlus className="h-4 w-4" /> Add to itinerary
            </Button>
            {canRemove && (
              <Button size="sm" variant="ghost" onClick={() => onRemove(idea)} aria-label={`Remove idea ${idea.title}`}
                className="text-red-600 hover:bg-red-50 hover:text-red-700">
                <Trash2 className="h-4 w-4" /> Remove
              </Button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

export default function ProposalsPanel({ tripId, trip, me, data, onData, onEventsChanged, onShowItinerary, actions }) {
  const [composing, setComposing] = useState(false);
  const [promoting, setPromoting] = useState(null);
  const [error, setError] = useState("");
  const proposals = data?.proposals || [];
  const open = proposals.filter((p) => p.status === "open");
  const added = proposals.filter((p) => p.status !== "open");
  const memberCount = data?.member_count || trip?.members?.length || 1;
  const isOwner = trip && me === trip.created_by;

  const refresh = async () => onData(await GroupAPI.getProposals(tripId));

  const vote = async (idea, value) => {
    setError("");
    // Show the vote straight away; the server's answer replaces it.
    onData({
      ...data,
      proposals: proposals.map((p) => {
        if (p._id !== idea._id) return p;
        const delta = value - p.my_vote;
        return { ...p, my_vote: value, score: p.score + delta };
      }),
    });
    try {
      onData(await GroupAPI.vote(tripId, idea._id, value));
    } catch (err) {
      setError(err.message || "Couldn't save your vote.");
      refresh();
    }
  };

  const remove = async (idea) => {
    setError("");
    try {
      await GroupAPI.removeProposal(tripId, idea._id);
      refresh();
    } catch (err) {
      setError(err.message || "Couldn't remove that idea.");
    }
  };

  return (
    <section aria-labelledby="ideas-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setComposing(true)}><Plus className="h-4 w-4" /> Suggest an idea</Button>
          {actions}
        </div>
      </div>
      <h2 id="ideas-heading" className="sr-only">Ideas and votes</h2>
      <p className="text-sm text-slate-600">
        Suggest things to do, vote with the group, then add the winners to the itinerary.
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}

      {open.length === 0 ? (
        <div className="mt-6 flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 bg-surface px-6 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-accent"><Lightbulb className="h-6 w-6" /></span>
          <h3 className="mt-4 text-lg font-semibold text-slate-900">No ideas on the table</h3>
          <p className="mt-1 max-w-sm text-slate-600">Suggest a restaurant, a day trip or a must-see and let everyone vote.</p>
          <Button className="mt-6" onClick={() => setComposing(true)}><Plus className="h-4 w-4" /> Suggest the first idea</Button>
        </div>
      ) : (
        <ul className="mt-4 space-y-3" aria-label="Ideas, most popular first">
          {open.map((idea, i) => (
            <IdeaCard
              key={idea._id}
              idea={idea}
              rank={i}
              memberCount={memberCount}
              me={me}
              canRemove={isOwner || idea.created_by === me}
              onVote={vote}
              onPromote={setPromoting}
              onRemove={remove}
            />
          ))}
        </ul>
      )}

      {added.length > 0 && (
        <div className="mt-8">
          <h3 className="text-sm font-semibold text-slate-900">Already on the itinerary</h3>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl bg-surface ring-1 ring-slate-200">
            {added.map((idea) => (
              <li key={idea._id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                <span className="flex-1 text-slate-800">{idea.title}</span>
                <span className="text-slate-500">{idea.up.length} voted in</span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={onShowItinerary} className="mt-2 text-sm font-medium text-accent hover:underline">
            View the itinerary
          </button>
        </div>
      )}

      <Sheet open={composing} onClose={() => setComposing(false)} title="Suggest an idea"
        description="Your suggestion counts as your vote. Everyone on the trip can vote on it.">
        {composing && (
          <IdeaForm tripId={tripId} onCancel={() => setComposing(false)}
            onCreated={() => { setComposing(false); refresh(); }} />
        )}
      </Sheet>
      <Sheet open={!!promoting} onClose={() => setPromoting(null)} title={promoting ? `Add “${promoting.title}”` : ""}
        description="Pick when it happens. It'll show up on everyone's itinerary.">
        {promoting && (
          <PromoteForm tripId={tripId} idea={promoting} trip={trip} onCancel={() => setPromoting(null)}
            onDone={(res) => {
              setPromoting(null);
              onData({ proposals: res.proposals, member_count: res.member_count });
              onEventsChanged();
            }} />
        )}
      </Sheet>
    </section>
  );
}
