/* Out Stock Check: app logic (plain JS). Style B (pastel tiles). One "report" per scope per day. */
(function () {
  "use strict";
  const CFG = window.OOS_CONFIG;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = { get(k, d) { try { const v = localStorage.getItem("oos." + k); return v == null ? d : v; } catch (e) { return d; } },
                  set(k, v) { try { localStorage.setItem("oos." + k, v); } catch (e) {} } };
  const S = { data: null, tab: store.get("tab", "parcels"), scope: store.get("scope", "MONOLOQ_SG"),
              ...(new URLSearchParams(location.search).get("tab") ? { tab: new URLSearchParams(location.search).get("tab") } : {}),
              pFilter: "", rSev: "", rFlags: new Set(), mTypes: new Set(), rLimit: 40, mLimit: 40 };

  /* theme: light by default, dark only when chosen */
  function applyTheme(t) { if (t === "dark") document.documentElement.setAttribute("data-theme", "dark"); else document.documentElement.removeAttribute("data-theme");
    $("#themeName").textContent = t === "dark" ? "On" : "Off"; store.set("theme", t); }
  applyTheme(store.get("theme", "light"));

  /* verdict → colour, words */
  const V = {
    "OVERSELL (phantom stock)": { c: "butter", tag: "Missing on shelf", tile: "Missing on shelf", d: "SWIMS still counts them" },
    "OVERSELL (stale reservation)": { c: "lilac", tag: "Stuck as Reserved", tile: "Stuck as Reserved", d: "Can't be picked" },
    "OVERSELL": { c: "peach", tag: "Oversold", tile: "Other oversell", d: "Sold before stock moved" },
    "NOT OVERSELL (stock at AWA)": { c: "mint", tag: "Can still ship", tile: "Can still ship", d: "Stock at a store" },
    "NOT YET CHECKED IN": { c: "sky", tag: "Not checked in", tile: "Not checked in", d: "In warehouse, not Check In" } };
  const vinfo = v => V[v] || V[Object.keys(V).find(k => (v || "").startsWith(k))] || { c: "sky", tag: v, tile: v, d: "" };
  const SEV = { HIGH: { c: "peach", l: "Likely oversell" }, MEDIUM: { c: "butter", l: "At risk" }, LOW: { c: "sky", l: "Keep an eye" } };
  const FLAG = { OPEN_ECOM_NO_STOCK: "Online order, no stock", RESERVED_NO_ECOM_PICKING: "Stuck as Reserved", STORE_SOLD_LAST_PIECE: "Store sold the last piece",
    DROPPED_TO_ZERO: "Dropped to 0", IN_WAREHOUSE_NOT_CHECKED_IN: "Not checked in yet", STORE_ONLY_STOCK: "Only at the store",
    LAST_PIECE: "Last piece", IN_TRANSIT: "On the way",
    SHOPIFY_OVER_SWIMS: "Shopify sells more than SWIMS has", SHOPIFY_NEGATIVE: "Negative in Shopify", SHOPIFY_UNDER_SWIMS: "Shopify shows less than SWIMS",
    SHOPIFY_COUNTS_GOODS_RECEIVED: "Shopify counts Goods Received" };
  const size = sku => { const p = String(sku).split("-"); return p.length > 2 ? p[p.length - 1] || "–" : "–"; };
  const tag = (c, t) => `<span class="tag c-${c}">${esc(t)}</span>`;

  /* ---------- data ---------- */
  async function loadData() {
    if (CFG.mode === "sample") {
      if (!window.OOS_SAMPLE) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "sample-data.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      await new Promise(r => setTimeout(r, 500));             // let the animation show in the preview
      return window.OOS_SAMPLE[S.scope] || null;
    }
    return window.OOS_FIREBASE.loadLatest(S.scope);
  }

  async function start() {
    const sel = $("#scope");
    sel.innerHTML = CFG.scopes.map(s => `<option value="${s.id}" ${s.enabled ? "" : "disabled"}>${esc(s.label)}</option>`).join("");
    sel.value = S.scope; sel.onchange = () => { S.scope = sel.value; store.set("scope", S.scope); refresh(true); };
    if (CFG.mode !== "sample") await window.OOS_FIREBASE.requireSignIn(showSignIn);
    const u = window.OOS_USER || (window.OOS_USER = { name: "Preview user", initials: "PV", email: "preview@example.com", role: "Administrator", owner: true, color: "gold", brands: ["MONOLOQ · Singapore"] });
    $("#chipBtn").textContent = u.initials; $("#who").textContent = u.name;
    $("#menuSettings").classList.toggle("hidden", u.role !== "Administrator");
    applyColor();
    $("#app").classList.remove("hidden");
    await refresh(false);
    $("#loading").classList.add("fade"); setTimeout(() => $("#loading").classList.add("hidden"), 350);
  }
  function showSignIn() { $("#loading").classList.add("hidden"); $("#signin").classList.remove("hidden"); }

  async function refresh(animate) {
    const y = window.scrollY, bar = $("#refbar"), btn = $("#refreshBtn");
    if (animate) { bar.className = "on"; btn.classList.add("spin"); }
    try { S.data = await loadData(); } catch (e) { console.error(e); S.data = null; }
    render();
    window.scrollTo(0, y);                                  // never jump to the top after an update
    if (animate) { bar.className = "done"; btn.classList.remove("spin"); setTimeout(() => bar.className = "", 500); }
    $$("main .tile, main .row, main .t2").forEach((el, i) => { el.classList.remove("pop-in"); void el.offsetWidth; el.style.animationDelay = Math.min(i, 12) * 35 + "ms"; el.classList.add("pop-in"); });
  }

  /* ---------- render ---------- */
  function render() {
    const d = S.data;
    if (!d) { $("#dataline").textContent = "No report for this brand yet."; return; }
    const m = d.meta;
    $("#dataline").innerHTML = `<span>Checked ${esc(m.runAt)} (SG time)</span><span>SWIMS stock as of ${esc(m.stockAsOf)}</span><span>Movements up to ${esc(m.movesUntil)}</span>`;
    $("#notices").innerHTML = (m.alerts || []).map(a => `<div class="notice clip"><div class="txt">${esc(a)}</div>${a.length > 150 ? '<button class="more">Read more</button>' : ""}</div>`).join("");
    $$("#notices .more").forEach(b => b.onclick = () => { const n = b.parentElement; n.classList.toggle("clip"); b.textContent = n.classList.contains("clip") ? "Read more" : "Show less"; });
    renderParcels(d); renderRisks(d); renderMoves(d); renderGuide(d); setTab(S.tab, true);
  }

  function renderParcels(d) {
    const p = d.parcels, count = k => p.filter(x => (x.verdict || "") === k).length;
    const over = p.filter(x => (x.verdict || "").startsWith("OVERSELL")).length;
    const tiles = [["", "peach", p.length, "Couldn't ship", "Warehouse said NO STOCK"],
      ["OVERSELL (phantom stock)", "butter", count("OVERSELL (phantom stock)"), "Missing on shelf", "SWIMS still counts them"],
      ["OVERSELL (stale reservation)", "lilac", count("OVERSELL (stale reservation)"), "Stuck as Reserved", "Can't be picked"],
      ["NOT OVERSELL (stock at AWA)", "mint", count("NOT OVERSELL (stock at AWA)"), "Can still ship", "Stock at a store"]];
    $("#pTiles").innerHTML = tiles.map(([k, c, n, l, dd]) => `<button class="tile c-${c}" data-k="${esc(k)}" aria-pressed="${S.pFilter === k && k !== ""}"><div class="n">${n}</div><div><div class="l">${l}</div><div class="d">${dd}</div></div></button>`).join("");
    $$("#pTiles .tile").forEach(t => t.onclick = () => { S.pFilter = S.pFilter === t.dataset.k ? "" : t.dataset.k; renderParcels(d); });
    const rows = p.filter(x => !S.pFilter || x.verdict === S.pFilter);
    $("#pSub").textContent = `${rows.length} of ${p.length} · ${over} oversold`;
    $("#pList").innerHTML = rows.length ? rows.map((r, i) => { const vi = vinfo(r.verdict);
      return `<div class="row" data-i="${p.indexOf(r)}"><div class="av c-${vi.c}">${esc(size(r.sku_code))}</div>
        <div><div class="t">${esc(r.invoice)} · <span class="mono">${esc(r.sku_code)}</span>${tag(vi.c, vi.tag)}</div>
        <div class="why">${esc(r.short_reason)}</div><div class="s">Ordered ${esc(r.order_date)} · warehouse said ${esc(r.remark_wh || "NO STOCK")}</div></div>
        <button class="btn">${esc((r.action || "").split(";")[0])}</button></div>`; }).join("") : '<div class="empty">Nothing to sort out here.</div>';
    $$("#pList .row").forEach(el => el.onclick = () => openParcel(p[+el.dataset.i]));
    const acts = d.rootCause || [];
    $("#todo").innerHTML = acts.length ? acts.map(r => { const vi = vinfo(r.verdict);
      return `<div class="t2 c-${vi.c}">${esc(r.action)}<small>${r.count} × ${esc(vi.tag)}</small></div>`; }).join("") : '<div class="empty">Nothing to do today.</div>';
  }

  function openParcel(r) {
    const vi = vinfo(r.verdict);
    $("#sTitle").innerHTML = `${esc(r.invoice)} ${tag(vi.c, vi.tag)}`;
    const mv = (r.recent_movements || "").split("; ").filter(Boolean);
    $("#sBody").innerHTML = `<div class="mono">${esc(r.sku_code)}</div>
      <div><div class="lbl">Why</div><div class="why2">${esc(r.short_reason)}</div></div>
      <div><div class="lbl">What to do</div><div class="why2">${esc(r.action)}</div></div>
      <div class="facts"><div class="fact"><b>${esc(r.wh_sellable)}</b><span>Check In at warehouse</span></div><div class="fact"><b>${esc(r.awa_sellable)}</b><span>Check In at AWA</span></div>
        <div class="fact"><b>${esc(r.reserved_no_ecom)}</b><span>Reserved, no ECOM picking</span></div><div class="fact"><b>${esc(r.awa_pos_sold)}</b><span>Sold at AWA till</span></div></div>
      ${r.shopify_order ? `<div><div class="lbl">Shopify</div><div class="why2">Order: ${esc(r.shopify_order)}\n${esc((r.shopify_stock || "").split("; ").join("\n"))}</div></div>` : ""}
      <div><div class="lbl">Details</div><div class="why2">${esc((r.root_cause || "").split(" | ").join("\n\n"))}</div></div>
      <div><div class="lbl">Recent SWIMS movements</div><div class="why2 mono">${mv.length ? mv.map(esc).join("\n") : "None in the last 6 days"}</div></div>
      <div class="muted" style="font-size:14px">Ordered ${esc(r.order_date)} · warehouse: ${esc(r.remark_wh)}${r.remark_ecm ? " · ECM: " + esc(r.remark_ecm) : ""}</div>`;
    $("#sheet").classList.add("open"); $("#scrim").classList.add("open"); $("#sheet").setAttribute("aria-hidden", "false");
  }
  const closeSheet = () => { $("#sheet").classList.remove("open"); $("#scrim").classList.remove("open"); $("#sheet").setAttribute("aria-hidden", "true"); };

  /* ---------- at-risk ---------- */
  function renderRisks(d) {
    const n = s => d.risks.filter(r => r.severity === s).length;
    $("#rTiles").innerHTML = [["HIGH"], ["MEDIUM"], ["LOW"]].map(([s]) => `<button class="tile c-${SEV[s].c}" data-s="${s}" aria-pressed="${S.rSev === s}"><div class="n">${n(s)}</div><div><div class="l">${SEV[s].l}</div><div class="d">${s.toLowerCase()} priority</div></div></button>`).join("") +
      `<button class="tile c-lilac" data-s="" aria-pressed="false"><div class="n">${d.risks.length}</div><div><div class="l">All items</div><div class="d">MONOLOQ Singapore</div></div></button>`;
    $$("#rTiles .tile").forEach(t => t.onclick = () => { S.rSev = S.rSev === t.dataset.s ? "" : t.dataset.s; S.rLimit = 40; renderRisks(d); });
    const flags = [...new Set(d.risks.map(r => r.flag))];
    $("#rChips").innerHTML = flags.map(f => `<button class="chipf" data-f="${f}" aria-pressed="${S.rFlags.has(f)}">${esc(FLAG[f] || f)}</button>`).join("");
    $$("#rChips .chipf").forEach(b => b.onclick = () => { S.rFlags.has(b.dataset.f) ? S.rFlags.delete(b.dataset.f) : S.rFlags.add(b.dataset.f); S.rLimit = 40; renderRisks(d); });
    $("#rSearch").oninput = () => { S.rLimit = 40; drawRisks(); };
    drawRisks();
  }
  function drawRisks() {
    const q = $("#rSearch").value.trim().toLowerCase();
    const rows = S.data.risks.filter(r => (!S.rSev || r.severity === S.rSev) && (!S.rFlags.size || S.rFlags.has(r.flag)) && (!q || `${r.sku_code} ${r.item_name}`.toLowerCase().includes(q)));
    $("#rSub").textContent = `${rows.length} of ${S.data.risks.length}`;
    $("#rList").innerHTML = rows.length ? rows.slice(0, S.rLimit).map(r => { const s = SEV[r.severity] || SEV.LOW;
      return `<div class="row" style="cursor:default"><div class="av c-${s.c}">${esc(size(r.sku_code))}</div>
        <div><div class="t">${esc(r.item_name || r.sku_code)}${tag(s.c, FLAG[r.flag] || r.flag)}</div><div class="why">${esc(r.reason)}</div>
        ${r.shopify ? `<div class="s">Shopify ${esc(r.shopify)}</div>` : ""}
        <div class="s"><span class="mono">${esc(r.sku_code)}</span> · warehouse ${esc(r.wh_sellable)} · AWA ${esc(r.awa_sellable)}</div></div><span></span></div>`; }).join("") : '<div class="empty">Nothing matches.</div>';
    $("#rMore").classList.toggle("hidden", rows.length <= S.rLimit);
  }

  /* ---------- movements ---------- */
  function renderMoves(d) {
    const types = [...new Set(d.movements.map(m => m.txn_type))].sort();
    $("#mChips").innerHTML = types.map(t => `<button class="chipf" data-t="${esc(t)}" aria-pressed="${S.mTypes.has(t)}">${esc(t)}</button>`).join("");
    $$("#mChips .chipf").forEach(b => b.onclick = () => { S.mTypes.has(b.dataset.t) ? S.mTypes.delete(b.dataset.t) : S.mTypes.add(b.dataset.t); b.setAttribute("aria-pressed", S.mTypes.has(b.dataset.t)); S.mLimit = 40; drawMoves(); });
    $("#mSearch").oninput = () => { S.mLimit = 40; drawMoves(); };
    drawMoves();
  }
  function drawMoves() {
    const q = $("#mSearch").value.trim().toLowerCase();
    const rows = S.data.movements.filter(m => (!S.mTypes.size || S.mTypes.has(m.txn_type)) && (!q || `${m.sku_code} ${m.epc} ${m.document_no}`.toLowerCase().includes(q)));
    $("#mSub").textContent = `${rows.length} since ${S.data.meta.movesSince || "the last check"}`;
    const col = t => /POS/.test(t) ? "peach" : /Picking|Return/.test(t) ? "butter" : /Receiving|Check In|Receive/.test(t) ? "mint" : /ECOM/.test(t) ? "lilac" : "sky";
    $("#mList").innerHTML = rows.length ? rows.slice(0, S.mLimit).map(m => `<div class="row" style="cursor:default"><div class="av c-${col(m.txn_type)}">${esc(size(m.sku_code))}</div>
      <div><div class="t">${esc(m.txn_type)}</div><div class="why"><span class="mono">${esc(m.sku_code)}</span> · ${esc(m.location_code)}</div>
      <div class="s">${esc((m.sg_time || "").slice(0, 16))} · ${esc(m.document_no)} · <span class="mono">${esc(m.epc)}</span></div></div><span></span></div>`).join("") : '<div class="empty">No movements.</div>';
    $("#mMore").classList.toggle("hidden", rows.length <= S.mLimit);
  }

  function renderGuide(d) {
    $("#guide").innerHTML = `<p style="color:var(--ink2)">Every morning this page reads SWIMS (through BigQuery) and the warehouse Parcel Record. SWIMS is one day behind: the morning data covers up to the end of yesterday.
      Stock counts as sellable only when SWIMS says <b>Check In</b> at the warehouse or the Wisma Atria store (AWA).</p>` +
      (d.guide || []).map(g => { const vi = vinfo(g.verdict);
        return `<div class="g"><div class="av c-${vi.c}" style="width:52px;height:52px;border-radius:16px"></div><div><div class="t" style="font-weight:800">${esc(vi.tag)}</div>
          <div style="color:var(--ink2)">${esc(g.what_it_means)}</div><div class="muted" style="font-size:14px;margin-top:4px"><b>Fix:</b> ${esc(g.recommended_fix)}</div></div></div>`; }).join("");
  }

  /* ---------- my profile + settings (separate pages from the name menu) ---------- */
  /* No roles for now (user, 3 Dec): people are Approved or Pending; administrators manage them. */
  const SAMPLE_ADMIN = {   /* preview only; live values come from Firestore */
    signup: true,
    users: [{ uid: "a", name: "Person A", email: "a***@example.com", admin: true, status: "Approved", verified: true },
            { uid: "b", name: "Person B", email: "b***@example.com", admin: false, status: "Approved", verified: true },
            { uid: "c", name: "Person C", email: "c***@example.com", admin: false, status: "Pending", verified: false }],
    save: async () => {} };
  const COLORS = ["peach", "butter", "lilac", "mint", "sky", "rose", "slate"];
  function applyColor() { const u = window.OOS_USER || {}, c = u.color || "lilac";
    $("#band").className = c === "gold" ? "owner" : ""; if (c !== "gold") $("#band").style.background = `var(--${c})`; else $("#band").style.background = "";
    $("#chipBtn").className = "c-" + c + (c === "gold" ? " owner" : ""); }
  function renderProfile() {
    const u = window.OOS_USER;
    const choices = COLORS.concat(u.owner || CFG.mode === "sample" ? ["gold"] : []);
    $("#profileBody").innerHTML = `<dl class="kv2"><dt>Name</dt><dd>${esc(u.name)}</dd><dt>Email</dt><dd>${esc(u.email)}</dd>
      <dt>Access</dt><dd>${u.owner ? "Owner" : u.role === "Administrator" ? "Administrator" : "Approved"}</dd><dt>Brands</dt><dd>${esc((u.brands || []).join(", "))}</dd></dl>
      <div style="margin-top:16px"><div class="lbl">Header colour</div>
        <div class="swatches">${choices.map(c => `<button class="sw c-${c}" data-c="${c}" aria-pressed="${u.color === c}" title="${c === "gold" ? "Owner only" : c}">${c === "gold" ? "★" : ""}</button>`).join("")}</div>
        <div class="muted" style="font-size:13px;margin-top:6px">${u.owner ? "★ Gold is yours: only the owner can use it." : "The ★ gold colour is reserved for the owner."}</div></div>
      <div style="margin-top:16px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn dark" id="pwBtn">Change password</button></div>
      <div class="muted" id="pwMsg" style="margin-top:8px;font-size:14px"></div>`;
    $$("#profileBody .sw").forEach(b => b.onclick = async () => { const old = u.color; u.color = b.dataset.c; applyColor(); renderProfile();
      if (CFG.mode !== "sample") { try { await window.OOS_FIREBASE.saveProfile({ color: u.color }); } catch (e) { u.color = old; applyColor(); renderProfile(); $("#pwMsg").textContent = "That colour can't be used."; } } });
    $("#pwBtn").onclick = async () => { if (CFG.mode === "sample") { $("#pwMsg").textContent = "Available after sign-in is set up."; return; }
      await window.OOS_FIREBASE.changePassword(); $("#pwMsg").textContent = "A link to change your password was sent to your email."; };
  }
  async function renderSettings() {
    const A = CFG.mode === "sample" ? SAMPLE_ADMIN : await window.OOS_FIREBASE.adminData();
    $("#setSignup").innerHTML = `<div class="switchrow"><div><b>Let people sign up</b><div class="muted" style="font-size:14px">New people wait as Pending until an administrator approves them.</div></div>
      <button class="toggle" id="tgSignup" aria-pressed="${A.signup}" aria-label="Let people sign up"></button></div>`;
    $("#tgSignup").onclick = async e => { A.signup = !A.signup; e.currentTarget.setAttribute("aria-pressed", A.signup); await A.save({ signup: A.signup }); };
    const me = (window.OOS_USER || {}).uid;
    $("#setUsers").innerHTML = A.users.map((p, i) => `<div class="row"><div class="av c-${p.status === "Pending" ? "butter" : "mint"}">${esc((p.name || p.email || "?").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase())}</div>
      <div><div class="t">${esc(p.name || "(no name)")}${tag(p.status === "Pending" ? "butter" : "mint", p.status)}${p.admin ? tag("lilac", "Admin") : ""}${p.verified ? tag("mint", "Email verified ✓") : tag("peach", "Email not verified")}</div><div class="s">${esc(p.email)}</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${p.status === "Pending" && (p.verified || (window.OOS_USER || {}).owner || CFG.mode === "sample") ? `<button class="btn dark" data-ap="${i}">${p.verified ? "Approve" : "Approve anyway"}</button>` : ""}
        ${p.uid !== me && !p.owner && !(p.admin && !(window.OOS_USER || {}).owner) ? `<button class="btn" data-rm="${i}">Remove</button>` : ""}</div></div>`).join("") +
      (CFG.mode === "sample" ? '<div class="muted" style="font-size:13px;margin-top:8px">Preview: changes here are not saved.</div>' : "");
    $$("#setUsers [data-ap]").forEach(b => b.onclick = async () => { const p = A.users[+b.dataset.ap]; p.status = "Approved"; await A.save({ approve: p.uid }); renderSettings(); });
    $$("#setUsers [data-rm]").forEach(b => b.onclick = async () => { const p = A.users[+b.dataset.rm]; A.users.splice(+b.dataset.rm, 1); await A.save({ remove: p.uid }); renderSettings(); });
  }

  /* ---------- chrome ---------- */
  function setTab(t, keepScroll) {
    if (t === "settings" && (window.OOS_USER || {}).role !== "Administrator") t = "parcels";
    if (t === "profile") renderProfile(); if (t === "settings") renderSettings();
    S.tab = t; store.set("tab", t);
    const page = t === "profile" || t === "settings";
    $("#dataline").classList.toggle("hidden", page); $("#notices").classList.toggle("hidden", page);
    $$("nav.tabs button").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === t));
    $$("section[data-view]").forEach(s => s.classList.toggle("hidden", s.dataset.view !== t));
    if (!keepScroll) window.scrollTo(0, 0); }
  $$("nav.tabs button").forEach(b => b.onclick = () => setTab(b.dataset.tab));
  $$("[data-back]").forEach(b => b.onclick = () => setTab("parcels"));
  $("#refreshBtn").onclick = () => refresh(true);
  $("#chipBtn").onclick = e => { e.stopPropagation(); $("#chipMenu").classList.toggle("open"); };
  $("#chipMenu").onclick = e => { const a = e.target.closest("button"); if (!a) return;
    if (a.dataset.act === "theme") applyTheme(store.get("theme", "light") === "dark" ? "light" : "dark");
    if (a.dataset.act === "signout" && window.OOS_FIREBASE) window.OOS_FIREBASE.signOut();
    if (a.dataset.act === "profile" || a.dataset.act === "settings") setTab(a.dataset.act);
    if (a.dataset.act !== "theme") $("#chipMenu").classList.remove("open"); };
  document.addEventListener("click", e => { if (!e.target.closest(".chip")) $("#chipMenu").classList.remove("open"); });
  $("#rMore").onclick = () => { S.rLimit += 80; drawRisks(); };
  $("#mMore").onclick = () => { S.mLimit += 80; drawMoves(); };
  $("#sClose").onclick = closeSheet; $("#scrim").onclick = closeSheet;
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });
  const top = $("#totop"); window.addEventListener("scroll", () => top.style.display = window.scrollY > 600 ? "block" : "none", { passive: true });
  top.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
  if (new URLSearchParams(location.search).has("signin")) { $("#loading").classList.add("hidden"); $("#signin").classList.remove("hidden"); return; }  // preview the sign-in page
  start().catch(e => { console.error(e); $("#loading").innerHTML = "<div class='loadtxt'>Could not load. Please refresh.</div>"; });
})();
