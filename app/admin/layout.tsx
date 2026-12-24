import { AdminTransitions } from "./transitions";
import "./admin.css";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AdminTransitions>{children}</AdminTransitions>;
}
