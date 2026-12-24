import { redirect } from "next/navigation";
import { resumeUrl } from "../content";

export default function Resume() {
  redirect(resumeUrl);
}
