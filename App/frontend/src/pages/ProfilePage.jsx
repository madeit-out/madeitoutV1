import usePageTitle from "../hooks/usePageTitle";
import Header from "../components/Header";

import Profile from "../components/Profile";

export default function ProfilePage() {
  usePageTitle("Profile");
  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <Profile />
    </div>
  );
}
