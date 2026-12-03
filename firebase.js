/* Out Stock Check: Firebase sign-in + Firestore read (compat SDK). Same method as SyncCheck / Cycle Count:
   profile created on first sign-in (owner → approved admin, others → pending), self sign-up switch in config/app,
   owner recognised by the Firestore rules (owner email is NOT in this public file). */
(function () {
  "use strict";
  const CFG = window.OOS_CONFIG;
  if (CFG.mode !== "firebase") return;
  firebase.initializeApp(CFG.firebase);
  const auth = firebase.auth(), db = firebase.firestore();
  const $ = s => document.querySelector(s);
  const TS = () => firebase.firestore.FieldValue.serverTimestamp();
  let settings = { allowSelfSignup: true };

  const initials = (n, e) => { const p = String(n || e || "?").trim().split(/\s+/); return ((p[0] || "?")[0] + ((p[1] || "")[0] || "")).toUpperCase(); };
  const msg = t => { $("#signinErr").textContent = t || ""; };
  function friendly(e) {
    const c = (e && e.code) || "";
    if (/wrong-password|invalid-credential|user-not-found|invalid-login/.test(c)) return "Email or password is not right.";
    if (/too-many-requests/.test(c)) return "Too many tries. Please wait a few minutes.";
    if (/email-already-in-use/.test(c)) return "This email already has an account. Please sign in.";
    if (/weak-password/.test(c)) return "Password needs at least 6 characters.";
    if (/invalid-email/.test(c)) return "Please check the email address.";
    return "Something went wrong. Please try again.";
  }
  function gate(title, text, extra) {
    $("#signinForm").classList.add("hidden"); $("#waiting").classList.remove("hidden");
    $("#waitTitle").textContent = title; $("#waitText").textContent = text;
    $("#waitExtra").innerHTML = ""; if (extra) $("#waitExtra").appendChild(extra);
  }

  function requireSignIn(showSignIn) {
    return new Promise(async resolve => {
      try { const d = await db.doc("config/app").get(); if (d.exists) settings = { ...settings, ...d.data() }; } catch (e) { /* optional */ }
      let mode = "in";
      const setMode = m => { mode = m; $("#nameRow").classList.toggle("hidden", m !== "up");
        $("#signinTitle").textContent = m === "up" ? "Create your account" : "Welcome back";
        $("#signinSubmit").textContent = m === "up" ? "Create account" : "Sign in";
        $("#switchMode").textContent = m === "up" ? "Back to sign in" : "Create account";
        $("#switchMode").classList.toggle("hidden", m === "in" && settings.allowSelfSignup === false); msg(""); };
      setMode("in");
      $("#switchMode").onclick = () => setMode(mode === "up" ? "in" : "up");
      $("#forgotPw").onclick = async () => { const e = $("#email").value.trim(); if (!e) return msg("Type your email first.");
        try { await auth.sendPasswordResetEmail(e); msg("Reset link sent. Check your inbox."); } catch (x) { msg(friendly(x)); } };
      $("#signinForm").onsubmit = async ev => { ev.preventDefault(); msg("");
        const e = $("#email").value.trim(), p = $("#password").value;
        try {
          if (mode === "up") {
            const nm = $("#fullName").value.trim(); if (!nm) return msg("Please type your name.");
            window.__pendingName = nm;
            const cred = await auth.createUserWithEmailAndPassword(e, p);
            await cred.user.updateProfile({ displayName: nm }).catch(() => {});
          } else await auth.signInWithEmailAndPassword(e, p);
        } catch (x) { msg(friendly(x)); } };
      $("#waitSignOut").onclick = () => auth.signOut();

      auth.onAuthStateChanged(async u => {
        if (!u) { $("#waiting").classList.add("hidden"); $("#signinForm").classList.remove("hidden"); showSignIn(); return; }
        try {
          const ref = db.doc("users/" + u.uid); let snap = await ref.get();
          if (!snap.exists) {
            const base = { email: u.email, name: u.displayName || window.__pendingName || "", createdAt: TS() };
            try { await ref.set({ ...base, status: "approved", admin: true, owner: true, color: "gold" }); }        // only the owner passes the rules
            catch (e1) {
              try { await ref.set({ ...base, status: "pending", admin: false, owner: false, color: "lilac" }); }
              catch (e2) {
                showSignIn();
                const b = document.createElement("button"); b.className = "btn"; b.textContent = "Send verification email";
                b.onclick = async () => { await u.sendEmailVerification().catch(() => {}); b.textContent = "Sent. Verify, then sign in again."; b.disabled = true; };
                return gate("Can't open your account", "Self sign-up is switched off, so an Administrator needs to add you. If this is the owner account, verify your email first.", u.emailVerified ? null : b);
              }
            }
            snap = await ref.get();
          }
          const enter = d => {
            window.OOS_USER = { uid: u.uid, email: u.email, name: d.name || u.email, initials: initials(d.name, u.email),
              role: d.admin ? "Administrator" : "Approved", owner: !!d.owner, color: d.color || "lilac", brands: ["MONOLOQ · Singapore"] };
            $("#signin").classList.add("hidden"); $("#loading").classList.remove("hidden", "fade"); resolve();
          };
          const d = snap.data();
          if (d.status === "approved") return enter(d);
          showSignIn();
          if (!d.emailVerified && CFG.emailCodeUrl) { await codeGate(u); snap = await ref.get(); }
          gate("Waiting for approval", `You are signed in as ${u.email}. An Administrator needs to approve your account. This page opens by itself once you are approved.`);
          const stop = ref.onSnapshot(s => {                  // live: opens the dashboard as soon as an admin approves
            const x = s.data();
            if (x && x.status === "approved") { stop(); enter(x); }
            if (!s.exists) { stop(); gate("Account removed", "An Administrator removed this account."); }
          }, () => {});
        } catch (x) { console.error(x); showSignIn(); gate("Something went wrong", (x && x.message) || String(x)); }
      });
    });
  }

  /* 6-digit email code (sent from the owner's mailbox by an Apps Script web app); resolves once verified */
  function codeGate(u) {
    return new Promise(done => {
      const api = async body => {
        const r = await fetch(CFG.emailCodeUrl, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ ...body, idToken: await u.getIdToken() }) });
        return r.json();
      };
      const box = document.createElement("div"); box.style.display = "grid"; box.style.gap = "10px";
      box.innerHTML = `<input type="text" id="codeIn" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code"
          style="font-size:22px;letter-spacing:6px;text-align:center;padding:12px;border:2px solid var(--line);border-radius:14px">
        <button class="btn dark" id="codeOk">Verify</button><button class="linkbtn" id="codeAgain" type="button">Send a new code</button>
        <div class="err" id="codeMsg"></div>`;
      gate("Check your email", `We sent a 6-digit code to ${u.email}. It comes from "Out Stock Check". If it isn't in your inbox within a minute, check Junk and mark it "Not junk".`, box);
      const say = t => { $("#codeMsg").textContent = t || ""; };
      const send = async () => { say("Sending…"); try { const r = await api({ action: "send" }); say(r.ok ? "Code sent." : r.error); } catch (e) { say("Could not send. Please try again."); } };
      $("#codeAgain").onclick = send;
      $("#codeOk").onclick = async () => { const c = $("#codeIn").value.replace(/\D/g, ""); if (c.length !== 6) return say("Please type the 6 digits.");
        say("Checking…"); try { const r = await api({ action: "verify", code: c }); if (r.ok) { say(""); done(); } else say(r.error); } catch (e) { say("Could not check. Please try again."); } };
      $("#codeIn").onkeydown = e => { if (e.key === "Enter") $("#codeOk").click(); };
      send();
    });
  }

  async function loadLatest(scope) {
    const top = await db.doc("reports/" + scope).get();
    if (!top.exists) return null;
    const t = top.data(), J = s => { try { return JSON.parse(s || "[]"); } catch (e) { return []; } };
    const parts = await db.collection("reports/" + scope + "/parts").get();
    const by = {}; parts.forEach(p => by[p.id] = p.data());
    const join = (prefix, n) => { let out = []; for (let i = 0; i < (n || 0); i++) out = out.concat(J((by[prefix + "-" + i] || {}).json)); return out; };
    return { meta: J(t.meta || "{}"), parcels: J(t.parcels), rootCause: J(t.rootCause), guide: J(t.guide),
             risks: join("risks", t.riskParts), movements: join("moves", t.moveParts) };
  }

  async function adminData() {
    const s = await db.doc("config/app").get();
    const us = await db.collection("users").get();
    const users = []; us.forEach(x => { const d = x.data(); users.push({ uid: x.id, name: d.name, email: d.email,
      status: d.status === "approved" ? "Approved" : "Pending", admin: !!d.admin, owner: !!d.owner, verified: !!d.emailVerified || !!d.owner }); });
    users.sort((a, b) => (a.status === "Pending" ? 0 : 1) - (b.status === "Pending" ? 0 : 1) || String(a.name).localeCompare(b.name));
    return { signup: !(s.exists && s.data().allowSelfSignup === false), users,
      save: async ch => {
        if ("signup" in ch) await db.doc("config/app").set({ allowSelfSignup: !!ch.signup });
        if (ch.approve) await db.doc("users/" + ch.approve).update({ status: "approved" });
        if (ch.remove) await db.doc("users/" + ch.remove).delete();
      } };
  }

  window.OOS_FIREBASE = { requireSignIn, loadLatest, adminData,
    saveProfile: ch => db.doc("users/" + auth.currentUser.uid).update(ch),
    signOut: () => auth.signOut().then(() => location.reload()),
    changePassword: () => auth.sendPasswordResetEmail(auth.currentUser.email) };
})();
