import Home from "../components/Home";
import UnauthenticatedHeader from "../components/UnauthenticatedHeader";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white">
      <UnauthenticatedHeader transparent />
      <Home />
    </div>
  );
}
