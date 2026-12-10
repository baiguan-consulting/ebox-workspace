import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
// Keep the original cascade: Ebox V1 overrides the recruitment base styles.
import "./recruitment.css";
import "./styles.css";
import "./workbench.css";
import "./ebox.css";
import "./knowledge.css";
import "./employeeMaterials.css";
import "./fileIntake.css";
import "./documentQueue.css";
import "./professionalFoundation.css";
import "./talentAnalysis.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
