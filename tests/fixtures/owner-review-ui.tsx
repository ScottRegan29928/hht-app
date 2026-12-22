// Offline browser fixture. Never imports a client/provider or calls a backend.
import { createRoot } from "react-dom/client";
import { OwnerReviewContent } from "../../src/pages/HeritageOwnerReviewPage";
import "../../src/index.css";

declare global {
  interface Window {
    __submitted: unknown[];
    finishReview?: () => void;
    __submitMode: "success" | "pending" | "error";
  }
}
window.__submitted = [];
window.__submitMode = "success";
createRoot(document.getElementById("root")!).render(
  <OwnerReviewContent submitReview={async (args) => {
    window.__submitted.push(args);
    if (window.__submitMode === "error") throw new Error("Synthetic save failure");
    if (window.__submitMode === "pending") {
      await new Promise<void>((resolve) => { window.finishReview = resolve; });
    }
    return "synthetic-inquiry";
  }} />,
);
