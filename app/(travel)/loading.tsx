import { TravelLoading } from "../components/TravelLoading";

// Route-segment fallback uses the same neutral first-load design as the
// persistent travel shell; no user or trip information enters the fallback.
export default function Loading() {
  return <TravelLoading />;
}
