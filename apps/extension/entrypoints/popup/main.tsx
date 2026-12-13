import React from "react";
import { createRoot } from "react-dom/client";
import "../../components/styles.css";
import { PopupApp } from "../../components/PopupApp";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PopupApp />
  </React.StrictMode>,
);
