import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initializeDataProvider } from "@/api/config/data-config";
import "@/styles/globals.css";
import "@/components/layout/workspace-navigation.css";
import App from "@/App";

// Initialize the production data provider before any dependent services or hooks execute.
initializeDataProvider();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
