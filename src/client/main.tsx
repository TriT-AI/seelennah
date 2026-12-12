import "./styles.css";
import "./styles/install.css";
import "./styles/welcome.css";
import "./styles/setup.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { watchLock } from "./lock";
import { registerWorker } from "./push";

// iPhone không tự thu nhỏ trang khi bàn phím hiện, nên tự đo chiều cao còn lại.
// Không so với innerHeight: app trên màn hình chính có thể thu cả innerHeight theo bàn phím.
let tallest = 0, width = 0;
const fit = () => {
  const view = window.visualViewport!;
  const height = view.height * view.scale;
  if (width !== window.innerWidth) tallest = 0; // vừa xoay máy
  width = window.innerWidth;
  tallest = Math.max(tallest, height, window.innerHeight);
  document.documentElement.style.setProperty("--height", `${height}px`);
  document.documentElement.classList.toggle("keyboard", tallest - height > 120);
  window.scrollTo(0, 0);
};
window.visualViewport?.addEventListener("resize", fit);
if (window.visualViewport) fit();

watchLock();
void registerWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
