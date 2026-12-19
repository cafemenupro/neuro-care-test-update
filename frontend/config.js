const isLocalHost =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";

window.NCT_API_BASE_URL = isLocalHost
  ? ""
  : "https://neuro-care-test.onrender.com";
