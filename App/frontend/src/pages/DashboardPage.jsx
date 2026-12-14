import Dashboard from "../components/TripsDashboard";
import Header from "../components/Header";

export default function DashboardPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <Dashboard />
    </div>
  );
}
