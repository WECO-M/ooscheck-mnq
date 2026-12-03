/* Out Stock Check config. PUBLIC FILE: never put data, sheet IDs, emails or secrets here.
   The Firebase web config below is public by design; access is controlled by the Firestore rules.
   mode "sample": local preview with made-up data (needs sample-data.js, not deployed). mode "firebase": live. */
window.OOS_CONFIG = {
  mode: "firebase",
  scopes: [
    { id: "MONOLOQ_SG", label: "MONOLOQ · Singapore", enabled: true }
    /* more brands are added here only when the user asks */
  ],
  firebase: {
    apiKey: "AIzaSyCE_JSYe1IZ6KkZG-rA0zBLlqLVsDz6uog",
    authDomain: "ooscheck-mnq.firebaseapp.com",
    projectId: "ooscheck-mnq",
    storageBucket: "ooscheck-mnq.firebasestorage.app",
    messagingSenderId: "179791501403",
    appId: "1:179791501403:web:61e40d3fd6be8455c2c77e"
  },
  /* 6-digit email code service (Apps Script web app; only emails the signed-in person's own address) */
  emailCodeUrl: "https://script.google.com/macros/s/AKfycbzDk6zgDCByZwAMoPCqI-m4bxyUg4mmgslzMKg5m13NNMWMxgWHLh_ETCZIo0awkXVN/exec"
};
/* local preview: open index.html?sample=1 to use made-up data without signing in */
if (new URLSearchParams(location.search).has("sample")) window.OOS_CONFIG.mode = "sample";
