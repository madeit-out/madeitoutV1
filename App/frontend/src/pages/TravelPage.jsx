import Header from "../components/Header";
import TravelSearch from "../components/travel/TravelSearch";
import usePageTitle from "../hooks/usePageTitle";

export default function TravelPage() {
  usePageTitle("Flights & hotels");
  return (
    <div className="min-h-screen bg-canvas">
      <Header />
      <TravelSearch />
    </div>
  );
}
