import usePageTitle from "../hooks/usePageTitle";
import CreateTrip from "../components/CreateTrip";
import Header from "../components/Header";

export default function CreateTripPage({ onTripCreated }) {
  usePageTitle("Plan a new trip");
  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <CreateTrip onTripCreated={onTripCreated} />
    </div>
  );
}
