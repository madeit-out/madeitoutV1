import AiTripBuilder from "../components/AiTripBuilder";
import Header from "../components/Header";
import usePageTitle from "../hooks/usePageTitle";

export default function PlanWithAiPage() {
  usePageTitle("Plan with AI");
  return (
    <div className="min-h-screen bg-canvas">
      <Header />
      <AiTripBuilder />
    </div>
  );
}
