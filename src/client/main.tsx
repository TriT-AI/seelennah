import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { watchLock } from "./lock";
import { registerWorker } from "./push";
import { watchViewport } from "./viewport";

watchViewport();
watchLock();
void registerWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
