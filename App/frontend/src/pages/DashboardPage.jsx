import usePageTitle from "../hooks/usePageTitle";
import Dashboard from "../components/TripsDashboard";
import Header from "../components/Header";

export default function DashboardPage() {
  usePageTitle("Your trips");
  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <Dashboard />
    </div>
  );
}
