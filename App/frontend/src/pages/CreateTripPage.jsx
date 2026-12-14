import CreateTrip from "../components/CreateTrip";
import Header from "../components/Header";

export default function CreateTripPage({ onTripCreated }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <CreateTrip onTripCreated={onTripCreated} />
    </div>
  );
}
