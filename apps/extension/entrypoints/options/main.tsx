import React from "react";
import { createRoot } from "react-dom/client";
import "../../components/styles.css";
import { OptionsApp } from "../../components/options/OptionsApp";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <OptionsApp />
  </React.StrictMode>,
);
