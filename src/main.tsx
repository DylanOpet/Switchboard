import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./style.css";
import "./palette";
import "./guide.css";
import "./summary.css";
import "./recording.css";
import App from "./App";
createRoot(document.getElementById("root")!).render(
  <MotionConfig
    reducedMotion="user"
    transition={{ type: "tween", duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
  >
    <App />
  </MotionConfig>,
);
