const isLocalHost = ["localhost", "127.0.0.1"].includes(
  window.location.hostname,
);

window.NCT_API_BASE_URL = isLocalHost
  ? window.location.port === "3000"
    ? ""
    : "http://localhost:3000"
  : "https://neuro-care-test-update.onrender.com";
