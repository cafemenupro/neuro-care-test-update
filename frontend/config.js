const isLocalHost =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";
const isProductionBackend =
  window.location.hostname === "neuro-care-test-update.onrender.com";

window.NCT_API_BASE_URL = isLocalHost
  ? ""
  : isProductionBackend
    ? ""
    : "https://neuro-care-test-update.onrender.com";
