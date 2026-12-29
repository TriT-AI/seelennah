import "./styles.css";
import "./styles/themes.css";
import "./styles/install.css";
import "./styles/welcome.css";
import "./styles/setup.css";
import "./styles/jobs.css";
import "./styles/prank.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { watchLock } from "./lock";
import { registerWorker } from "./push";
import { applyTheme, savedTheme } from "./theme";
import { watchViewport } from "./viewport";

applyTheme(savedTheme());
watchViewport();
watchLock();
void registerWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
