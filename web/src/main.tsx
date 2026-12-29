import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import { restoreUserPreferences } from "./lib/preferences";
import "./index.css";

restoreUserPreferences();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
