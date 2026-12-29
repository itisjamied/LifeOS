import { useEffect } from "react";
import { initializeFeedback } from "@/lib/interaction-feedback";

export function FeedbackBootstrap() {
  useEffect(() => initializeFeedback(), []);
  return null;
}
