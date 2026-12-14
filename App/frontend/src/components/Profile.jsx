import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { AuthAPI, TripAPI } from "../adapters/apiAdapter";
import EditProfileModal from "./EditProfileModal";
import { Pencil, LogOut, Mail, MapPin, Calendar, Users, Inbox } from "lucide-react";
import { useUser } from "../context/UserContext";
import Button from "./ui/Button";
import Avatar from "./ui/Avatar";

const Profile = () => {
  const [user, setUser] = useState(null);
  const [pendingInvites, setPendingInvites] = useState([]);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [error, setError] = useState("");
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const navigate = useNavigate();
  const { signOut, refreshTrips, trips } = useUser();

  const fetchProfileData = async () => {
    try {
      setLoadingProfile(true);
      setError("");
      const userData = await AuthAPI.getUser();
      setUser(userData);
      // Use the detailed invite list from the API response
      setPendingInvites(userData.pending_invite_details || []);
    } catch (err) {
      console.error("Error loading profile", err);
      setError("Could not load your profile data. Please try again.");
      if (err.response && err.response.status === 401) {
        AuthAPI.logout();
        navigate("/signin");
      }
    } finally {
      setLoadingProfile(false);
    }
  };

  useEffect(() => {
    fetchProfileData();
  }, [navigate]);



  const onProfileUpdated = () => {
    setIsEditModalOpen(false); // Close the modal
    fetchProfileData(); // Refetch profile data to show changes
  };

  const handleLogout = () => {
    signOut();
    navigate("/signin");
  };

  const handleAcceptInvite = async (tripIdToAccept) => {
    try {
      await TripAPI.acceptInvite(tripIdToAccept);
      setPendingInvites((prev) => prev.filter((invite) => invite._id !== tripIdToAccept));
      refreshTrips?.();
    } catch (err) {
      console.error("Error accepting invite", err);
      setError(err?.message || "Failed to accept invite. Please try again.");
    }
  };

  const formatDateRange = (start, end) => {
    if (!start || !end) return "Date not available";
    const startDate = new Date(start).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const endDate = new Date(end).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    return `${startDate} - ${endDate}`;
  };

  return (
    <main id="main" tabIndex={-1} className="focus:outline-none mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Profile</h1>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {loadingProfile ? (
        <div className="mt-6 h-40 animate-pulse rounded-2xl bg-surface ring-1 ring-slate-200" />
      ) : (
        user && (
          <section className="mt-6 rounded-2xl bg-surface p-6 shadow-card ring-1 ring-slate-200">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              {user.profile_picture_url ? (
                <img src={user.profile_picture_url} alt="" className="h-16 w-16 rounded-full object-cover" />
              ) : (
                <Avatar name={user.username} size="lg" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold text-slate-900">{user.username}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-600">
                  <Mail className="h-4 w-4 text-slate-400" /> {user.email}
                </p>
                {user.bio && <p className="mt-2 text-sm text-slate-700">{user.bio}</p>}
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setIsEditModalOpen(true)}>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={handleLogout}>
                  <LogOut className="h-4 w-4" /> Sign out
                </Button>
              </div>
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-slate-100 pt-5 text-sm">
              <div>
                <dt className="text-slate-500">Trips</dt>
                <dd className="text-lg font-semibold text-slate-900">{trips?.length ?? 0}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Member since</dt>
                <dd className="text-lg font-semibold text-slate-900">
                  {user.created_at ? new Date(user.created_at).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "–"}
                </dd>
              </div>
            </dl>
          </section>
        )
      )}

      <section className="mt-8">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Trip invitations
          {pendingInvites.length > 0 && (
            <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs text-brand-800">{pendingInvites.length}</span>
          )}
        </h2>
        {pendingInvites.length > 0 ? (
          <ul className="mt-4 space-y-3">
            {pendingInvites.map((invite) => (
              <li key={invite._id} className="flex flex-col gap-4 rounded-xl bg-surface p-4 shadow-card ring-1 ring-slate-200 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">{invite.title}</p>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                    {invite.destination && (
                      <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-slate-400" />{invite.destination}</span>
                    )}
                    <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 text-slate-400" />{formatDateRange(invite.arrival, invite.departure)}</span>
                    <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-slate-400" />Invited by {invite.created_by_username}</span>
                  </div>
                </div>
                <Button size="sm" onClick={() => handleAcceptInvite(invite._id)}>Join trip</Button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4 flex items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 px-5 py-6 text-sm text-slate-600">
            <Inbox className="h-5 w-5 text-slate-400" />
            No invitations right now. When a friend adds you to a trip, it shows up here.
          </div>
        )}
      </section>

      <p className="mt-8 text-sm text-slate-500">
        Looking for your trips? <Link to="/dashboard" className="font-medium text-accent hover:text-accent-strong">Go to the dashboard</Link>
      </p>

      <EditProfileModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onProfileUpdated={onProfileUpdated}
        currentUser={user}
      />
    </main>
  );
};

export default Profile;
