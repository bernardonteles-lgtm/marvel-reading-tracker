/* Marvel Reading Tracker: all state lives in one object that is saved to
   localStorage on every change and, if connected, to progress.json on the
   "progress" branch of the GitHub repo. */
(() => {
  "use strict";
  const LS_STATE = "mrt-state-v1";
  const LS_GH = "mrt-github-v1";
  const COVER_SIZE = "uncanny"; // Marvel image size: 300x450
  const PAGE_WEEKS = 6;          // weeks rendered per scroll step
  const $ = (s, el = document) => el.querySelector(s);

  // ---------- state ----------
  const blank = () => ({ v: 1, updated: 0, s: {}, rmI: {}, rmS: {}, keep: {} });
  let state = load();
  function load() {
    try { return Object.assign(blank(), JSON.parse(localStorage.getItem(LS_STATE)) || {}); }
    catch { return blank(); }
  }
  function save() {
    state.updated = Date.now();
    try { localStorage.setItem(LS_STATE, JSON.stringify(state)); } catch {}
    gh.schedule();
    refreshCounts();
  }

  // ---------- data ----------
  let ISSUES = [], BY_ID = new Map(), SERIES = new Map(), META = {};
  const included = (i) => !state.rmS[i.series] && !state.rmI[i.id] && (!i.hidden || state.keep[i.id]);
  const statusOf = (i) => state.s[i.id] || "";

  // ---------- counter ----------
  function refreshCounts() {
    let total = 0, r = 0, m = 0;
    for (const i of ISSUES) {
      if (!included(i)) continue;
      total++;
      const s = state.s[i.id];
      if (s === "r") r++; else if (s === "m") m++;
    }
    const pct = total ? (100 * r / total) : 0;
    $("#pct").textContent = pct === 0 ? "0" : pct < 1 ? pct.toFixed(2) : pct < 10 ? pct.toFixed(1) : Math.floor(pct);
    $("#bar-read").style.width = (total ? 100 * r / total : 0) + "%";
    $("#bar-maybe").style.width = (total ? 100 * m / total : 0) + "%";
    $("#counts").textContent = `${r.toLocaleString()} read · ${m.toLocaleString()} maybe · ` +
      `${(total - r - m).toLocaleString()} not read · ${total.toLocaleString()} issues`;
    const removed = ISSUES.filter((i) => !included(i)).length;
    $("#removed-count").textContent = removed.toLocaleString();
  }

  // ---------- helpers ----------
  const fmtDate = (d) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const coverUrl = (i, size = COVER_SIZE) => i.cover ? i.cover.replace("{size}", size) : "";
  const NEXT = { "": "r", r: "m", m: "" };

  function card(i) {
    const s = statusOf(i);
    const img = coverUrl(i)
      ? `<img loading="lazy" decoding="async" alt="" src="${esc(coverUrl(i))}" onerror="this.remove()">`
      : "";
    return `<article class="card ${s}" data-id="${i.id}">
      <button class="cover" type="button" title="Click to change status">${img}<span class="noimg">${esc(i.title)}</span></button>
      <span class="badge">${s === "r" ? "READ" : s === "m" ? "MAYBE" : ""}</span>
      <button class="more" type="button" aria-label="More options">⋯</button>
      <div class="meta"><div class="t">${esc(i.title)}${i.alias ? `<br><em>${esc(i.alias)}</em>` : ""}</div><div class="d">${fmtDate(i.date)}</div></div>
    </article>`;
  }
  function paintCard(el) {
    const i = BY_ID.get(+el.dataset.id), s = statusOf(i);
    el.className = "card " + s;
    el.querySelector(".badge").textContent = s === "r" ? "READ" : s === "m" ? "MAYBE" : "";
  }
  function setStatus(id, s) { if (s) state.s[id] = s; else delete state.s[id]; }

  // ---------- filters ----------
  const filt = { q: "", status: "all" };
  function matches(i) {
    if (filt.status !== "all") {
      const s = statusOf(i);
      if (filt.status === "none" ? s : s !== filt.status) return false;
    }
    if (filt.q) {
      const hay = (i.title + " " + (i.alias || "") + " " + i.series + " " + i.creators.join(" ")).toLowerCase();
      for (const w of filt.q.split(/\s+/)) if (w && !hay.includes(w)) return false;
    }
    return true;
  }

  // ---------- views ----------
  let view = "issues", pending = [], observer;
  const main = $("#view");

  function render() {
    main.innerHTML = "";
    pending = [];
    $(".toolbar").style.display = view === "removed" ? "none" : "";
    $("#year").style.display = view === "issues" ? "" : "none";
    if (view === "issues") renderIssues();
    else if (view === "series") renderSeries();
    else renderRemoved();
  }

  function renderIssues() {
    const weeks = new Map();
    for (const i of ISSUES) {
      if (!included(i) || !matches(i)) continue;
      if (!weeks.has(i.week)) weeks.set(i.week, []);
      weeks.get(i.week).push(i);
    }
    if (!weeks.size) { main.innerHTML = `<p class="empty">No issues match.</p>`; return; }
    pending = [...weeks.entries()].map(([w, list]) => () => {
      const sec = document.createElement("section");
      sec.dataset.week = w;
      const days = [...new Set(list.map((i) => i.date))].map(fmtDate).join(", ");
      sec.innerHTML = `<div class="week"><h2>On sale ${days}</h2><span>${list.length} issue${list.length > 1 ? "s" : ""}</span></div>
        <div class="grid">${list.map(card).join("")}</div>`;
      main.appendChild(sec);
    });
    more();
  }
  function more(n = PAGE_WEEKS) { for (let k = 0; k < n && pending.length; k++) pending.shift()(); }

  function seriesStats(list) {
    let r = 0, m = 0;
    for (const i of list) { const s = state.s[i.id]; if (s === "r") r++; else if (s === "m") m++; }
    return { r, m, n: list.length };
  }
  function renderSeries() {
    const rows = [];
    for (const [name, all] of SERIES) {
      if (state.rmS[name]) continue;
      const list = all.filter((i) => included(i));
      if (!list.length) continue;
      if (filt.q && !name.toLowerCase().includes(filt.q) && !list.some(matches)) continue;
      const st = seriesStats(list);
      if (filt.status === "r" && st.r !== st.n) continue;
      if (filt.status === "none" && st.r + st.m === st.n) continue;
      if (filt.status === "m" && !st.m) continue;
      rows.push([name, list, st]);
    }
    if (!rows.length) { main.innerHTML = `<p class="empty">No series match.</p>`; return; }
    const wrap = document.createElement("div");
    wrap.className = "series-list";
    main.appendChild(wrap);
    wrap.innerHTML = rows.map(([n, l, s]) => seriesRow(n, l, s)).join("");
  }
  function seriesRow(name, list, st) {
    const first = list[0].date.slice(0, 4), last = list[list.length - 1].date.slice(0, 4);
    return `<div class="srow ${st.r === st.n ? "done" : ""}" data-series="${esc(name)}">
      <div class="head">
        <div class="thumb name" title="Show issues">${coverUrl(list[0], "xlarge") ? `<img loading="lazy" decoding="async" alt="" src="${esc(coverUrl(list[0], "xlarge"))}" onerror="this.remove()">` : ""}</div>
        <div class="name" title="Show issues">${esc(name)}<small>${first === last ? first : first + "–" + last}</small></div>
        <div class="sbar"><div class="bar"><i style="background:var(--read);width:${100 * st.r / st.n}%"></i><i style="background:var(--maybe);width:${100 * st.m / st.n}%"></i></div></div>
        <div class="num">${st.r}/${st.n} read</div>
        <div class="acts">
          <button type="button" data-act="all-r">Mark all read</button>
          <button type="button" class="ghost" data-act="all-none">Clear</button>
          <button type="button" class="ghost" data-act="rm-series">Remove</button>
        </div>
      </div>
    </div>`;
  }
  function refreshSeriesRow(row) {
    const name = row.dataset.series;
    const list = SERIES.get(name).filter(included);
    const open = row.querySelector(".grid");
    const tmp = document.createElement("div");
    tmp.innerHTML = seriesRow(name, list, seriesStats(list));
    const fresh = tmp.firstElementChild;
    if (open) fresh.appendChild(open);
    row.replaceWith(fresh);
    return fresh;
  }

  function renderRemoved() {
    const rmSeries = Object.keys(state.rmS).sort();
    const mine = ISSUES.filter((i) => state.rmI[i.id] && !state.rmS[i.series]);
    const auto = ISSUES.filter((i) => i.hidden && !state.keep[i.id] && !state.rmS[i.series] && !state.rmI[i.id]);
    const byReason = new Map();
    for (const i of auto) { if (!byReason.has(i.hidden)) byReason.set(i.hidden, []); byReason.get(i.hidden).push(i); }
    let h = `<div class="removed">`;
    h += `<h2>Series you removed (${rmSeries.length})</h2>`;
    h += rmSeries.length ? `<div class="rlist">${rmSeries.map((n) =>
      `<div class="ritem"><span>${esc(n)} <small>${(SERIES.get(n) || []).length} issues</small></span><button data-restore-series="${esc(n)}" type="button">Restore</button></div>`).join("")}</div>`
      : `<p class="empty">None.</p>`;
    h += `<h2>Issues you removed (${mine.length})</h2>`;
    h += mine.length ? `<div class="rlist">${mine.map((i) =>
      `<div class="ritem"><span>${esc(i.title)} <small>${fmtDate(i.date)}</small></span><button data-restore-issue="${i.id}" type="button">Restore</button></div>`).join("")}</div>`
      : `<p class="empty">None.</p>`;
    for (const [reason, list] of byReason) {
      h += `<h2>Left out by default: ${esc(reason)} (${list.length})</h2>
        <div class="row" style="margin-bottom:.4rem"><button type="button" data-keep-reason="${esc(reason)}">Include all of these</button></div>
        <div class="rlist">${list.map((i) =>
        `<div class="ritem"><span>${esc(i.title)} <small>${fmtDate(i.date)}</small></span><button data-keep="${i.id}" type="button">Include</button></div>`).join("")}</div>`;
    }
    h += `</div>`;
    main.innerHTML = h;
  }

  // ---------- events ----------
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach((x) => x.setAttribute("aria-selected", x === b));
    view = b.dataset.view; render(); window.scrollTo(0, 0);
  }));
  let qTimer;
  $("#q").addEventListener("input", (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { filt.q = e.target.value.trim().toLowerCase(); render(); }, 200);
  });
  $("#status-filter").addEventListener("change", (e) => { filt.status = e.target.value; render(); });
  $("#year").addEventListener("change", (e) => {
    const y = e.target.value; if (!y) return;
    const find = () => [...main.querySelectorAll("section[data-week]")].find((s) => s.dataset.week >= y);
    let target = find();
    while (!target && pending.length) { more(20); target = find(); }
    if (target) target.scrollIntoView({ behavior: "smooth" });
    e.target.value = "";
  });

  main.addEventListener("click", (e) => {
    const t = e.target;
    const cardEl = t.closest(".card");
    if (cardEl && t.closest(".cover")) {
      const i = BY_ID.get(+cardEl.dataset.id);
      setStatus(i.id, NEXT[statusOf(i)]);
      save(); paintCard(cardEl);
      const row = cardEl.closest(".srow"); if (row) refreshSeriesRow(row);
      return;
    }
    if (cardEl && t.closest(".more")) { openMenu(t.closest(".more"), BY_ID.get(+cardEl.dataset.id)); return; }

    const row = t.closest(".srow");
    if (row) {
      const name = row.dataset.series;
      const act = t.dataset.act;
      if (act === "all-r" || act === "all-none") {
        for (const i of SERIES.get(name)) if (included(i)) setStatus(i.id, act === "all-r" ? "r" : "");
        save();
        const fresh = refreshSeriesRow(row);
        fresh.querySelectorAll(".card").forEach(paintCard);
        return;
      }
      if (act === "rm-series") { state.rmS[name] = 1; save(); row.remove(); return; }
      if (t.closest(".name")) {
        const g = row.querySelector(".grid");
        if (g) g.remove();
        else row.insertAdjacentHTML("beforeend", `<div class="grid">${SERIES.get(name).filter(included).map(card).join("")}</div>`);
      }
      return;
    }
    if (t.dataset.restoreSeries) { delete state.rmS[t.dataset.restoreSeries]; save(); renderRemoved(); }
    else if (t.dataset.restoreIssue) { delete state.rmI[t.dataset.restoreIssue]; save(); renderRemoved(); }
    else if (t.dataset.keep) { state.keep[t.dataset.keep] = 1; save(); renderRemoved(); }
    else if (t.dataset.keepReason) {
      for (const i of ISSUES) if (i.hidden === t.dataset.keepReason) state.keep[i.id] = 1;
      save(); renderRemoved();
    }
  });

  // context menu for one issue
  const menu = $("#menu");
  function openMenu(btn, i) {
    const s = statusOf(i);
    menu.innerHTML = `
      <button data-m="r">${s === "r" ? "✓ " : ""}Read</button>
      <button data-m="m">${s === "m" ? "✓ " : ""}Maybe read</button>
      <button data-m="">${!s ? "✓ " : ""}Not read</button>
      <div class="sep"></div>
      <button data-m="rm-issue">Remove this issue</button>
      <button data-m="rm-series">Remove the whole series “${esc(i.series)}”</button>
      <div class="sep"></div>
      <button data-m="open">Open on marvel.com ↗</button>`;
    menu.hidden = false;
    const r = btn.getBoundingClientRect();
    const w = 240;
    menu.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + "px";
    menu.style.top = Math.min(window.innerHeight - menu.offsetHeight - 8, r.bottom + 4) + "px";
    menu.onclick = (e) => {
      const m = e.target.dataset.m; if (m === undefined) return;
      menu.hidden = true;
      const el = main.querySelector(`.card[data-id="${i.id}"]`);
      if (m === "open") { window.open(`https://www.marvel.com/comics/issue/${i.id}`, "_blank", "noopener"); return; }
      if (m === "rm-issue") { state.rmI[i.id] = 1; save(); el && el.remove(); return; }
      if (m === "rm-series") {
        state.rmS[i.series] = 1; save();
        main.querySelectorAll(".card").forEach((c) => { if (BY_ID.get(+c.dataset.id).series === i.series) c.remove(); });
        const row = main.querySelector(`.srow[data-series="${CSS.escape(i.series)}"]`); row && row.remove();
        return;
      }
      setStatus(i.id, m); save(); el && paintCard(el);
      const row = el && el.closest(".srow"); if (row) refreshSeriesRow(row);
    };
  }
  document.addEventListener("click", (e) => { if (!menu.hidden && !menu.contains(e.target) && !e.target.closest(".more")) menu.hidden = true; });
  window.addEventListener("scroll", () => { menu.hidden = true; }, { passive: true });

  // ---------- GitHub sync ----------
  const gh = {
    cfg: (() => { try { return JSON.parse(localStorage.getItem(LS_GH)) || {}; } catch { return {}; } })(),
    sha: null, timer: null, busy: false,
    on() { return !!(this.cfg.token && this.cfg.repo); },
    api(path, opts = {}) {
      return fetch(`https://api.github.com/repos/${this.cfg.repo}${path}`, {
        ...opts,
        headers: { Authorization: `Bearer ${this.cfg.token}`, Accept: "application/vnd.github+json", ...(opts.headers || {}) },
      });
    },
    status(text, cls) { const el = $("#sync"); el.textContent = text; el.className = "sync " + (cls || ""); },
    async ensureBranch() {
      let r = await this.api(`/branches/progress`);
      if (r.ok) return;
      const repo = await (await this.api(``)).json();
      const base = await (await this.api(`/git/ref/heads/${repo.default_branch}`)).json();
      r = await this.api(`/git/refs`, { method: "POST", body: JSON.stringify({ ref: "refs/heads/progress", sha: base.object.sha }) });
      if (!r.ok && r.status !== 422) throw new Error(`could not create progress branch (${r.status})`);
    },
    async pull() {
      const r = await this.api(`/contents/progress.json?ref=progress`, { cache: "no-store" });
      if (r.status === 404) { this.sha = null; return null; }
      if (!r.ok) throw new Error(`GitHub said ${r.status}`);
      const j = await r.json();
      this.sha = j.sha;
      const text = new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
      return JSON.parse(text);
    },
    async push() {
      const body = JSON.stringify(state);
      const payload = { message: `progress ${new Date().toISOString()}`, content: b64(body), branch: "progress" };
      if (this.sha) payload.sha = this.sha;
      let r = await this.api(`/contents/progress.json`, { method: "PUT", body: JSON.stringify(payload) });
      if (r.status === 409 || r.status === 422) { await this.pull(); payload.sha = this.sha; r = await this.api(`/contents/progress.json`, { method: "PUT", body: JSON.stringify(payload) }); }
      if (!r.ok) throw new Error(`GitHub said ${r.status}`);
      this.sha = (await r.json()).content.sha;
    },
    async sync() {
      if (!this.on()) { this.status("Saved in this browser only"); return; }
      if (this.busy) { this.schedule(); return; }
      this.busy = true; this.status("Syncing…");
      try {
        await this.ensureBranch();
        const remote = await this.pull();
        if (remote && remote.updated > state.updated) {
          state = Object.assign(blank(), remote);
          try { localStorage.setItem(LS_STATE, JSON.stringify(state)); } catch {}
          refreshCounts(); render();
        } else if (!remote || remote.updated < state.updated) {
          await this.push();
        }
        this.status("Saved to GitHub ✓", "ok");
      } catch (e) {
        this.status("GitHub sync failed, saved in browser", "err");
        $("#gh-msg").textContent = String(e.message || e);
      } finally { this.busy = false; }
    },
    schedule() { if (!this.on()) return; this.status("Saving…"); clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(), 2500); },
  };
  function b64(str) {
    const bytes = new TextEncoder().encode(str); let bin = "";
    for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
    return btoa(bin);
  }
  // Last chance to send pending changes when the tab is hidden.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && gh.timer) { clearTimeout(gh.timer); gh.timer = null; gh.sync(); } });

  // ---------- settings dialog ----------
  const dlg = $("#settings");
  $("#open-settings").addEventListener("click", () => {
    $("#gh-repo").value = gh.cfg.repo || guessRepo();
    $("#gh-token").value = gh.cfg.token || "";
    $("#gh-msg").textContent = gh.on() ? `Connected to ${gh.cfg.repo}.` : "Not connected.";
    dlg.showModal();
  });
  function guessRepo() {
    const m = location.hostname.match(/^([\w-]+)\.github\.io$/);
    const p = location.pathname.split("/").filter(Boolean)[0];
    return m && p ? `${m[1]}/${p}` : "";
  }
  $("#gh-connect").addEventListener("click", async () => {
    gh.cfg = { repo: $("#gh-repo").value.trim(), token: $("#gh-token").value.trim() };
    localStorage.setItem(LS_GH, JSON.stringify(gh.cfg));
    $("#gh-msg").textContent = "Connecting…";
    await gh.sync();
    if ($("#sync").classList.contains("ok")) $("#gh-msg").textContent = `Connected. Progress is saved to ${gh.cfg.repo} (branch "progress").`;
  });
  $("#gh-disconnect").addEventListener("click", () => {
    gh.cfg = {}; localStorage.removeItem(LS_GH); gh.status("Saved in this browser only");
    $("#gh-msg").textContent = "Disconnected. Your progress is still saved in this browser.";
  });
  $("#export").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: "application/json" }));
    a.download = `marvel-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $("#import").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (typeof j !== "object" || !j.s) throw new Error("not a backup file");
      state = Object.assign(blank(), j); save(); render();
      $("#gh-msg").textContent = "Backup restored.";
    } catch (err) { $("#gh-msg").textContent = "Could not read that file: " + err.message; }
    e.target.value = "";
  });

  // ---------- boot ----------
  observer = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) more(); }, { rootMargin: "1500px" });
  observer.observe($("#sentinel"));

  fetch("data/issues.json").then((r) => r.json()).then((d) => {
    META = d.meta; ISSUES = d.issues;
    for (const i of ISSUES) {
      BY_ID.set(i.id, i);
      if (!SERIES.has(i.series)) SERIES.set(i.series, []);
      SERIES.get(i.series).push(i);
    }
    SERIES = new Map([...SERIES.entries()].sort((a, b) => a[0].localeCompare(b[0])));
    const years = [...new Set(ISSUES.map((i) => i.date.slice(0, 4)))];
    $("#year").innerHTML = `<option value="">Jump to year…</option>` + years.map((y) => `<option value="${y}">${y}</option>`).join("");
    refreshCounts(); render();
    if (gh.on()) gh.sync(); else gh.status("Saved in this browser only");
  }).catch((e) => { main.innerHTML = `<p class="empty">Could not load the issue list: ${esc(e.message)}</p>`; });
})();
