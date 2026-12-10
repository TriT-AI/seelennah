import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { registerWorker } from "./push";

// iPhone không tự thu nhỏ trang khi bàn phím hiện, nên tự đo chiều cao còn lại.
const fit = () => {
  const view = window.visualViewport!;
  document.documentElement.style.setProperty("--height", `${view.height * view.scale}px`);
  document.documentElement.classList.toggle("keyboard", window.innerHeight - view.height * view.scale > 120);
  window.scrollTo(0, 0);
};
window.visualViewport?.addEventListener("resize", fit);
if (window.visualViewport) fit();

void registerWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
