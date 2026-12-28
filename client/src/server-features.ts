// @ts-nocheck
// Server-backed features layered on the ported site: student accounts,
// shared leaderboard data, study rooms + chat, teams (league/cup/chat/logo/
// captain/matches), schools, monthly certificates, teacher assignments,
// live broadcast, admin dashboard, visitor counter, ratings, notifications,
// voice commentary and an English UI toggle.
import { api } from "./api";

const LS = {
  get(k, d = "") { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// Team logo: the stored value is a legacy emoji key; it is always drawn as a
// black line icon, never shown as an emoji.
const TEAM_ICON_PATHS = {
  "🏆": '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5H4a3 3 0 0 0 3 4M17 5h3a3 3 0 0 1-3 4"/><path d="M12 14v3M8.5 21h7M12 17l-2.5 4h5z"/>',
  "🦁": '<circle cx="7" cy="8" r="1.8"/><circle cx="12" cy="5.5" r="1.8"/><circle cx="17" cy="8" r="1.8"/><path d="M12 11c3.2 0 5.5 2.4 5.5 5 0 1.8-1.4 3-3.2 3-1 0-1.4-.4-2.3-.4s-1.3.4-2.3.4c-1.8 0-3.2-1.2-3.2-3 0-2.6 2.3-5 5.5-5z"/>',
  "🦅": '<circle cx="7" cy="8" r="1.8"/><circle cx="12" cy="5.5" r="1.8"/><circle cx="17" cy="8" r="1.8"/><path d="M12 11c3.2 0 5.5 2.4 5.5 5 0 1.8-1.4 3-3.2 3-1 0-1.4-.4-2.3-.4s-1.3.4-2.3.4c-1.8 0-3.2-1.2-3.2-3 0-2.6 2.3-5 5.5-5z"/>',
  "🐺": '<circle cx="7" cy="8" r="1.8"/><circle cx="12" cy="5.5" r="1.8"/><circle cx="17" cy="8" r="1.8"/><path d="M12 11c3.2 0 5.5 2.4 5.5 5 0 1.8-1.4 3-3.2 3-1 0-1.4-.4-2.3-.4s-1.3.4-2.3.4c-1.8 0-3.2-1.2-3.2-3 0-2.6 2.3-5 5.5-5z"/>',
  "🚀": '<path d="M12 15c5-3.5 7-8.5 7-12.5-4 0-9 2-12.5 7L3 13l3.5.5L7 17z"/><circle cx="14.5" cy="9.5" r="1.8"/><path d="M5 19c-1 1-1.5 2.5-1.5 2.5S5 21 6 20"/>',
  "⚡": '<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z"/>',
  "🔥": '<path d="M12 3c1 3.5 5.5 5.5 5.5 10a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-5 .3 1.2 1 2 2 2.5C10 8 10.8 5.5 12 3z"/>',
  "⭐": '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
};
function teamIcon(logo) {
  const p = TEAM_ICON_PATHS[String(logo || "").replace(/\uFE0F/g, "")] || TEAM_ICON_PATHS["🏆"];
  return '<span class="uiIcon" aria-hidden="true"><svg class="uiSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' + p + "</svg></span>";
}
function teamLogoSpan(t, big) {
  return `<span class="teamLogo${big ? " teamLogoBig" : ""}" style="background:#fff;color:#0b1220;border:2.5px solid ${esc(t.logoColor || "#12306b")}${big ? ";width:3.6rem;height:3.6rem" : ""}">${t.logoUrl ? `<img src="${esc(t.logoUrl)}" alt="شعار التيم">` : teamIcon(t.logoEmoji)}</span>`;
}

const ORD = ["الأول","الثاني","الثالث","الرابع","الخامس","السادس","السابع","الثامن","التاسع","العاشر","الحادي عشر","الثاني عشر","الثالث عشر","الرابع عشر","الخامس عشر"];
const $ = (id) => document.getElementById(id);
const val = (id) => ($(id)?.value ?? "").trim();

export function createSrv() {
  const srv = {
    board: { leaders: [], weekly: [], monthly: [], schools: [], teams: [], visitors: 0, studentsCount: 0, solvedModels: 0, latest: [], subjectTops: [], ratingAvg: 0, ratingCount: 0, totalResults: 0, loading: true, error: false },
    streakDays: 0,
    studiedToday: false,
    me: null,
    legacy: null,
    room: null,       // {code, memberId, name, subjectId, model}
    team: null,       // {code, memberId, name}
    live: null,       // {code, participantId, name, hostToken}
    assignment: null, // {code, name, subjectId, model, submitted}
    adminToken: LS.get("srvAdminToken"),
    timers: [],
    finishKey: "",
    voiceOn: LS.get("srvVoice", "1") === "1",
    lang: LS.get("srvLang", "ar"),
    progress: {},   // "subjectId|model" -> {right,done,total,bestPct,attempts,complete}
    activity: [],
    friends: { friends: [], incoming: [], outgoing: [] },
    lastPlace: null,
  };
  try { srv.room = JSON.parse(LS.get("srvRoom", "null")); } catch {}
  try { srv.team = JSON.parse(LS.get("srvTeam", "null")); } catch {}
  try { srv.lastPlace = JSON.parse(LS.get("srvLastPlace", "null")); } catch {}

  const visitorId = (() => {
    let v = LS.get("srvVisitorId");
    if (!v) { v = "v" + Math.random().toString(36).slice(2) + Date.now().toString(36); LS.set("srvVisitorId", v); }
    return v;
  })();

  function subjects() { return srv.legacy?.DATA?.subjects ?? []; }
  function subjectOptions(selected = "") {
    return subjects().map((s) =>
      `<option value="${s.id}"${s.id === selected ? " selected" : ""}>${esc(s.name)}</option>`).join("");
  }
  function modelOptions() {
    let h = "";
    for (let i = 1; i <= 15; i++) h += `<option value="${i}">النموذج ${ORD[i - 1]}</option>`;
    return h;
  }
  const GOVS = ["القاهرة","الجيزة","الإسكندرية","الدقهلية","البحر الأحمر","البحيرة","الفيوم","الغربية","الإسماعيلية","المنوفية","المنيا","القليوبية","الوادي الجديد","السويس","أسوان","أسيوط","بني سويف","بورسعيد","دمياط","الشرقية","جنوب سيناء","كفر الشيخ","مطروح","الأقصر","قنا","شمال سيناء","سوهاج"];
  function govOptions(selected = "") {
    return `<option value="">محافظتك (لأوائل المحافظات)</option>` +
      GOVS.map((g) => `<option value="${g}"${g === selected ? " selected" : ""}>${g}</option>`).join("");
  }
  srv.govOptions = govOptions;
  function clearTimers() { srv.timers.forEach(clearInterval); srv.timers = []; }
  function every(fn, ms) { const t = setInterval(fn, ms); srv.timers.push(t); return t; }
  function goHome() { clearTimers(); srv.legacy?.renderHome(); window.scrollTo(0, 0); }
  srv.stopTimers = clearTimers;
  function syncBottom(t) { window.syncBottomTab?.(t); }
  function setView(html) {
    clearTimers();
    const view = $("view");
    if (view) view.innerHTML = html;
    window.scrollTo(0, 0);
    applyLang();
  }
  function speak(text) {
    if (!srv.voiceOn || !("speechSynthesis" in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ar-EG";
      u.rate = 1;
      window.speechSynthesis.speak(u);
    } catch {}
  }

  // ---------- login gate: account-only things open the login page ----------
  // Solving models stays open to guests, but anything personal (progress
  // on the account, points, rooms, teams, challenges, mistakes, recording
  // a result in the leaders) requires registration. Guest progress/state
  // saved on this device is claimed into the account on login (see
  // loadProgress/loadState), so nothing the student did is lost.
  srv.isLoggedIn = function () { return !!LS.get("srvStudentToken"); };
  srv._afterLogin = null;
  function navigatePanel(panelId) {
    goHome();
    setTimeout(() => {
      window.openPanel?.(panelId);
      renderAccount(); renderRoomCard(); renderTeamCard();
      renderSchools(); renderMonthly(); renderTeacher(); renderTiktok();
      renderPlatformSections(); renderSiteCard();
    }, 60);
  }
  function showFlash(text) {
    const view = $("view");
    if (!view || !text) return;
    const div = document.createElement("div");
    div.className = "flashBanner";
    div.setAttribute("role", "status");
    div.textContent = text;
    view.prepend(div);
  }
  async function afterAuth() {
    let next = srv._afterLogin;
    srv._afterLogin = null;
    if (!next) {
      try {
        const saved = JSON.parse(LS.get("srvAfterLogin", "null"));
        if (saved && Date.now() - saved.at < 30 * 60000) next = saved.next;
      } catch {}
    }
    LS.del("srvAfterLogin");
    if (!next) next = { kind: "panel", panelId: "panel-account" };
    if (next.kind === "pendingResult" && next.result) {
      try {
        const res = await srv.submitResult({
          name: srv.me?.name ?? LS.get("srvName"),
          school: srv.me?.school ?? "",
          governorate: srv.me?.governorate ?? "",
          subjectId: next.result.subjectId,
          subjectName: next.result.subjectName,
          model: next.result.model,
          right: next.result.right, done: next.result.done, total: next.result.total,
        });
        navigatePanel("panel-leaders");
        setTimeout(() => showFlash("✅ " + res.message + " وتقدمك بقى محفوظ على حسابك."), 90);
        return;
      } catch {}
      navigatePanel("panel-account");
      setTimeout(() => showFlash("سجلت دخول وتقدمك اتحفظ على حسابك، بس معرفناش نسجل النتيجة في الأوائل دلوقتي، حل النموذج وسجلها تاني."), 90);
      return;
    }
    if (next.kind === "pendingChallenge") {
      let msg = "سجلت دخول يا بطل!";
      try {
        const res = await api.claimDailyChallenge({ token: LS.get("srvStudentToken") });
        if (res.message) msg = "🎯 " + res.message;
        if (srv.me && res.points) {
          srv.me.points = res.points; srv.me.rank = res.rank;
          srv.me.studentsTotal = res.studentsTotal;
        }
      } catch {}
      navigatePanel("panel-chal");
      setTimeout(() => showFlash(msg), 90);
      return;
    }
    if (next.kind === "model" && next.subjectId && next.model) {
      srv.legacy?.renderModel(next.subjectId, next.model);
      return;
    }
    if (next.kind === "mistakes") { window.renderMistakes?.(); return; }
    if (next.kind === "panel" && next.panelId) { navigatePanel(next.panelId); return; }
    goHome();
  }

  // ---------- auth forms: login + registration + Google ----------
  // Registration requires: name, unique username, phone, profile photo
  // and password. Google sign-in (official GIS button) appears only when
  // the server reports a configured OAuth Client ID; choosing a Google
  // account fills name/photo/email automatically and the student only
  // completes username + phone + password. No fake Google button.
  function authFormsHTML() {
    return `<div class="srvForm">
      <div id="googleBtnWrap" class="googleBtnWrap" aria-label="تسجيل الدخول بجوجل">
        <p class="snote2" style="text-align:center;margin:0">بنشوف تسجيل جوجل متاح ولا لأ...</p>
      </div>
      <div class="authDivider" aria-hidden="true"><span>أو باليوزر ورقم الهاتف</span></div>
      <input id="accName" class="srvInput" type="text" placeholder="اليوزر أو رقم الهاتف" aria-label="اليوزر أو رقم الهاتف" maxlength="40" value="${esc(LS.get("srvUsername") || LS.get("srvName"))}" autocomplete="username" dir="auto">
      <input id="accPass" class="srvInput" type="password" placeholder="كلمة السر" aria-label="كلمة السر" maxlength="60" autocomplete="current-password" onkeydown="if(event.key==='Enter')srvLogin()">
      <button type="button" class="toolBtn" onclick="srvLogin()">عندي حساب، سجّل دخول</button>
      <div class="authDivider" aria-hidden="true"><span>لسه معندكش حساب؟ اعمل حساب جديد</span></div>
      <p class="snote2" style="margin:0">التسجيل بيطلب: <b>الاسم، اليوزر، رقم الهاتف، وصورة شخصية</b> — وكلمة سر تحمي حسابك.</p>
      <p class="snote2" id="regGoogleNote" style="margin:0" hidden></p>
      <input id="regName" class="srvInput" type="text" placeholder="اسمك الكامل *" aria-label="اسمك الكامل" maxlength="40" autocomplete="name" value="${esc(LS.get("srvName"))}">
      <input id="regUsername" class="srvInput" type="text" placeholder="اليوزر * مثال: ahmed.2027" aria-label="اليوزر" maxlength="24" autocomplete="username" dir="ltr" style="text-align:left">
      <input id="regPhone" class="srvInput" type="tel" inputmode="tel" placeholder="رقم الهاتف * 01xxxxxxxxx" aria-label="رقم الهاتف" maxlength="15" dir="ltr" autocomplete="tel">
      <label class="regPhotoLabel" for="regPhoto">📷 صورتك الشخصية *</label>
      <div class="srvRow" style="align-items:center">
        <img id="regPhotoPreview" class="avatarImg big" alt="معاينة صورتك الشخصية" hidden>
        <input id="regPhoto" class="srvInput" type="file" accept="image/*" aria-label="صورتك الشخصية" onchange="srvRegPhotoPreview(this)">
      </div>
      <div class="srvRow">
        <input id="accSchool" class="srvInput" type="text" placeholder="مدرستك (اختياري، لمسابقات المدارس)" aria-label="مدرستك" maxlength="80" value="${esc(LS.get("srvSchool"))}">
        <select id="accGov" class="srvInput" aria-label="محافظتك">${govOptions(LS.get("srvGovernorate"))}</select>
      </div>
      <input id="regPass" class="srvInput" type="password" placeholder="كلمة سر جديدة * (4 حروف على الأقل)" aria-label="كلمة سر جديدة" maxlength="60" autocomplete="new-password" onkeydown="if(event.key==='Enter')srvRegister()">
      <button type="button" class="toolBtn" onclick="srvRegister()">اعمل حساب جديد</button>
      <p class="snote2">الدخول بعد كده باليوزر أو رقم الهاتف وكلمة السر، أو بجوجل لو حسابك مربوط بيه. بصراحة: مفيش رسالة تأكيد SMS هنا، الرقم وسيلة دخول بس وكلمة السر هي اللي بتحمي حسابك، فاكتبه صح.</p>
      <p class="srvMsg" id="accMsg" aria-live="polite"></p>
      <div class="authDivider" aria-hidden="true"><span>عندك حساب أصلاً؟</span></div>
      <button type="button" class="toolBtn" onclick="srvGoLoginForm()">عندي حساب، سجل دخول</button>
    </div>`;
  }
  srv._googleTicket = "";
  srv._googleClientId = null;
  function loadGoogleScript() {
    if (window.google?.accounts?.id) return Promise.resolve(true);
    if (srv._googleScriptPromise) return srv._googleScriptPromise;
    srv._googleScriptPromise = new Promise((resolve) => {
      const sc = document.createElement("script");
      sc.src = "https://accounts.google.com/gsi/client";
      sc.async = true;
      sc.onload = () => resolve(true);
      sc.onerror = () => resolve(false);
      document.head.appendChild(sc);
    });
    return srv._googleScriptPromise;
  }
  async function mountGoogleButton() {
    const wrap = $("googleBtnWrap");
    if (!wrap || wrap.dataset.mounted) return;
    wrap.dataset.mounted = "1";
    try {
      if (srv._googleClientId === null) {
        const cfg = await api.getAuthConfig({});
        srv._googleClientId = cfg.googleEnabled ? cfg.googleClientId : "";
      }
    } catch { srv._googleClientId = ""; }
    const current = $("googleBtnWrap");
    if (!current) return;
    if (!srv._googleClientId) {
      current.innerHTML = `<p class="snote2" style="text-align:center;margin:0">زرار تسجيل جوجل هيظهر هنا بشعار جوجل أول ما صاحب المنصة يوصّل حساب جوجل (OAuth Client ID من Google Cloud Console) — لحد وقتها اعمل حسابك بالبيانات اللي تحت، ومفيش زرار شكلي.</p>`;
      return;
    }
    const loaded = await loadGoogleScript();
    const target = $("googleBtnWrap");
    if (!target) return;
    if (!loaded || !window.google?.accounts?.id) {
      target.innerHTML = `<p class="snote2" style="text-align:center;margin:0">معرفناش نحمّل تسجيل جوجل دلوقتي، اعمل حسابك بالبيانات اللي تحت أو حاول تاني.</p>`;
      return;
    }
    target.innerHTML = "";
    window.google.accounts.id.initialize({
      client_id: srv._googleClientId,
      callback: (resp) => { window.srvGoogleCredential(resp?.credential); },
    });
    window.google.accounts.id.renderButton(target, {
      type: "standard", theme: "outline", size: "large",
      text: "continue_with", shape: "pill", logo_alignment: "left",
      locale: "ar", width: 320,
    });
  }
  window.srvGoogleCredential = async function (credential) {
    const msg = $("accMsg");
    if (!credential) { if (msg) msg.textContent = "مختارتش حساب جوجل، حاول تاني."; return; }
    if (msg) msg.textContent = "بنتحقق من حساب جوجل...";
    try {
      const res = await api.googleLogin({ credential });
      if (!res.ok) { if (msg) msg.textContent = res.message; return; }
      if (!res.needsCompletion && res.token) {
        LS.set("srvStudentToken", res.token);
        await loadMe(); await afterAuth();
        return;
      }
      // New student: Google filled name/photo/email; complete the rest.
      srv._googleTicket = res.ticket;
      const nameEl = $("regName"); if (nameEl && res.name) nameEl.value = res.name;
      const prev = $("regPhotoPreview");
      if (prev && res.picture) { prev.src = res.picture; prev.hidden = false; }
      const note = $("regGoogleNote");
      if (note) {
        note.hidden = false;
        note.textContent = `✅ اتملت بياناتك من جوجل: الاسم والصورة${res.email ? " والإيميل (" + res.email + ")" : ""}. كمّل اليوزر ورقم الهاتف وكلمة السر بس، والصورة ممكن تسيبها صورة جوجل أو تختار صورة تانية.`;
      }
      if (msg) msg.textContent = res.message;
      $("regUsername")?.focus();
      $("regUsername")?.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch { if (msg) msg.textContent = "معرفناش نكمل تسجيل جوجل دلوقتي، حاول تاني."; }
  };
  window.srvGoLoginForm = function () {
    const el = $("accName");
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => el.focus(), 350);
  };
  window.srvRegPhotoPreview = function (input) {
    const file = input?.files?.[0];
    const prev = $("regPhotoPreview");
    if (!file || !prev) return;
    try {
      prev.src = URL.createObjectURL(file);
      prev.hidden = false;
    } catch {}
  };

  srv.openLogin = function (reason, next) {
    if (srv.isLoggedIn()) return;
    syncBottom(next?.panelId === "panel-team" ? "team" : "profile");
    srv._afterLogin = next ?? { kind: "panel", panelId: "panel-account" };
    try { LS.set("srvAfterLogin", JSON.stringify({ next: srv._afterLogin, at: Date.now() })); } catch {}
    setView(`<button class="back" onclick="srvLoginBack()">→ ارجع من غير تسجيل</button>
      <h1>🔐 تسجيل الدخول</h1>
      <section class="toolCard loginCard" aria-label="صفحة تسجيل الدخول">
        <p class="loginReason">${esc(reason || "الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب جديد وهنرجعك لنفس المكان على طول.")}</p>
        <p class="snote2">بحسابك كل حاجة بتعملها بتتحفظ على السيرفر وترجع لك كل مرة تدخل، حتى لو غيرت الموبايل:</p>
        <ul class="loginBenefits">
          <li>✓ تقدمك في النماذج وعلامة «حليته» وأحسن درجة</li>
          <li>⭐ نقاطك ومستواك وترتيبك وشاراتك</li>
          <li>🛡 تيمك وغرف المذاكرة وأصحابك ورسايلك</li>
          <li>★ أسئلتك الصعبة و🧠 أخطائك وآخر مكان وقفت عنده</li>
        </ul>
        <p class="snote2">والتقدم اللي عملته وانت زائر على الجهاز ده هيتنقل لحسابك أول ما تسجّل، مش هيضيع.</p>
        ${authFormsHTML()}
      </section>`);
    setTimeout(() => { mountGoogleButton(); $("accName")?.focus(); }, 60);
  };
  srv.requireLogin = function (reason, next) {
    if (srv.isLoggedIn()) return true;
    srv.openLogin(reason, next);
    return false;
  };
  window.srvOpenLogin = function () {
    srv.openLogin("سجّل دخول أو اعمل حساب عشان تقدمك ونقاطك وتيمك يتحفظوا على السيرفر ويرجعوا لك كل مرة.",
      { kind: "panel", panelId: "panel-account" });
  };
  window.srvLoginBack = function () {
    const next = srv._afterLogin;
    srv._afterLogin = null;
    LS.del("srvAfterLogin");
    if (next?.kind === "model" && next.subjectId && next.model) {
      srv.legacy?.renderModel(next.subjectId, next.model);
    } else goHome();
  };

  // ---------- board / account ----------
  srv.refreshBoard = async function () {
    try {
      const b = await api.getBoard({});
      srv.board = { ...b, loading: false, error: false };
    } catch {
      srv.board = { ...srv.board, loading: false, error: true };
    }
    srv.legacy?.refreshLeaders();
    srv.legacy?.refreshVisitors?.();
    renderTeamLeague();
    renderSchools();
    renderGov();
    renderMonthly();
    renderSiteCard();
  };

  async function loadMe() {
    const tok = LS.get("srvStudentToken");
    if (!tok) { srv.me = null; renderAccount(); loadProgress(); return; }
    try {
      // Link guest team/room memberships on this device to the account,
      // so the student stays in their team on any device.
      if (srv.team || srv.room) {
        await api.claimMemberships({
          token: tok,
          teamCode: srv.team?.code, teamMemberId: srv.team?.memberId,
          roomCode: srv.room?.code, roomMemberId: srv.room?.memberId,
        }).catch(() => {});
      }
      const me = await api.getMe({ token: tok });
      if (!me.ok) { LS.del("srvStudentToken"); srv.me = null; }
      else {
        srv.me = me;
        srv.streakDays = me.streakDays;
        srv.studiedToday = me.studiedToday;
        LS.set("srvName", me.name);
        if (me.username) LS.set("srvUsername", me.username);
        if (me.school) LS.set("srvSchool", me.school);
        if (me.governorate) LS.set("srvGovernorate", me.governorate);
        srv.legacy?.setMyResults(me.results.map((r) => ({
          name: r.name, subj: r.subj, subjId: r.subjectId, model: r.model,
          right: r.right, done: r.done, pct: r.pct, at: r.at,
        })));
        // Stay in your team: restore membership from the account.
        const myTeams = me.teams ?? [];
        if (myTeams.length && !myTeams.some((t) => t.code === srv.team?.code)) {
          const t = myTeams[0];
          srv.team = { code: t.code, memberId: t.memberId, name: me.name };
          LS.set("srvTeam", JSON.stringify(srv.team));
        } else if (!myTeams.length && srv.team) {
          // Membership no longer exists on the server (left/removed/deleted).
          srv.team = null; LS.del("srvTeam");
        }
        await loadState();
        loadActivity();
        loadFriends();
      }
    } catch { srv.me = null; }
    renderAccount();
    renderTeamCard();
    srv.legacy?.refreshStudentHome?.();
    loadProgress();
  }

  // ---------- saved progress: solved check marks ----------
  async function loadProgress() {
    try {
      const res = await api.getModelProgress({
        studentToken: LS.get("srvStudentToken") || undefined,
        visitorId,
      });
      srv.progress = {};
      (res.rows ?? []).forEach((r) => {
        srv.progress[r.subjectId + "|" + r.model] = r;
      });
      srv.legacy?.refreshProgressMarks?.();
      srv.legacy?.refreshStudentHome?.();
    } catch {}
  }
  srv.loadProgress = loadProgress;
  srv.visitorsHTML = function () {
    const b = srv.board;
    const num = (n) => (b.loading ? "…" : Number(n ?? 0).toLocaleString("ar-EG"));
    return `<div class="homeStats" aria-label="أرقام المنصة">
      <div class="hStat"><b>${num(b.visitors)}</b><span>👀 زائر للمنصة</span></div>
      <div class="hStat"><b>${num(b.studentsCount)}</b><span>🎓 طالب مسجل</span></div>
      <div class="hStat"><b>${num(b.solvedModels)}</b><span>✅ نموذج اتحل</span></div>
    </div>`;
  };
  srv.latestHTML = function () {
    const rows = srv.board.latest ?? [];
    if (srv.board.loading) return "";
    if (!rows.length) {
      return `<section class="latestTop" aria-label="آخر الأوائل"><h2>🏆 آخر الأوائل</h2>
        <p class="snote2">لسه مفيش نتائج مسجلة، حل نموذج وسجّل اسمك وابقى أول واحد هنا.</p></section>`;
    }
    return `<section class="latestTop" aria-label="آخر الأوائل"><h2>🏆 آخر الأوائل على المنصة</h2>
      ${rows.map((r, i) => `<div class="leaderRow"><span class="rank">${i + 1}</span>
        <span><b>${esc(r.name)}</b>${r.school ? " — " + esc(r.school) : ""}<br>${esc(r.subj)} — النموذج ${ORD[r.model - 1]}</span>
        <span class="pct">${r.pct}%</span></div>`).join("")}
      <button type="button" class="countBtn" onclick="openPanel('panel-leaders')">شوف ترتيب الأوائل كله</button>
      ${(srv.board.subjectTops ?? []).length ? `<h2 style="margin-top:1rem">👑 أفضل طالب في كل مادة</h2>` +
        srv.board.subjectTops.map((t) => `<div class="leaderRow"><span class="rank">👑</span>
          <span><b>${esc(t.name)}</b><br>أفضل طالب في ${esc(t.subjectName)}</span>
          <span class="pct">${t.points} نقطة</span></div>`).join("") : ""}
      </section>`;
  };
  const translateCache = {};
  srv.translateWord = async function (word) {
    const key = String(word).toLowerCase();
    if (translateCache[key]) return translateCache[key];
    try {
      const res = await api.translateWord({ word });
      const text = res.ok ? res.translation : "";
      if (text) translateCache[key] = text;
      return text;
    } catch { return ""; }
  };
  srv.progressOf = function (subjectId, model) {
    return srv.progress[subjectId + "|" + model] ?? null;
  };
  srv.subjectDone = function (subjectId) {
    return Object.keys(srv.progress)
      .filter((k) => k.startsWith(subjectId + "|") && srv.progress[k].complete).length;
  };
  let progressSaveAt = 0;
  function saveProgress(score, subjectId, model, finished) {
    if (!subjectId || !model || !score.total) return;
    const now = Date.now();
    if (!finished && now - progressSaveAt < 3000) return;
    progressSaveAt = now;
    const integrity = srv.legacy?.integrity?.() ?? { durationSec: 0, solutionsOpened: 0 };
    api.saveModelProgress({
      studentToken: LS.get("srvStudentToken") || undefined,
      visitorId, subjectId, model,
      right: score.right, done: score.done, total: score.total, finished,
      durationSec: finished ? integrity.durationSec : 0,
      solutionsOpened: finished ? integrity.solutionsOpened : 0,
    }).then((res) => {
      if (res.ok) {
        const key = subjectId + "|" + model;
        const prev = srv.progress[key] ?? {};
        srv.progress[key] = {
          subjectId, model, right: score.right,
          done: Math.max(score.done, res.complete ? score.total : 0),
          total: score.total, bestPct: res.bestPct,
          attempts: res.attempts, complete: res.complete || !!prev.complete,
        };
        srv.legacy?.refreshProgressMarks?.();
        if (finished && res.rank) {
          if (srv.me) {
            srv.me.points = res.points; srv.me.level = res.level;
            srv.me.levelTitle = res.levelTitle; srv.me.rank = res.rank;
            srv.me.tier = res.tier; srv.me.tierIcon = res.tierIcon;
            srv.me.studentsTotal = res.studentsTotal;
          }
          const panel = $("finishPanel");
          if (panel && !panel.hidden) {
            const note = document.createElement("div");
            note.className = "pointsNote";
            note.textContent = `⭐ نقاطك دلوقتي ${res.points} نقطة — مستوى ${res.level} (${res.levelTitle}) ${res.tierIcon} ${res.tier} — ترتيبك ${res.rank} من ${res.studentsTotal} طالب. كل نموذج تحله بيعلي نقاطك وترتيبك!`
              + (res.penalty ? ` ⚠️ اتخصم ${res.penalty} نقطة لأن الحل كان سريع جدًا أو فتحت الحل قبل الإجابة. بصراحة: كشف الغش هنا محدود وبيعتمد على العلامات الواضحة دي بس.` : "");
            panel.appendChild(note);
          }
          srv.legacy?.refreshStudentHome?.();
          renderAccount();
        }
      }
    }).catch(() => {});
  }

  // ---------- personal state: starred, settings, reminder, last place ----------
  let stateSyncTimer = null;
  srv.syncState = function () {
    const legacyState = srv.legacy?.getState?.() ?? {};
    const state = {
      ...legacyState,
      lang: srv.lang,
      voice: srv.voiceOn,
      lastPlace: srv.lastPlace,
    };
    LS.set("srvState", JSON.stringify(state));
    const tok = LS.get("srvStudentToken");
    if (!tok) return;
    if (stateSyncTimer) clearTimeout(stateSyncTimer);
    stateSyncTimer = setTimeout(() => {
      api.saveStudentState({ token: tok, state: JSON.stringify(state) }).catch(() => {});
    }, 800);
  };
  async function loadState() {
    const tok = LS.get("srvStudentToken");
    if (!tok) return;
    try {
      const res = await api.getStudentState({ token: tok });
      if (!res.ok) return;
      const serverState = JSON.parse(res.state || "{}");
      let localState = {};
      try { localState = JSON.parse(LS.get("srvState", "{}")); } catch {}
      const merged = {
        ...localState, ...serverState,
        starred: { ...(localState.starred ?? {}), ...(serverState.starred ?? {}) },
      };
      if (merged.lang) { srv.lang = merged.lang; LS.set("srvLang", srv.lang); }
      if (typeof merged.voice === "boolean") {
        srv.voiceOn = merged.voice; LS.set("srvVoice", srv.voiceOn ? "1" : "0");
      }
      if (merged.lastPlace) {
        srv.lastPlace = merged.lastPlace;
        LS.set("srvLastPlace", JSON.stringify(merged.lastPlace));
      }
      srv.legacy?.applyState?.(merged);
      srv.legacy?.refreshResume?.();
      applyLang();
      // Push the merged state back so guest work lands on the account.
      srv.syncState();
    } catch {}
  }
  srv.savePlace = function (place) {
    if (!place || !place.label) return;
    srv.lastPlace = { ...place, at: Date.now() };
    LS.set("srvLastPlace", JSON.stringify(srv.lastPlace));
    srv.syncState();
  };
  srv.resumeHTML = function () {
    const p = srv.lastPlace;
    if (!p || !p.label) return "";
    return `<button type="button" class="heroGhost resumeBtn" onclick="srvResume()">↩ كمّل من حيث وقفت: ${esc(p.label)}</button>`;
  };
  window.srvResume = function () {
    const p = srv.lastPlace;
    if (!p) return;
    if (p.kind === "model" && p.subjectId && p.model) srv.legacy?.renderModel(p.subjectId, p.model);
    else if (p.kind === "subject" && p.subjectId) srv.legacy?.renderSubject(p.subjectId);
    else if (p.kind === "panel" && p.panelId) {
      srv.legacy?.renderHome();
      setTimeout(() => window.openPanel?.(p.panelId), 60);
    }
  };

  // ---------- activity log ----------
  async function loadActivity() {
    const tok = LS.get("srvStudentToken");
    if (!tok) { srv.activity = []; return; }
    try {
      const res = await api.getActivity({ token: tok });
      srv.activity = res.ok ? res.items : [];
      renderAccount();
    } catch {}
  }
  srv.loadActivity = loadActivity;
  function activityHTML() {
    if (!srv.activity.length) {
      return '<p class="snote2">لسه مفيش نشاط مسجل، أول ما تحل نموذج أو تدخل تيم هيظهر هنا.</p>';
    }
    const icons = { login: "🔑", register: "🎉", model: "✅", result: "🏆", team: "🛡", phone: "📱", backup: "💾", penalty: "⚠️", challenge: "🎯", friend: "👫", avatar: "📷", room: "👥" };
    return srv.activity.slice(0, 15).map((a) =>
      `<div class="leaderRow"><span class="rank">${icons[a.kind] ?? "•"}</span>
       <span>${esc(a.detail)}<br><small>${new Date(a.at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" })}</small></span></div>`).join("");
  }

  srv.explainMistake = async function (args) {
    try {
      const res = await api.explainMistake(args);
      return res.ok ? res.explanation : "";
    } catch { return ""; }
  };
  srv.claimChallenge = async function (box) {
    const tok = LS.get("srvStudentToken");
    const fb = box?.querySelector(".feedback");
    if (!tok) {
      srv.openLogin("إجابتك صح يا بطل! 🎯 سجّل دخول أو اعمل حساب عشان تاخد 50 نقطة مضاعفة على تحدي اليوم، ونقاطك وتقدمك يتحفظوا على حسابك.",
        { kind: "pendingChallenge" });
      return;
    }
    try {
      const res = await api.claimDailyChallenge({ token: tok });
      if (fb && res.message) fb.textContent += " " + res.message;
      if (srv.me && res.points) {
        srv.me.points = res.points; srv.me.rank = res.rank;
        srv.me.studentsTotal = res.studentsTotal;
        srv.legacy?.refreshStudentHome?.();
        renderAccount();
      }
    } catch {}
  };

  // ---------- friends & direct messages ----------
  async function loadFriends() {
    const tok = LS.get("srvStudentToken");
    if (!tok) { srv.friends = { friends: [], incoming: [], outgoing: [] }; return; }
    try {
      const res = await api.listFriends({ token: tok });
      if (res.ok) srv.friends = res;
      renderAccount();
    } catch {}
  }
  srv.loadFriends = loadFriends;
  srv.suggestedModel = function () {
    const subs = subjects();
    if (!subs.length) return null;
    // Weakest started subject first, else first subject with unsolved models.
    let best = null;
    subs.forEach((sub) => {
      const rows = Object.values(srv.progress)
        .filter((r) => r.subjectId === sub.id && r.complete);
      const avg = rows.length
        ? rows.reduce((a, r) => a + r.bestPct, 0) / rows.length : null;
      for (let m = 1; m <= sub.count; m++) {
        const pr = srv.progress[sub.id + "|" + m];
        if (!pr?.complete) {
          const cand = { subjectId: sub.id, subjectName: sub.name, model: m, avg };
          if (!best) best = cand;
          else if (cand.avg !== null && (best.avg === null || cand.avg < best.avg)) best = cand;
          break;
        }
      }
    });
    return best;
  };
  // Top of the home page: the student's photo + name, with the username
  // under the name (friends add him by it). Logged out: a login button
  // sits in its place.
  srv.profileTopHTML = function () {
    if (!srv.me) {
      return `<section class="profileTop" aria-label="تسجيل الدخول">
        <button type="button" class="toolBtn profileTopLogin" onclick="srvOpenLogin()">🔐 تسجيل الدخول</button>
        <button type="button" class="toolBtn profileTopRegister" onclick="srvOpenLogin()">اعمل حساب جديد</button>
      </section>`;
    }
    const me = srv.me;
    return `<section class="profileTop" aria-label="حسابك">
      ${avatarHTML(me.avatarUrl, me.name, "big")}
      <div class="profileTopTxt">
        <b class="profileTopName">${esc(me.name)}</b>
        ${me.username ? `<span class="profileTopUser" dir="ltr">@${esc(me.username)}</span>
        <small>ده اليوزر بتاعك، صحابك يضيفوك صديق بيه من «حسابك وأصحابك»</small>` : `<small>مستوى ${me.level} — ${esc(me.levelTitle)}</small>`}
      </div>
      ${me.username ? `<button type="button" class="miniBtn" onclick="srvCopyUsername(this)">نسخ اليوزر</button>` : ""}
      <button type="button" class="miniBtn" onclick="openPanel('panel-account')">حسابك</button>
    </section>`;
  };
  window.srvCopyUsername = async function (btn) {
    const username = srv.me?.username ?? "";
    if (!username) return;
    try {
      await navigator.clipboard.writeText("@" + username);
      if (btn) { btn.textContent = "اتنسخ ✓"; setTimeout(() => { btn.textContent = "نسخ اليوزر"; }, 2000); }
    } catch {
      if (btn) btn.textContent = "@" + username;
    }
  };
  srv.studentHomeHTML = function () {
    const sug = srv.suggestedModel();
    const sugBtn = sug
      ? `<button type="button" class="toolBtn" onclick="srvOpenSuggested()">🎯 نموذج مقترح ليك: ${esc(sug.subjectName)} — النموذج ${ORD[sug.model - 1]}</button>`
      : "";
    if (!srv.me) {
      return `<section class="studentHome" aria-label="حسابك على الرئيسية">
        <h2>🎓 خلي تقدمك يتحفظ</h2>
        <p class="snote2">اعمل حساب عشان نقاطك وترتيبك وتيمك وآخر مكان وقفت عنده يفضلوا محفوظين على السيرفر ويرجعوا لك كل مرة.</p>
        <div class="toolGrid">${sugBtn}
        <button type="button" class="toolBtn" onclick="srvOpenLogin()">🔐 اعمل حسابك أو سجّل دخول</button></div></section>`;
    }
    const me = srv.me;
    const team = (me.teams ?? [])[0];
    return `<section class="studentHome" aria-label="حسابك على الرئيسية">
      <div class="profileHead" style="margin:0 0 .6rem">
        ${avatarHTML(me.avatarUrl, me.name, "big")}
        <div class="levelBox">
          <b>أهلاً يا ${esc(me.name)}${me.username ? ` <span dir="ltr">@${esc(me.username)}</span>` : ""} — مستوى ${me.level} (${esc(me.levelTitle)}) ${esc(me.tierIcon ?? "🥉")} ${esc(me.tier ?? "برونزي")}</b>
          <span>⭐ نقاطك: <b>${me.points}</b> — 🏅 ترتيبك: <b>${me.rank}</b> من ${me.studentsTotal} طالب مسجل</span>
          <div class="progBar"><i style="width:${me.levelProgressPct}%"></i></div>
          <small>كل نموذج تحله بياخد نقاط على قد درجتك وبيعلي ترتيبك. فاضل ${me.pointsToNext} نقطة على المستوى اللي بعده.</small>
        </div>
      </div>
      <div class="toolGrid">
        ${srv.lastPlace?.label ? `<button type="button" class="toolBtn" onclick="srvResume()">↩ أكمل من حيث وقفت: ${esc(srv.lastPlace.label)}</button>` : ""}
        ${sugBtn}
        ${team
          ? `<button type="button" class="toolBtn" onclick="srvOpenTeamByCode('${esc(team.code)}',${team.memberId})">${teamIcon(team.logoEmoji)} تيمك: ${esc(team.name)}${team.isAdmin ? " (انت الأدمن 👑)" : ""}</button>`
          : `<button type="button" class="toolBtn" onclick="openPanel('panel-team')">🛡 اعمل تيم أو انضم لتيم</button>`}
        <button type="button" class="toolBtn" onclick="openPanel('panel-account')">👤 حسابك وأصحابك ورسايلك</button>
      </div></section>`;
  };
  window.srvOpenSuggested = function () {
    const sug = srv.suggestedModel();
    if (sug) srv.legacy?.renderModel(sug.subjectId, sug.model);
  };
  function refreshStudentHome() { srv.legacy?.refreshStudentHome?.(); }
  function avatarHTML(url, name, cls) {
    if (url) return `<img class="avatarImg ${cls ?? ""}" src="${esc(url)}" alt="صورة ${esc(name)}">`;
    return `<span class="avatarImg avatarLetter ${cls ?? ""}" aria-hidden="true">${esc(String(name ?? "؟").trim().charAt(0) || "؟")}</span>`;
  }
  function friendRow(f, actions) {
    return `<div class="leaderRow">${avatarHTML(f.avatarUrl, f.name)}
      <span><b>${esc(f.name)}</b>${f.username ? ` <span dir="ltr">@${esc(f.username)}</span>` : ""}${f.unread ? ` <span class="unreadBadge">${f.unread} رسالة جديدة</span>` : ""}
      <br>${esc(f.tierIcon ?? "")} ${esc(f.tier ?? "")} — مستوى ${f.level} ${esc(f.levelTitle)} — ${f.points} نقطة${f.school ? " — " + esc(f.school) : ""}</span>
      ${actions}</div>`;
  }
  function friendsHTML() {
    const fr = srv.friends;
    let h = "";
    if (fr.incoming.length) {
      h += `<h3 class="miniHead">طلبات صداقة جايالك (${fr.incoming.length})</h3>` +
        fr.incoming.map((f) => friendRow(f,
          `<button type="button" class="miniBtn" onclick="srvRespondFriend(${f.friendshipId},true)">اقبل</button>
           <button type="button" class="miniBtn danger" onclick="srvRespondFriend(${f.friendshipId},false)">ارفض</button>`)).join("");
    }
    h += `<h3 class="miniHead">أصحابك (${fr.friends.length})</h3>`;
    h += fr.friends.length
      ? fr.friends.map((f) => friendRow(f,
          `<button type="button" class="miniBtn" onclick="srvOpenChat(${f.id})">💬 رسايل</button>
           <button type="button" class="miniBtn danger" onclick="srvRespondFriend(${f.friendshipId},false)">شيل من الأصحاب</button>`)).join("")
      : '<p class="snote2">لسه معندكش أصحاب هنا، دوّر على صحابك بالاسم أو اليوزر أو رقم الهاتف وابعت لهم طلب صداقة.</p>';
    if (fr.outgoing.length) {
      h += `<h3 class="miniHead">طلبات بعتها ومستني الرد (${fr.outgoing.length})</h3>` +
        fr.outgoing.map((f) => friendRow(f, '<span class="pct">مستني</span>')).join("");
    }
    return h;
  }
  window.srvSearchStudents = async function () {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    const q = val("friendSearch");
    const out = $("friendResults");
    if (!out) return;
    if (q.length < 2) { out.innerHTML = '<p class="snote2">اكتب حرفين على الأقل من اسم صاحبك أو اليوزر بتاعه، أو رقم هاتفه كامل.</p>'; return; }
    out.innerHTML = '<p class="snote2">بندوّر...</p>';
    try {
      const res = await api.searchStudents({ token: LS.get("srvStudentToken"), query: q });
      if (!res.ok || !res.students.length) {
        out.innerHTML = '<p class="snote2">ملقيناش طالب بالاسم أو اليوزر أو الرقم ده، اتأكد إنه عامل حساب على المنصة.</p>';
        return;
      }
      out.innerHTML = res.students.map((st) => friendRow(st,
        st.relation === "friend" ? `<button type="button" class="miniBtn" onclick="srvOpenChat(${st.id})">💬 رسايل</button>`
        : st.relation === "pending_out" ? '<span class="pct">طلبك مبعوت</span>'
        : st.relation === "pending_in" ? '<span class="pct">بعت لك طلب، اقبله من فوق</span>'
        : `<button type="button" class="miniBtn" onclick="srvAddFriend(${st.id})">➕ ابعت طلب صداقة</button>`)).join("");
    } catch { out.innerHTML = '<p class="snote2">معرفناش ندوّر دلوقتي، حاول تاني.</p>'; }
  };
  window.srvAddFriend = async function (studentId) {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    try {
      const res = await api.sendFriendRequest({ token: LS.get("srvStudentToken"), studentId });
      const msg = $("friendMsg");
      if (msg) msg.textContent = res.message;
      await loadFriends();
      window.srvSearchStudents();
    } catch {}
  };
  window.srvRespondFriend = async function (friendshipId, accept) {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    try {
      const res = await api.respondFriendRequest({
        token: LS.get("srvStudentToken"), friendshipId, accept,
      });
      const msg = $("friendMsg");
      if (msg) msg.textContent = res.message;
      await loadFriends();
    } catch {}
  };
  window.srvOpenChat = function (friendId) {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    const friend = srv.friends.friends.find((f) => f.id === friendId);
    setView(`<button class="back" onclick="srvGoHome()">→ الرئيسية</button>
      <h1>💬 رسايلك مع ${esc(friend?.name ?? "صاحبك")}</h1>
      <section class="toolCard"><div id="dmView"><p class="sub">بنحمّل الرسايل...</p></div>
      <div class="srvRow">
        <input id="dmInput" class="srvInput" type="text" placeholder="اكتب رسالة لصاحبك" aria-label="رسالتك" maxlength="500" onkeydown="if(event.key==='Enter')srvSendDM(${friendId})">
        <button type="button" class="toolBtn" onclick="srvSendDM(${friendId})">ابعت</button>
      </div>
      <p class="srvMsg" id="dmMsg" aria-live="polite"></p></section>`);
    const refresh = async () => {
      try {
        const res = await api.getConversation({
          token: LS.get("srvStudentToken"), friendId,
        });
        const el = $("dmView");
        if (!el) return;
        if (!res.ok) { el.innerHTML = '<p class="sub">المحادثة دي مش متاحة، الرسائل بين الأصحاب بس.</p>'; return; }
        el.innerHTML = res.messages.length
          ? `<div class="chatBox" id="chatBox">${res.messages.map((m) =>
              `<div class="chatMsg${m.mine ? " mine" : ""}"><b>${m.mine ? "انت" : esc(res.friendName)}:</b> ${esc(m.text)}
               <br><small>${new Date(m.at).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" })}</small></div>`).join("")}</div>`
          : '<div class="chatBox"><div class="chatEmpty">لسه مفيش رسايل بينكم، ابعت أول رسالة!</div></div>';
        scrollChat();
      } catch {}
    };
    refresh();
    every(refresh, 4000);
  };
  window.srvSendDM = async function (friendId) {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    const text = val("dmInput");
    if (!text) return;
    const input = $("dmInput");
    if (input) input.value = "";
    try {
      const res = await api.sendDirectMessage({
        token: LS.get("srvStudentToken"), toStudentId: friendId, text,
      });
      if (!res.ok) { const msg = $("dmMsg"); if (msg) msg.textContent = res.message; }
    } catch {}
  };
  window.srvUploadAvatar = function () {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    const file = $("avatarFile")?.files?.[0];
    const msg = $("avatarMsg");
    if (!file) { if (msg) msg.textContent = "اختار صورتك الأول."; return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = String(reader.result).split(",")[1] ?? "";
        const res = await api.uploadAvatar({
          token: LS.get("srvStudentToken"),
          imageBase64: base64, imageMime: file.type || "image/png",
        });
        if (msg) msg.textContent = res.message;
        if (res.ok && srv.me) { srv.me.avatarUrl = res.avatarUrl; renderAccount(); }
      } catch { if (msg) msg.textContent = "معرفناش نرفع الصورة، جرّب صورة أصغر."; }
    };
    reader.readAsDataURL(file);
  };

  // ---------- account backup ----------
  window.srvExportBackup = async function () {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    const msg = $("backupMsg");
    const tok = LS.get("srvStudentToken");
    if (!tok) return;
    if (msg) msg.textContent = "بنجهز النسخة الاحتياطية...";
    try {
      const res = await api.exportAccount({ token: tok });
      if (!res.ok) { if (msg) msg.textContent = "معرفناش نعمل النسخة، سجّل دخول وحاول تاني."; return; }
      const blob = new Blob([res.backup], { type: "application/json;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "tariq-alnajah-backup.json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      if (msg) msg.textContent = "نزلت النسخة الاحتياطية، احفظها عندك ولو حصل حاجة لحسابك تقدر تسترجعها من هنا.";
      loadActivity();
    } catch { if (msg) msg.textContent = "معرفناش نعمل النسخة دلوقتي، حاول تاني."; }
  };
  window.srvImportBackup = function () {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    const file = $("backupFile")?.files?.[0];
    const msg = $("backupMsg");
    const tok = LS.get("srvStudentToken");
    if (!file || !tok) { if (msg) msg.textContent = "اختار ملف النسخة الاحتياطية الأول."; return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api.importAccount({ token: tok, backup: String(reader.result ?? "") });
        if (msg) msg.textContent = res.message;
        if (res.ok) { await loadState(); loadProgress(); loadActivity(); }
      } catch { if (msg) msg.textContent = "معرفناش نسترجع النسخة، اتأكد إن الملف هو اللي نزلته من هنا."; }
    };
    reader.readAsText(file);
  };

  // ---------- leave team ----------
  window.srvLeaveTeam = async function (code, memberId) {
    const targetCode = code || srv.team?.code;
    const targetMember = memberId || srv.team?.memberId;
    if (!targetCode || !targetMember) return;
    if (srv._confirmLeave !== targetCode) {
      srv._confirmLeave = targetCode;
      const msg = $("teamMsg") || $("capMsg") || $("accMsg");
      if (msg) msg.textContent = "متأكد إنك عايز تخرج من التيم؟ دوس «اخرج من التيم» مرة كمان للتأكيد.";
      const btn = document.querySelector(`[data-leave="${targetCode}"]`);
      if (btn) btn.textContent = "متأكد؟ اخرج من التيم";
      return;
    }
    srv._confirmLeave = "";
    try {
      const res = await api.leaveTeam({ code: targetCode, memberId: targetMember });
      if (res.ok && srv.team?.code === targetCode) {
        srv.team = null; LS.del("srvTeam");
      }
      await srv.refreshBoard();
      if (srv.me) await loadMe();
      renderTeamCard();
      goHome();
      setTimeout(() => {
        const el = $("teamMsg");
        if (el) el.textContent = res.message;
      }, 80);
    } catch {}
  };
  window.srvOpenTeamByCode = function (code, memberId) {
    if (!srv.requireLogin("التيمات لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك للتيمات على طول وتفضل في تيمك على أي جهاز.", { kind: "panel", panelId: "panel-team" })) return;
    srv.team = { code, memberId, name: srv.studentName() };
    LS.set("srvTeam", JSON.stringify(srv.team));
    openTeamView();
  };

  srv.studentName = () => srv.me?.name ?? LS.get("srvName");
  srv.studentSchool = () => srv.me?.school ?? LS.get("srvSchool");
  srv.studentGovernorate = () => srv.me?.governorate ?? LS.get("srvGovernorate");

  srv.submitResult = async function (args) {
    LS.set("srvName", args.name);
    if (args.school) LS.set("srvSchool", args.school);
    const res = await api.submitResult({
      name: args.name, school: args.school ?? "",
      governorate: args.governorate ?? srv.me?.governorate ?? LS.get("srvGovernorate"),
      subjectId: args.subjectId, model: args.model,
      right: args.right, done: args.done, total: args.total,
      studentToken: LS.get("srvStudentToken") || undefined,
      teamCode: srv.team?.code || undefined,
    });
    await srv.refreshBoard();
    if (srv.me) loadMe();
    return res;
  };

  srv.askAI = async function () {
    const out = $("askResults");
    const q = val("askInput");
    if (!out) return;
    if (!q) { out.innerHTML = '<p class="snote2">اكتب سؤالك الأول عشان المساعد الذكي يجاوبك.</p>'; return; }
    out.innerHTML = '<p class="snote2">المساعد الذكي بيفكر...</p>';
    try {
      const res = await api.askAssistantAI({ question: q });
      out.innerHTML = `<div class="starItem"><div class="starGo" style="cursor:default"><b>🤖 المساعد الذكي:</b><br>${esc(res.answer).replace(/\n/g, "<br>")}</div></div>`;
    } catch {
      out.innerHTML = '<p class="snote2">المساعد الذكي مش متاح دلوقتي، جرّب زرار «اسأل» العادي.</p>';
    }
    applyLang();
  };

  // ---------- notifications ----------
  srv.notify = function (title, body) {
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, { body });
      }
    } catch {}
  };
  window.srvNotifyPerm = async function () {
    const msg = $("notifyMsg");
    if (!("Notification" in window)) {
      if (msg) msg.textContent = "المتصفح ده مش بيدعم إشعارات الموبايل.";
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (msg) msg.textContent = perm === "granted"
        ? "تمام! الإشعارات شغالة، هتوصلك تنبيهات المذاكرة والامتحانات طول ما الموقع مفتوح في المتصفح."
        : "الإذن اترفض، تقدر تفعّله من إعدادات المتصفح لو غيرت رأيك.";
      if (perm === "granted") srv.notify("إشعارات النماذج الاسترشادية شغالة", "هنفكرك بالمذاكرة والامتحانات وانت فاتح الموقع.");
    } catch {
      if (msg) msg.textContent = "معرفناش نطلب إذن الإشعارات من المتصفح ده.";
    }
  };

  // ---------- badges & report ----------
  function badges() {
    const rows = srv.me?.results ?? [];
    const best = rows.reduce((a, r) => Math.max(a, r.pct), 0);
    const defs = [
      ["🌱 أول خطوة", rows.length >= 1, "خلص أول نموذج"],
      ["🔥 5 نماذج", rows.length >= 5, "خلص 5 نماذج"],
      ["💪 10 نماذج", rows.length >= 10, "خلص 10 نماذج"],
      ["🏅 25 نموذج", rows.length >= 25, "خلص 25 نموذج"],
      ["⭐ نجم 90%", best >= 90, "هات 90% أو أكتر في نموذج"],
      ["👑 العلامة الكاملة", best >= 100, "هات 100% في نموذج"],
      ["📅 سلسلة 3 أيام", (srv.streakDays || 0) >= 3, "ذاكر 3 أيام ورا بعض"],
      ["🗓 سلسلة أسبوع", (srv.streakDays || 0) >= 7, "ذاكر 7 أيام ورا بعض"],
      ["👥 عضو تيم", !!srv.team, "انضم لتيم أو اعمل تيم"],
    ];
    return defs.map(([label, got, hint]) =>
      `<span class="badgeChip${got ? "" : " locked"}" title="${esc(hint)}">${label}${got ? "" : " 🔒"}</span>`).join("");
  }

  window.srvReport = function () {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    const me = srv.me;
    if (!me) return;
    const rows = me.results;
    const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.pct, 0) / rows.length) : 0;
    const bySubj = {};
    rows.forEach((r) => {
      bySubj[r.subj] = bySubj[r.subj] ?? { n: 0, sum: 0 };
      bySubj[r.subj].n++; bySubj[r.subj].sum += r.pct;
    });
    const subjRows = Object.entries(bySubj).map(([name, v]) =>
      `<tr><td>${esc(name)}</td><td>${v.n}</td><td>${Math.round(v.sum / v.n)}%</td></tr>`).join("");
    const resultRows = rows.slice(0, 50).map((r) =>
      `<tr><td>${esc(r.subj)}</td><td>النموذج ${ORD[r.model - 1]}</td><td>${r.right} من ${r.total}</td><td>${r.pct}%</td><td>${new Date(r.at).toLocaleDateString("ar-EG")}</td></tr>`).join("");
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير مستوى ${esc(me.name)}</title>
<style>body{font-family:Tahoma,Arial,sans-serif;background:#eaf1fd;margin:0;padding:2rem;color:#10233f}.rep{background:#fff;border:4px solid #0a1f44;border-radius:24px;max-width:820px;margin:auto;padding:2.5rem 2rem}h1{color:#0a1f44;text-align:center}table{width:100%;border-collapse:collapse;margin:1rem 0}td,th{border:1.5px solid #c9d8f2;padding:.55rem .7rem;text-align:start}th{background:#12306b;color:#fff}button{font:inherit;font-weight:900;background:#0a1f44;color:#fff;border:none;border-radius:999px;padding:.7rem 2rem;cursor:pointer}@media print{button{display:none}body{background:#fff}}</style></head><body>
<div class="rep"><h1>📊 تقرير مستوى الطالب</h1><p style="text-align:center">موقع النماذج الاسترشادية — الصف الثالث الإعدادي</p>
<p><b>الاسم:</b> ${esc(me.name)}${me.school ? `<br><b>المدرسة:</b> ${esc(me.school)}` : ""}<br>
<b>نماذج مخلصة:</b> ${rows.length} — <b>متوسط الدرجات:</b> ${avg}% — <b>سلسلة المذاكرة:</b> ${srv.streakDays} يوم</p>
<h2>مستواك في كل مادة</h2><table><tr><th>المادة</th><th>نماذج</th><th>المتوسط</th></tr>${subjRows || '<tr><td colspan="3">لسه مفيش نتائج</td></tr>'}</table>
<h2>آخر النتائج</h2><table><tr><th>المادة</th><th>النموذج</th><th>الدرجة</th><th>النسبة</th><th>التاريخ</th></tr>${resultRows}</table>
<p style="text-align:center"><b>عبدالعزيز</b> — صاحب الموقع</p>
<p style="text-align:center"><button onclick="window.print()">اطبع أو احفظ PDF</button></p></div></body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "report-" + me.name + ".html";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ---------- home sections ----------
  srv.homeHTML = function () {
    const back = `<button class="back panelBack" type="button" onclick="closePanel()">→ كل التابات</button>`;
    const panel = (id: string, inner: string) =>
      `<div class="tabPanel" id="panel-${id}" hidden>${back}${inner}</div>`;
    return panel("account", `<div id="accountWrap"></div>`)
      + panel("room", `<div id="roomWrap"></div>`)
      + panel("team", `<div id="teamWrap"></div><div id="schoolsWrap"></div>`)
      + panel("monthly", `<div id="monthlyWrap"></div>`)
      + panel("teacher", `<div id="teacherWrap"></div>`)
      + panel("tiktok", `<div id="tiktokWrap"></div>`)
      + panel("news", `<div id="newsWrap"></div>`)
      + panel("lessons", `<div id="lessonsWrap"></div>`)
      + panel("bank", `<div id="bankWrap"></div>`)
      + panel("prizes", `<div id="prizesWrap"></div>`)
      + panel("tips", `<div id="tipsWrap"></div>`)
      + panel("night", `<div id="nightWrap"></div>`)
      + panel("gov", `<div id="govWrap"></div>`);
  };

  function renderAccount() {
    const wrap = $("accountWrap");
    if (!wrap) return;
    if (srv.me) {
      const rows = srv.me.results;
      const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.pct, 0) / rows.length) : 0;
      const solvedCount = Object.values(srv.progress).filter((r) => r.complete).length;
      const myTeams = srv.me.teams ?? [];
      wrap.innerHTML = `<section class="toolCard" aria-label="حساب الطالب"><h2>👤 حسابك يا ${esc(srv.me.name)}${srv.me.username ? ` <span dir="ltr">@${esc(srv.me.username)}</span>` : ""}</h2>
        <p class="snote2">${srv.me.school ? esc(srv.me.school) + " — " : ""}سجلت ${rows.length} نتيجة بمتوسط ${avg}%، وحليت ${solvedCount} نموذج كامل متعلم عليه ✓، وسلسلة مذاكرتك ${srv.streakDays} يوم. كل حاجة بتعملها بتتحفظ على السيرفر وترجع لك لما تفتح تاني.</p>
        <div class="profileHead">
          ${avatarHTML(srv.me.avatarUrl, srv.me.name, "big")}
          <div class="levelBox">
            <b>مستوى ${srv.me.level} — ${esc(srv.me.levelTitle)} — ${esc(srv.me.tierIcon ?? "🥉")} ${esc(srv.me.tier ?? "برونزي")}</b>
            <span>⭐ ${srv.me.points} نقطة — 🏅 ترتيبك ${srv.me.rank} من ${srv.me.studentsTotal} طالب — فاضل ${srv.me.pointsToNext} نقطة على المستوى اللي بعده</span>
            <div class="progBar"><i style="width:${srv.me.levelProgressPct}%"></i></div>
            <small>كل نموذج تحله بتاخد نقاط على قد أحسن درجة جبتها فيه + 25 نقطة إتمام، وتحدي اليوم نقاطه مضاعفة (50). المستويات: 🥉 برونزي لحد 1000 نقطة، 🥈 فضي من 1000، 🥇 ذهبي من 2500. ولو حليت بسرعة مش طبيعية أو فتحت الحل قبل ما تجاوب هيتخصم منك 25 نقطة — بصراحة كشف الغش محدود وبيعتمد على العلامات الواضحة دي بس.</small>
          </div>
        </div>
        <div class="srvRow">
          <input id="avatarFile" class="srvInput" type="file" accept="image/*" aria-label="صورتك الشخصية">
          <button type="button" class="toolBtn" onclick="srvUploadAvatar()">📷 غيّر صورتك الشخصية</button>
        </div>
        <p class="srvMsg" id="avatarMsg" aria-live="polite"></p>
        <div class="badgeGrid" aria-label="شاراتك ومكافآتك">${badges()}</div>
        ${srv.lastPlace?.label ? `<div class="toolGrid" style="margin-bottom:.6rem"><button type="button" class="toolBtn" onclick="srvResume()">↩ كمّل من حيث وقفت: ${esc(srv.lastPlace.label)}</button></div>` : ""}
        <h2 style="margin-top:.8rem">🛡 تيماتك</h2>
        ${myTeams.length ? myTeams.map((t) => `<div class="leaderRow">
            ${teamLogoSpan(t)}<span><b>${esc(t.name)}</b><br>${t.isAdmin ? "👑 انت أدمن التيم" : "عضو في التيم"} — كود الدعوة <b dir="ltr">${esc(t.code)}</b></span>
            <button type="button" class="miniBtn" onclick="srvOpenTeamByCode('${esc(t.code)}',${t.memberId})">افتح التيم</button>
            <button type="button" class="miniBtn danger" data-leave="${esc(t.code)}" onclick="srvLeaveTeam('${esc(t.code)}',${t.memberId})">اخرج من التيم</button>
          </div>`).join("")
          : '<p class="snote2">لسه مش في تيم، اعمل تيم أو انضم بكود دعوة من تاب «التيمات والدوري» و هتفضل فيه على طول.</p>'}
        <h2 style="margin-top:1rem">📱 رقم الموبايل لتسجيل الدخول</h2>
        <p class="snote2">${srv.me.phone ? `رقمك المسجل: <b dir="ltr">${esc(srv.me.phone)}</b> — تقدر تسجّل دخول بيه وكلمة السر.` : "اربط رقم موبايلك بحسابك عشان تسجّل دخول بيه بدل الاسم."}
        بصراحة: مفيش رسالة تأكيد SMS هنا، الرقم وسيلة دخول بس وكلمة السر هي اللي بتحمي حسابك، فاكتبه صح.</p>
        <div class="srvRow">
          <input id="accPhone" class="srvInput" type="tel" inputmode="tel" placeholder="رقم موبايلك 01xxxxxxxxx" aria-label="رقم موبايلك" maxlength="15" dir="ltr" value="${esc(srv.me.phone ?? "")}">
          <button type="button" class="toolBtn" onclick="srvSetPhone()">اربط الرقم</button>
        </div>
        <p class="srvMsg" id="phoneMsg" aria-live="polite"></p>
        <h2 style="margin-top:1rem">💾 نسخة احتياطية للحساب</h2>
        <p class="snote2">نزّل نسخة من حسابك كله (نتائجك وتقدمك وعلاماتك وتيماتك ونشاطك) واحفظها عندك، وتقدر تسترجعها في أي وقت.</p>
        <div class="toolGrid">
          <button type="button" class="toolBtn" onclick="srvExportBackup()">⬇ نزّل نسخة احتياطية</button>
        </div>
        <div class="srvRow" style="margin-top:.55rem">
          <input id="backupFile" class="srvInput" type="file" accept="application/json,.json" aria-label="ملف النسخة الاحتياطية">
          <button type="button" class="toolBtn" onclick="srvImportBackup()">استرجع النسخة</button>
        </div>
        <p class="srvMsg" id="backupMsg" aria-live="polite"></p>
        <h2 style="margin-top:1rem">👫 أصحابك ورسايلك</h2>
        <div class="srvRow">
          <input id="friendSearch" class="srvInput" type="text" placeholder="دوّر على صاحبك بالاسم أو اليوزر أو رقم الهاتف" aria-label="دوّر على صاحبك" maxlength="40" onkeydown="if(event.key==='Enter')srvSearchStudents()">
          <button type="button" class="toolBtn" onclick="srvSearchStudents()">🔎 دوّر</button>
        </div>
        <div id="friendResults"></div>
        <p class="srvMsg" id="friendMsg" aria-live="polite"></p>
        ${friendsHTML()}
        <h2 style="margin-top:1rem">⚠️ سجل خصومات النقاط</h2>
        ${(() => {
          const pens = srv.activity.filter((a) => a.kind === "penalty");
          return pens.length
            ? pens.map((a) => `<div class="leaderRow"><span class="rank">⚠️</span>
                <span>${esc(a.detail)}<br><small>${new Date(a.at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" })}</small></span>
                <span class="pct">-25 نقطة</span></div>`).join("")
            : '<p class="snote2">مفيش أي خصومات عليك، عاش يا بطل! الخصم بيحصل حتى لو علامة غش واحدة بعد التحذير: محاولة فتح الحل قبل الإجابة أو الحل بسرعة مش طبيعية. بصراحة: كشف الغش محدود ومش بيقدر يشوف اللي بره الموقع.</p>';
        })()}
        <h2 style="margin-top:1rem">🧾 سجل نشاطك</h2>
        ${activityHTML()}
        <div class="toolGrid" style="margin-top:1rem">
          <button type="button" class="toolBtn" onclick="srvReport()">📊 تقرير مستواك PDF</button>
          <button type="button" class="toolBtn" onclick="srvLogout()">تسجيل خروج</button>
        </div></section>`;
    } else {
      wrap.innerHTML = `<section class="toolCard" aria-label="حساب الطالب"><h2>👤 حساب لكل طالب</h2>
        <p class="snote2">اعمل حساب عشان كل حاجة بتعملها تتحفظ على السيرفر وترجع لك كل مرة تدخل، حتى لو غيرت الموبايل: نماذجك اللي حليتها بعلامة ✓، تيمك، أسئلتك الصعبة، وآخر مكان وقفت عنده.</p>
        ${authFormsHTML()}</section>`;
    }
    applyLang();
    mountGoogleButton();
  }

  async function regPhotoBase64(file) {
    // Shrink the photo on the device (max 512px JPEG) so phone photos
    // upload fast; fall back to the original bytes when small enough.
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      return dataUrl.split(",")[1] ?? "";
    } catch {
      if (file.size > 2400000) return "";
      return await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => resolve("");
        reader.readAsDataURL(file);
      });
    }
  }
  window.srvRegister = async function () {
    const msg = $("accMsg");
    const name = val("regName");
    const username = val("regUsername").toLowerCase().replace(/^@+/, "");
    const phone = val("regPhone");
    const school = val("accSchool");
    const password = val("regPass");
    const photoFile = $("regPhoto")?.files?.[0];
    if (!name) { if (msg) msg.textContent = "اكتب اسمك الكامل الأول."; $("regName")?.focus(); return; }
    if (!/^[a-z0-9._-]{3,24}$/.test(username)) { if (msg) msg.textContent = "اليوزر مطلوب: من 3 لـ 24 حرف إنجليزي صغير أو رقم أو نقطة أو شرطة، من غير مسافات (مثال: ahmed.2027)."; $("regUsername")?.focus(); return; }
    if (!phone) { if (msg) msg.textContent = "رقم الهاتف مطلوب، اكتبه 11 رقم بيبدأ بـ 01."; $("regPhone")?.focus(); return; }
    if (!photoFile && !srv._googleTicket) { if (msg) msg.textContent = "الصورة الشخصية مطلوبة: اختار صورتك من جهازك عشان حسابك يتعمل."; $("regPhoto")?.focus(); return; }
    if (password.length < 4) { if (msg) msg.textContent = "اكتب كلمة سر 4 حروف على الأقل."; $("regPass")?.focus(); return; }
    if (msg) msg.textContent = "بنعمل حسابك...";
    try {
      const imageBase64 = photoFile ? await regPhotoBase64(photoFile) : "";
      if (photoFile && !imageBase64) { if (msg) msg.textContent = "الصورة دي معرفناش نقراها، اختار صورة JPG أو PNG أصغر."; return; }
      const governorate = val("accGov");
      const res = await api.registerStudent({
        name, username, school, governorate, phone, password,
        imageBase64, googleTicket: srv._googleTicket || "",
      });
      if (res.ok) {
        srv._googleTicket = "";
        LS.set("srvStudentToken", res.token); LS.set("srvName", name);
        LS.set("srvUsername", username);
        if (school) LS.set("srvSchool", school);
        if (governorate) LS.set("srvGovernorate", governorate);
        await loadMe(); await afterAuth();
      } else if (msg) msg.textContent = res.message;
    } catch { if (msg) msg.textContent = "معرفناش نعمل الحساب دلوقتي، حاول تاني."; }
  };
  window.srvLogin = async function () {
    const msg = $("accMsg");
    const name = val("accName"), password = val("accPass");
    if (!name || !password) { if (msg) msg.textContent = "اكتب اليوزر أو رقم الهاتف وكلمة السر."; return; }
    try {
      const res = await api.loginStudent({ name, password });
      if (res.ok) { LS.set("srvStudentToken", res.token); await loadMe(); await afterAuth(); }
      else if (msg) msg.textContent = res.message;
    } catch { if (msg) msg.textContent = "معرفناش نسجّل دخول دلوقتي، حاول تاني."; }
  };
  window.srvSetPhone = async function () {
    if (!srv.requireLogin("الحاجة دي لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول.", { kind: "panel", panelId: "panel-account" })) return;
    const msg = $("phoneMsg");
    const phone = val("accPhone");
    if (!phone) { if (msg) msg.textContent = "اكتب رقم موبايلك الأول."; return; }
    try {
      const res = await api.setPhone({ token: LS.get("srvStudentToken"), phone });
      if (msg) msg.textContent = res.message;
      if (res.ok && srv.me) { srv.me.phone = res.phone; loadActivity(); }
    } catch { if (msg) msg.textContent = "معرفناش نربط الرقم دلوقتي، حاول تاني."; }
  };
  window.srvLogout = function () {
    LS.del("srvStudentToken");
    LS.del("srvAfterLogin");
    srv._afterLogin = null;
    srv.me = null; srv.streakDays = 0; srv.studiedToday = false;
    goHome();
  };

  // ---------- rooms ----------
  function renderRoomCard() {
    const wrap = $("roomWrap");
    if (!wrap) return;
    wrap.innerHTML = `<section class="toolCard" aria-label="غرفة مذاكرة جماعية"><h2>👥 غرفة مذاكرة جماعية وبث مباشر</h2>
      <p class="snote2">اعمل غرفة واختار المادة والنموذج، وابعت الكود لصحابك يدخلوا يحلوا نفس النموذج وتشوفوا تقدم ونتائج بعض وتتكلموا في الشات.</p>
      <div class="srvForm">
        <div class="srvRow">
          <input id="roomHost" class="srvInput" type="text" placeholder="اسمك" aria-label="اسمك" maxlength="40" value="${esc(srv.studentName())}">
          <input id="roomName" class="srvInput" type="text" placeholder="اسم الغرفة (مثال: أوائل الرياضيات)" aria-label="اسم الغرفة" maxlength="60">
        </div>
        <div class="srvRow">
          <select id="roomSubject" class="srvInput" aria-label="مادة الغرفة">${subjectOptions()}</select>
          <select id="roomModel" class="srvInput" aria-label="نموذج الغرفة">${modelOptions()}</select>
        </div>
        <button type="button" class="toolBtn" onclick="srvCreateRoom()">اعمل غرفة مذاكرة</button>
        <div class="srvRow">
          <input id="roomJoinCode" class="srvInput" type="text" placeholder="كود غرفة صاحبك" aria-label="كود الغرفة" maxlength="12" dir="ltr">
          <button type="button" class="toolBtn" onclick="srvJoinRoom()">ادخل الغرفة بالكود</button>
        </div>
        ${srv.room ? `<button type="button" class="toolBtn" onclick="srvOpenRoom()">ارجع لغرفتك (${esc(srv.room.code)})</button>` : ""}
        <div class="srvRow">
          <input id="liveJoinCode" class="srvInput" type="text" placeholder="كود البث المباشر أو المباراة" aria-label="كود البث المباشر" maxlength="12" dir="ltr">
          <button type="button" class="toolBtn" onclick="srvJoinLive()">ادخل البث / المباراة</button>
        </div>
        <p class="srvMsg" id="roomMsg" aria-live="polite"></p>
      </div></section>`;
    applyLang();
  }

  window.srvCreateRoom = async function () {
    if (!srv.requireLogin("غرف المذاكرة لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لغرف المذاكرة على طول.", { kind: "panel", panelId: "panel-room" })) return;
    const msg = $("roomMsg");
    const hostName = val("roomHost") || srv.studentName();
    const roomName = val("roomName");
    if (!hostName || !roomName) { if (msg) msg.textContent = "اكتب اسمك واسم الغرفة الأول."; return; }
    try {
      const res = await api.createRoom({
        hostName, roomName,
        subjectId: val("roomSubject"), model: Number(val("roomModel")) || 1,
        studentToken: LS.get("srvStudentToken") || undefined,
      });
      srv.room = { code: res.code, memberId: res.memberId, name: hostName, subjectId: val("roomSubject"), model: Number(val("roomModel")) || 1 };
      LS.set("srvRoom", JSON.stringify(srv.room));
      LS.set("srvName", hostName);
      openRoomView();
    } catch { if (msg) msg.textContent = "معرفناش نعمل الغرفة دلوقتي، حاول تاني."; }
  };

  window.srvJoinRoom = async function () {
    if (!srv.requireLogin("غرف المذاكرة لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لغرف المذاكرة على طول.", { kind: "panel", panelId: "panel-room" })) return;
    const msg = $("roomMsg");
    const code = val("roomJoinCode").toUpperCase();
    const name = val("roomHost") || srv.studentName();
    if (!code || !name) { if (msg) msg.textContent = "اكتب اسمك وكود الغرفة."; return; }
    try {
      const res = await api.joinRoom({ code, name, studentToken: LS.get("srvStudentToken") || undefined });
      if (!res.ok) { if (msg) msg.textContent = res.message; return; }
      srv.room = { code, memberId: res.memberId, name, subjectId: res.subjectId, model: res.model };
      LS.set("srvRoom", JSON.stringify(srv.room));
      LS.set("srvName", name);
      openRoomView();
    } catch { if (msg) msg.textContent = "معرفناش ندخلك الغرفة دلوقتي، حاول تاني."; }
  };

  window.srvOpenRoom = function () {
    if (!srv.requireLogin("غرف المذاكرة لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لغرف المذاكرة على طول.", { kind: "panel", panelId: "panel-room" })) return;
    if (srv.room) openRoomView();
  };

  function chatHTML(messages, emptyText) {
    if (!messages.length) return `<div class="chatBox"><div class="chatEmpty">${emptyText}</div></div>`;
    return `<div class="chatBox" id="chatBox">${messages.map((m) =>
      `<div class="chatMsg"><b>${esc(m.name)}:</b> ${esc(m.text)}</div>`).join("")}</div>`;
  }
  function scrollChat() { const b = $("chatBox"); if (b) b.scrollTop = b.scrollHeight; }

  function openRoomView() {
    const room = srv.room;
    if (!room) return;
    setView(`<button class="back" onclick="srvGoHome()">→ الرئيسية</button>
      <h1>👥 غرفة مذاكرة</h1><div id="roomView"><p class="sub">بنحمّل الغرفة...</p></div>`);
    const refresh = async () => {
      try {
        const r = await api.getRoom({ code: room.code });
        const el = $("roomView");
        if (!el) return;
        if (!r.ok) { el.innerHTML = '<p class="sub">الغرفة مش موجودة أو اتقفلت.</p>'; return; }
        room.subjectId = r.subjectId; room.model = r.model;
        const share = encodeURIComponent(`تعالى نذاكر مع بعض في غرفة «${r.roomName}» على موقع النماذج الاسترشادية، هنحل ${r.subjectName} النموذج ${ORD[r.model - 1]}. كود الغرفة: ${room.code}`);
        el.innerHTML = `<section class="toolCard"><h2>${esc(r.roomName)}</h2>
          <p class="snote2">${esc(r.subjectName)} — النموذج ${ORD[r.model - 1]}<br>كود الغرفة: <b dir="ltr">${esc(room.code)}</b> — ابعته لصحابك يدخلوا بيه.</p>
          <div class="toolGrid">
            <button type="button" class="toolBtn" onclick="srvStartRoomModel()">▶ ابدأ حل النموذج</button>
            <a class="toolBtn" href="https://wa.me/?text=${share}" target="_blank" rel="noopener">ابعت الكود واتساب</a>
          </div>
          <h2 style="margin-top:1rem">اللي في الغرفة ونتائجهم</h2>
          ${r.members.map((m, i) => `<div class="leaderRow"><span class="rank">${i + 1}</span><span><b>${esc(m.name)}</b><br>${m.finished ? "خلص النموذج ✅" : m.done ? `بيحل... جاوب ${m.done} من ${m.total}` : "لسه مبدأش"}</span><span class="pct">${m.right} صح</span></div>`).join("")}
          <h2 style="margin-top:1rem">💬 شات الغرفة</h2>
          ${chatHTML(r.messages, "لسه مفيش رسائل، قول سلام لصحابك!")}
          <div class="srvRow">
            <input id="roomChatInput" class="srvInput" type="text" placeholder="اكتب رسالة لصحابك" aria-label="رسالة الشات" maxlength="500" onkeydown="if(event.key==='Enter')srvSendRoomChat()">
            <button type="button" class="toolBtn" onclick="srvSendRoomChat()">ابعت</button>
          </div></section>`;
        scrollChat();
        applyLang();
      } catch {}
    };
    refresh();
    every(refresh, 4000);
  }

  window.srvStartRoomModel = function () {
    if (!srv.room) return;
    clearTimers();
    srv.legacy?.renderModel(srv.room.subjectId, srv.room.model);
    showRoomFab();
  };
  window.srvSendRoomChat = async function () {
    const text = val("roomChatInput");
    if (!text || !srv.room) return;
    const input = $("roomChatInput");
    if (input) input.value = "";
    try { await api.sendRoomMessage({ code: srv.room.code, memberId: srv.room.memberId, text }); } catch {}
  };

  function showRoomFab() {
    let fab = $("roomFab");
    if (!fab) {
      fab = document.createElement("button");
      fab.id = "roomFab";
      fab.className = "fab";
      fab.type = "button";
      fab.textContent = "👥 غرفتك والشات";
      fab.onclick = () => { fab.remove(); openRoomView(); };
      document.body.appendChild(fab);
    }
  }

  // room progress hooks from legacy solving
  let lastProgressAt = 0;
  srv.onModelStart = function () { srv.finishKey = ""; };
  srv.onProgress = function (score, subjectId, model) {
    saveProgress(score, subjectId, model, false);
    if (!srv.room || srv.room.subjectId !== subjectId || srv.room.model !== model) return;
    const now = Date.now();
    if (now - lastProgressAt < 1500 && score.done < score.total) return;
    lastProgressAt = now;
    api.updateRoomProgress({
      code: srv.room.code, memberId: srv.room.memberId,
      right: score.right, done: score.done, total: score.total,
      finished: score.done >= score.total && score.total > 0,
    }).catch(() => {});
  };

  srv.onFinish = function (score, subjectId, model) {
    const key = subjectId + ":" + model + ":" + score.done + ":" + score.right;
    if (srv.finishKey === key) return;
    srv.finishKey = key;
    saveProgress(score, subjectId, model, true);
    const pct = score.total ? Math.round((score.right * 100) / score.total) : 0;
    speak(`خلصت النموذج يا بطل! جبت ${score.right} صح من ${score.total}، يعني ${pct} في المية. ${pct >= 85 ? "ممتاز، انت من الأوائل!" : pct >= 65 ? "جيد جدًا، كمّل كده!" : pct >= 50 ? "كويس، راجع الغلطات وهتتحسن." : "متزعلش، راجع الحلول وحاول تاني وهتوصل."}`);
    if (srv.room && srv.room.subjectId === subjectId && srv.room.model === model) {
      api.updateRoomProgress({
        code: srv.room.code, memberId: srv.room.memberId,
        right: score.right, done: score.done, total: score.total, finished: true,
      }).catch(() => {});
      showRoomFab();
    }
    if (srv.assignment && !srv.assignment.submitted &&
        srv.assignment.subjectId === subjectId && srv.assignment.model === model) {
      srv.assignment.submitted = true;
      api.submitAssignment({
        code: srv.assignment.code, name: srv.assignment.name,
        right: score.right, done: score.done, total: score.total,
      }).then(() => {
        const msg = $("recordMsg");
        if (msg) msg.textContent = "نتيجتك اتبعتت للمدرس في الواجب. " + msg.textContent;
      }).catch(() => {});
    }
  };

  // ---------- teams ----------
  function renderTeamCard() {
    const wrap = $("teamWrap");
    if (!wrap) return;
    wrap.innerHTML = `<section class="toolCard" aria-label="التيمات ودوري الفرق"><h2>🛡 التيمات ودوري الفرق</h2>
      <p class="snote2">اعمل تيم باسم وشعار ولون مميز، وابعت كود الدعوة لصحابك. كل نتيجة بتسجلها وانت في التيم بتتحسب نقاط لفريقك في دوري الفرق الأسبوعي، وبطل الأسبوع بياخد الكأس 🏆.</p>
      <div class="srvForm">
        <div class="srvRow">
          <input id="teamName" class="srvInput" type="text" placeholder="اسم التيم (مثال: أبطال الرياضيات)" aria-label="اسم التيم" maxlength="50">
          <input id="teamOwner" class="srvInput" type="text" placeholder="اسمك (أدمن التيم)" aria-label="اسم أدمن التيم" maxlength="40" value="${esc(srv.studentName())}">
        </div>
        <div class="srvRow">
          <select id="teamEmoji" class="srvInput" aria-label="شعار التيم">
            <option value="🏆">كأس</option><option value="🦁">أسد</option>
            <option value="🚀">صاروخ</option><option value="⚡">برق</option>
            <option value="🦅">نسر</option><option value="🔥">نار</option>
            <option value="⭐">نجمة</option><option value="🐺">ذئب</option>
          </select>
          <select id="teamColor" class="srvInput" aria-label="لون التيم">
            <option value="#12306b">كحلي</option><option value="#b71c1c">أحمر</option>
            <option value="#1b7a43">أخضر</option><option value="#6a1b9a">بنفسجي</option>
            <option value="#e65100">برتقالي</option><option value="#00838f">سماوي غامق</option>
            <option value="#ad1457">وردي غامق</option><option value="#37474f">رمادي غامق</option>
          </select>
        </div>
        <button type="button" class="toolBtn" onclick="srvCreateTeam()">إنشاء تيم جديد</button>
        <div class="srvRow">
          <input id="teamJoinCode" class="srvInput" type="text" placeholder="كود دعوة التيم" aria-label="كود دعوة التيم" maxlength="12" dir="ltr">
          <button type="button" class="toolBtn" onclick="srvJoinTeam()">انضم للتيم بالكود</button>
        </div>
        ${srv.team ? `<button type="button" class="toolBtn" onclick="srvOpenTeam()">افتح تيمك (${esc(srv.team.code)})</button>` : ""}
        <p class="srvMsg" id="teamMsg" aria-live="polite"></p>
      </div>
      <div id="teamLeague"></div></section>`;
    renderTeamLeague();
    applyLang();
  }

  function renderTeamLeague() {
    const el = $("teamLeague");
    if (!el) return;
    const teams = srv.board.teams ?? [];
    if (srv.board.loading) { el.innerHTML = '<p class="snote2">بنحمّل دوري الفرق...</p>'; return; }
    if (!teams.length) { el.innerHTML = '<p class="snote2">لسه مفيش تيمات، اعمل أول تيم وخد الكأس!</p>'; return; }
    const champ = teams[0];
    el.innerHTML = `<h2 style="margin-top:.6rem">🏆 دوري الفرق الأسبوعي</h2>
      ${champ.weekPoints > 0 ? `<div class="cupRow">🏆 كأس بطل الأسبوع لحد دلوقتي: ${teamIcon(champ.logoEmoji)} ${esc(champ.name)} بـ ${champ.weekPoints} نقطة</div>` : ""}
      ${teams.map((t, i) => `<div class="leaderRow"><span class="rank">${i + 1}</span>
        ${teamLogoSpan(t)}<span><b>${esc(t.name)}</b>${i === 0 && t.weekPoints > 0 ? " 🏆" : ""}<br>${t.members} عضو — ${t.results} نتيجة — متوسط ${t.avg}%</span>
        <span class="pct">${t.weekPoints} نقطة</span></div>`).join("")}`;
    applyLang();
  }

  window.srvCreateTeam = async function () {
    if (!srv.requireLogin("التيمات لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك للتيمات على طول وتفضل في تيمك على أي جهاز.", { kind: "panel", panelId: "panel-team" })) return;
    const msg = $("teamMsg");
    const teamName = val("teamName"), ownerName = val("teamOwner") || srv.studentName();
    if (!teamName || !ownerName) { if (msg) msg.textContent = "اكتب اسم التيم واسمك يا أدمن."; return; }
    try {
      const res = await api.createTeam({
        teamName, ownerName,
        logoEmoji: val("teamEmoji") || "🏆", logoColor: val("teamColor") || "#12306b",
        studentToken: LS.get("srvStudentToken") || undefined,
      });
      srv.team = { code: res.code, memberId: res.memberId, name: ownerName };
      LS.set("srvTeam", JSON.stringify(srv.team));
      LS.set("srvName", ownerName);
      await srv.refreshBoard();
      openTeamView();
    } catch { if (msg) msg.textContent = "معرفناش نعمل التيم دلوقتي، حاول تاني."; }
  };

  window.srvJoinTeam = async function () {
    if (!srv.requireLogin("التيمات لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك للتيمات على طول وتفضل في تيمك على أي جهاز.", { kind: "panel", panelId: "panel-team" })) return;
    const msg = $("teamMsg");
    const code = val("teamJoinCode").toUpperCase();
    const name = val("teamOwner") || srv.studentName();
    if (!code || !name) { if (msg) msg.textContent = "اكتب اسمك وكود دعوة التيم."; return; }
    try {
      const res = await api.joinTeam({ code, name, studentToken: LS.get("srvStudentToken") || undefined });
      if (!res.ok) { if (msg) msg.textContent = res.message; return; }
      srv.team = { code, memberId: res.memberId, name };
      LS.set("srvTeam", JSON.stringify(srv.team));
      LS.set("srvName", name);
      await srv.refreshBoard();
      openTeamView();
    } catch { if (msg) msg.textContent = "معرفناش نضمك للتيم دلوقتي، حاول تاني."; }
  };

  window.srvOpenTeam = function () {
    if (!srv.requireLogin("التيمات لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك للتيمات على طول وتفضل في تيمك على أي جهاز.", { kind: "panel", panelId: "panel-team" })) return;
    if (srv.team) openTeamView();
  };

  function openTeamView() {
    const team = srv.team;
    if (!team) return;
    syncBottom("team");
    setView(`<button class="back" onclick="srvGoHome()">→ الرئيسية</button>
      <h1>🛡 تيمك</h1><div id="teamView"><p class="sub">بنحمّل التيم...</p></div>`);
    const refresh = async () => {
      try {
        const t = await api.getTeam({ code: team.code });
        const el = $("teamView");
        if (!el) return;
        if (!t.ok) { el.innerHTML = '<p class="sub">التيم مش موجود أو اتحذف.</p>'; return; }
        const me = t.members.find((m) => m.id === team.memberId);
        const isAdmin = !!me?.isAdmin;
        const share = encodeURIComponent(`انضم لتيمي «${t.name}» على موقع النماذج الاسترشادية للصف الثالث الإعدادي، كود الدعوة: ${team.code}`);
        el.innerHTML = `<section class="toolCard">
          <div style="display:flex;gap:.8rem;align-items:center">
            ${teamLogoSpan(t, true)}
            <div><h2 style="margin:0">${esc(t.name)}</h2>
            <p class="snote2" style="margin:0">كود الدعوة: <b dir="ltr">${esc(team.code)}</b> — نقاط الأسبوع: ${t.weekPoints} — كل النقاط: ${t.points}</p></div>
          </div>
          <div class="toolGrid" style="margin-top:.8rem">
            <a class="toolBtn" href="https://wa.me/?text=${share}" target="_blank" rel="noopener">ادعي صحابك واتساب</a>
            <button type="button" class="toolBtn" onclick="srvGoHome()">حل نموذج واجمع نقاط</button>
          </div>
          <p class="snote2" style="margin-top:.7rem">انت عضو في التيم ده على طول لحد ما تخرج بنفسك${isAdmin ? "، وانت أدمن التيم: حذف التيم صلاحيتك انت بس، ولو خرجت الأدمن هيروح لأقدم عضو" : ""}.</p>
          <button type="button" class="miniBtn danger" data-leave="${esc(team.code)}" onclick="srvLeaveTeam()">🚪 اخرج من التيم</button>
          <p class="srvMsg" id="teamMsg" aria-live="polite"></p>
          <h2 style="margin-top:1rem">أعضاء التيم</h2>
          ${t.members.map((m) => `<div class="leaderRow"><span class="rank">${m.isAdmin ? "👑" : "•"}</span><span><b>${esc(m.name)}</b>${m.isAdmin ? " — أدمن التيم" : ""}${m.id === team.memberId ? " (انت)" : ""}</span>
            ${isAdmin && !m.isAdmin ? `<button type="button" class="miniBtn danger" onclick="srvCaptain('removeMember',${m.id})">شيل من التيم</button>` : ""}</div>`).join("")}
          ${isAdmin ? `<h2 style="margin-top:1rem">👑 صلاحيات أدمن التيم</h2>
          <div class="srvForm">
            <div class="srvRow">
              <input id="capName" class="srvInput" type="text" placeholder="اسم جديد للتيم" aria-label="اسم جديد للتيم" maxlength="50">
              <button type="button" class="toolBtn" onclick="srvCaptain('rename')">غيّر الاسم</button>
            </div>
            <div class="srvRow">
              <select id="capEmoji" class="srvInput" aria-label="شعار التيم">
                <option value="🏆">كأس</option><option value="🦁">أسد</option><option value="🚀">صاروخ</option>
                <option value="⚡">برق</option><option value="🦅">نسر</option><option value="🔥">نار</option>
                <option value="⭐">نجمة</option><option value="🐺">ذئب</option>
              </select>
              <select id="capColor" class="srvInput" aria-label="لون التيم">
                <option value="#12306b">كحلي</option><option value="#b71c1c">أحمر</option>
                <option value="#1b7a43">أخضر</option><option value="#6a1b9a">بنفسجي</option>
                <option value="#e65100">برتقالي</option><option value="#00838f">سماوي غامق</option>
                <option value="#ad1457">وردي غامق</option><option value="#37474f">رمادي غامق</option>
              </select>
              <button type="button" class="toolBtn" onclick="srvCaptain('logo')">غيّر الشعار واللون</button>
            </div>
            <div class="srvRow">
              <input id="capLogoFile" class="srvInput" type="file" accept="image/*" aria-label="صورة شعار التيم">
              <button type="button" class="toolBtn" onclick="srvCaptainLogoImage()">ارفع صورة شعار</button>
            </div>
            <button type="button" class="miniBtn danger" onclick="srvCaptain('deleteTeam')">احذف التيم خالص (للأدمن بس)</button>
            <p class="srvMsg" id="capMsg" aria-live="polite"></p>
          </div>` : ""}
          <h2 style="margin-top:1rem">⚔️ مباراة مباشرة بين تيمين</h2>
          <div class="srvForm">
            <div class="srvRow">
              <input id="matchTeamB" class="srvInput" type="text" placeholder="كود التيم المنافس" aria-label="كود التيم المنافس" maxlength="12" dir="ltr">
              <select id="matchSubject" class="srvInput" aria-label="مادة المباراة">${subjectOptions()}</select>
              <select id="matchModel" class="srvInput" aria-label="نموذج المباراة">${modelOptions()}</select>
            </div>
            <button type="button" class="toolBtn" onclick="srvCreateMatch()">اعمل مباراة ضد التيم ده</button>
            <p class="srvMsg" id="matchMsg" aria-live="polite"></p>
          </div>
          <h2 style="margin-top:1rem">💬 شات التيم</h2>
          ${chatHTML(t.messages, "لسه مفيش رسائل في شات التيم، شجع فريقك!")}
          <div class="srvRow">
            <input id="teamChatInput" class="srvInput" type="text" placeholder="اكتب رسالة لتيمك" aria-label="رسالة شات التيم" maxlength="500" onkeydown="if(event.key==='Enter')srvSendTeamChat()">
            <button type="button" class="toolBtn" onclick="srvSendTeamChat()">ابعت</button>
          </div></section>`;
        scrollChat();
        applyLang();
      } catch {}
    };
    refresh();
    every(refresh, 5000);
  }

  window.srvSendTeamChat = async function () {
    const text = val("teamChatInput");
    if (!text || !srv.team) return;
    const input = $("teamChatInput");
    if (input) input.value = "";
    try { await api.sendTeamMessage({ code: srv.team.code, memberId: srv.team.memberId, text }); } catch {}
  };

  window.srvCaptain = async function (action, targetMemberId) {
    const msg = $("capMsg");
    if (!srv.team) return;
    if (action === "deleteTeam" && !srv._confirmDeleteTeam) {
      srv._confirmDeleteTeam = true;
      if (msg) msg.textContent = "متأكد؟ دوس «احذف التيم خالص» مرة كمان عشان تأكد الحذف.";
      return;
    }
    srv._confirmDeleteTeam = false;
    try {
      const res = await api.captainTeam({
        code: srv.team.code, memberId: srv.team.memberId, action,
        name: val("capName") || undefined,
        logoEmoji: val("capEmoji") || undefined,
        logoColor: val("capColor") || undefined,
        targetMemberId: targetMemberId || undefined,
      });
      if (msg) msg.textContent = res.message;
      if (action === "deleteTeam" && res.ok) {
        srv.team = null; LS.del("srvTeam");
        await srv.refreshBoard();
        goHome();
        return;
      }
      await srv.refreshBoard();
    } catch { if (msg) msg.textContent = "معرفناش ننفذ دلوقتي، حاول تاني."; }
  };

  window.srvCaptainLogoImage = function () {
    const file = $("capLogoFile")?.files?.[0];
    const msg = $("capMsg");
    if (!file || !srv.team) { if (msg) msg.textContent = "اختار صورة الشعار الأول."; return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = String(reader.result).split(",")[1] ?? "";
        const res = await api.captainTeam({
          code: srv.team.code, memberId: srv.team.memberId, action: "logoImage",
          imageBase64: base64, imageMime: file.type || "image/png",
        });
        if (msg) msg.textContent = res.message;
      } catch { if (msg) msg.textContent = "معرفناش نرفع الصورة، جرّب صورة أصغر."; }
    };
    reader.readAsDataURL(file);
  };

  window.srvCreateMatch = async function () {
    const msg = $("matchMsg");
    if (!srv.team) return;
    const teamBCode = val("matchTeamB").toUpperCase();
    if (!teamBCode) { if (msg) msg.textContent = "اكتب كود التيم المنافس."; return; }
    try {
      const res = await api.createMatch({
        teamACode: srv.team.code, teamBCode,
        subjectId: val("matchSubject"), model: Number(val("matchModel")) || 1,
      });
      if (!res.ok) { if (msg) msg.textContent = res.message; return; }
      srv.live = { code: res.code, participantId: 0, name: srv.studentName(), hostToken: res.hostToken };
      openLiveView();
    } catch { if (msg) msg.textContent = "معرفناش نعمل المباراة دلوقتي، حاول تاني."; }
  };

  // ---------- schools & monthly certificates ----------
  function schoolsHTML() {
    const schools = srv.board.schools ?? [];
    return `<section class="toolCard" aria-label="مسابقات المدارس"><h2>🏫 مسابقات المدارس</h2>
      <p class="snote2">ترتيب المدارس بمتوسط نتائج طلابها المسجلة على السيرفر. اكتب اسم مدرستك وانت بتسجل نتيجتك أو في حسابك عشان نتيجتك تتحسب لمدرستك.</p>
      ${srv.board.loading ? '<p class="snote2">بنحمّل ترتيب المدارس...</p>'
        : !schools.length ? '<p class="snote2">لسه مفيش مدارس في الترتيب، سجّل نتيجتك باسم مدرستك وابقى أول واحد.</p>'
        : schools.map((s, i) => `<div class="leaderRow"><span class="rank">${i + 1}</span><span><b>${esc(s.school)}</b><br>${s.count} نتيجة — أعلى نتيجة ${s.best}%</span><span class="pct">${s.avg}%</span></div>`).join("")}
      </section>`;
  }
  function renderSchools() { const w = $("schoolsWrap"); if (w) { w.innerHTML = schoolsHTML(); applyLang(); } }

  function monthlyHTML() {
    const rows = srv.board.monthly ?? [];
    const monthName = new Intl.DateTimeFormat("ar-EG", { month: "long", year: "numeric", timeZone: "Africa/Cairo" }).format(new Date());
    return `<section class="toolCard" aria-label="شهادات أوائل الشهر"><h2>🎓 أوائل الشهر وشهاداتهم</h2>
      <p class="snote2">أوائل ${esc(monthName)} من نتائج السيرفر، وكل واحد يقدر ينزّل شهادة أوائل الشهر باسمه وترتيبه ودرجته ويشاركها.</p>
      ${srv.board.loading ? '<p class="snote2">بنحمّل أوائل الشهر...</p>'
        : !rows.length ? '<p class="snote2">لسه مفيش أوائل الشهر ده، خلص نموذج وسجّل اسمك.</p>'
        : rows.map((r, i) => `<div class="leaderRow"><span class="rank">${i + 1}</span><span><b>${esc(r.name)}</b>${r.school ? " — " + esc(r.school) : ""}<br>${esc(r.subj)} — النموذج ${ORD[r.model - 1]}</span><span class="pct">${r.pct}%</span>
          <button type="button" class="miniBtn" onclick="srvMonthlyCert(${i})">🎓 شهادتي</button></div>`).join("")}
      </section>`;
  }
  function renderMonthly() { const w = $("monthlyWrap"); if (w) { w.innerHTML = monthlyHTML(); applyLang(); } }

  window.srvMonthlyCert = function (i) {
    const r = (srv.board.monthly ?? [])[i];
    if (!r) return;
    const monthName = new Intl.DateTimeFormat("ar-EG", { month: "long", year: "numeric", timeZone: "Africa/Cairo" }).format(new Date());
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>شهادة أوائل الشهر — ${esc(r.name)}</title>
<style>body{font-family:Tahoma,Arial,sans-serif;background:#eaf1fd;margin:0;padding:2rem;color:#10233f}.cert{background:#fff;border:6px double #0a1f44;border-radius:24px;max-width:760px;margin:auto;padding:3rem 2rem;text-align:center}h1{color:#0a1f44}.name{font-size:2.2rem;font-weight:900;color:#12306b;margin:1rem 0}p{line-height:2;font-size:1.15rem}button{font:inherit;font-weight:900;background:#0a1f44;color:#fff;border:none;border-radius:999px;padding:.7rem 2rem;cursor:pointer}@media print{button{display:none}body{background:#fff}}</style></head><body>
<div class="cert"><h1>🎓 شهادة أوائل الشهر</h1><p>موقع النماذج الاسترشادية — الصف الثالث الإعدادي<br>${esc(monthName)}</p>
<p>نشهد بأن الطالب</p><div class="name">${esc(r.name)}</div>
<p>حقق المركز <b>${i + 1}</b> في أوائل الشهر<br>في ${esc(r.subj)} — النموذج ${ORD[r.model - 1]}<br>بدرجة ${r.right} من ${r.total} (${r.pct}%)</p>
<p><b>عبدالعزيز</b> — صاحب الموقع</p>
<button onclick="window.print()">اطبع أو احفظ PDF</button></div></body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "monthly-certificate-" + r.name + ".html";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    speak(`مبروك يا ${r.name}! انت المركز ${i + 1} في أوائل الشهر.`);
  };

  // ---------- teacher mode ----------
  function teacherHTML() {
    return `<section class="toolCard" aria-label="وضع المدرس"><h2>👨‍🏫 وضع المدرس</h2>
      <p class="snote2">لو انت مدرس، اعمل واجب من نموذج وابعت الكود لطلبتك، وكل طالب يخلص النموذج نتيجته هتوصلك هنا. والطالب يدخل بكود الواجب ويحل.</p>
      <div class="srvForm">
        <div class="srvRow">
          <input id="teachName" class="srvInput" type="text" placeholder="اسم المدرس" aria-label="اسم المدرس" maxlength="40">
          <input id="teachTitle" class="srvInput" type="text" placeholder="عنوان الواجب (اختياري)" aria-label="عنوان الواجب" maxlength="80">
        </div>
        <div class="srvRow">
          <select id="teachSubject" class="srvInput" aria-label="مادة الواجب">${subjectOptions()}</select>
          <select id="teachModel" class="srvInput" aria-label="نموذج الواجب">${modelOptions()}</select>
        </div>
        <button type="button" class="toolBtn" onclick="srvCreateAssignment()">اعمل واجب وابعت الكود لطلبتك</button>
        <div class="srvRow">
          <input id="assignCode" class="srvInput" type="text" placeholder="كود الواجب" aria-label="كود الواجب" maxlength="12" dir="ltr">
          <input id="assignName" class="srvInput" type="text" placeholder="اسم الطالب" aria-label="اسم الطالب" maxlength="40" value="${esc(srv.studentName())}">
        </div>
        <div class="toolGrid">
          <button type="button" class="toolBtn" onclick="srvJoinAssignment()">أنا طالب، ابدأ الواجب</button>
          <button type="button" class="toolBtn" onclick="srvViewAssignment()">أنا مدرس، شوف النتائج</button>
        </div>
        <p class="srvMsg" id="teachMsg" aria-live="polite"></p>
      </div></section>`;
  }
  function renderTeacher() { const w = $("teacherWrap"); if (w) { w.innerHTML = teacherHTML(); applyLang(); } }

  window.srvCreateAssignment = async function () {
    const msg = $("teachMsg");
    const teacherName = val("teachName");
    if (!teacherName) { if (msg) msg.textContent = "اكتب اسم المدرس الأول."; return; }
    try {
      const res = await api.createAssignment({
        teacherName, title: val("teachTitle"),
        subjectId: val("teachSubject"), model: Number(val("teachModel")) || 1,
      });
      if (msg) msg.innerHTML = `الواجب اتعمل! ابعت الكود ده لطلبتك: <b dir="ltr">${esc(res.code)}</b>`;
    } catch { if (msg) msg.textContent = "معرفناش نعمل الواجب دلوقتي، حاول تاني."; }
  };

  window.srvJoinAssignment = async function () {
    const msg = $("teachMsg");
    const code = val("assignCode").toUpperCase();
    const name = val("assignName") || srv.studentName();
    if (!code || !name) { if (msg) msg.textContent = "اكتب اسمك وكود الواجب."; return; }
    try {
      const a = await api.getAssignment({ code });
      if (!a.ok) { if (msg) msg.textContent = "مفيش واجب بالكود ده."; return; }
      srv.assignment = { code, name, subjectId: a.subjectId, model: a.model, submitted: false };
      LS.set("srvName", name);
      srv.legacy?.renderModel(a.subjectId, a.model);
    } catch { if (msg) msg.textContent = "معرفناش نفتح الواجب دلوقتي، حاول تاني."; }
  };

  window.srvViewAssignment = async function () {
    const code = val("assignCode").toUpperCase();
    const msg = $("teachMsg");
    if (!code) { if (msg) msg.textContent = "اكتب كود الواجب الأول."; return; }
    setView(`<button class="back" onclick="srvGoHome()">→ الرئيسية</button><h1>👨‍🏫 نتائج الواجب</h1><div id="assignView"><p class="sub">بنحمّل النتائج...</p></div>`);
    const refresh = async () => {
      try {
        const a = await api.getAssignment({ code });
        const el = $("assignView");
        if (!el) return;
        if (!a.ok) { el.innerHTML = '<p class="sub">مفيش واجب بالكود ده.</p>'; return; }
        el.innerHTML = `<section class="toolCard"><h2>${esc(a.title || "واجب")} — ${esc(a.subjectName)} النموذج ${ORD[a.model - 1]}</h2>
          <p class="snote2">المدرس: ${esc(a.teacherName)} — كود الواجب: <b dir="ltr">${esc(code)}</b> — سلّم ${a.submissions.length} طالب</p>
          ${a.submissions.length ? a.submissions.map((s, i) => `<div class="leaderRow"><span class="rank">${i + 1}</span><span><b>${esc(s.name)}</b></span><span class="pct">${s.right} من ${s.total} (${s.pct}%)</span></div>`).join("")
            : '<p class="snote2">لسه مفيش طالب سلّم، ابعت الكود لطلبتك.</p>'}
          </section>`;
        applyLang();
      } catch {}
    };
    refresh();
    every(refresh, 5000);
  };

  // ---------- TikTok teachers (handles verified on TikTok itself) ----------
  function tiktokHTML() {
    const teachers = [
      ["اللغة العربية", "مستر كارم — افهم نحو ترتاح", "ahds606"],
      ["الرياضيات", "م. محمود الصباحي — مدرس رياضيات", "mahmoud.elsabahy.math"],
      ["العلوم", "د. أحمد صبحي — علوم إعدادي", "ahmed.sobhy8709"],
      ["الدراسات الاجتماعية", "مس رانيا شعراوي — تاريخ ودراسات", "rania_sharawy"],
      ["اللغة الإنجليزية", "مستر محمد القزاز", "mr.mohamed.alkzaz"],
      ["كل المواد", "هنذاكر إعدادي — شرح ومراجعات إعدادي", "hnzakrmiddle"],
    ];
    const searches = [
      ["التربية الدينية", "شرح دين تالتة إعدادي"],
      ["التكنولوجيا والكمبيوتر", "شرح كمبيوتر تالتة إعدادي"],
      ["التربية الفنية", "تربية فنية تالتة إعدادي"],
      ["Math / Science لغات", "math science grade 9 egypt شرح"],
    ];
    return `<section class="toolCard" aria-label="أساتذة تيك توك"><h2>🎵 أساتذة تيك توك أونلاين</h2>
      <p class="snote2">حسابات أساتذة على تيك توك بيشرحوا للمرحلة الإعدادية، متقسمة بالمواد. دوس على الأستاذ وهيفتح حسابه على تيك توك على طول.</p>
      ${teachers.map(([subj, name, handle]) => `<div class="leaderRow"><span><b>${esc(subj)}</b><br>${esc(name)}<br><span dir="ltr">@${esc(handle)}</span></span>
        <a class="miniBtn" style="text-decoration:none" href="https://www.tiktok.com/@${esc(handle)}" target="_blank" rel="noopener">افتح تيك توك 🎵</a></div>`).join("")}
      <p class="snote2">مواد لسه ملقيناش لها أستاذ مؤكد، دي روابط بحث تيك توك جاهزة اختار منها اللي يعجبك:</p>
      <div class="toolGrid">
      ${searches.map(([subj, q]) => `<a class="toolBtn" href="https://www.tiktok.com/search?q=${encodeURIComponent(q)}" target="_blank" rel="noopener">🔎 بحث تيك توك: ${esc(subj)}</a>`).join("")}
      </div></section>`;
  }
  function renderTiktok() { const w = $("tiktokWrap"); if (w) { w.innerHTML = tiktokHTML(); applyLang(); } }

  // ---------- site card: visitors, rating, notifications, admin ----------
  function siteHTML() {
    const b = srv.board;
    const myStars = Number(LS.get("srvMyStars", "0"));
    return `<section class="toolCard" aria-label="زوار الموقع وتقييمه"><h2>🌐 زوار الموقع وتقييم الطلبة</h2>
      <p class="snote2">👀 زار الموقع لحد دلوقتي <b>${b.visitors}</b> زائر، واتسجلت <b>${b.totalResults}</b> نتيجة على السيرفر.</p>
      <p class="snote2">⭐ تقييم الطلبة للموقع: <b>${b.ratingCount ? b.ratingAvg + " من 5" : "لسه مفيش تقييم"}</b>${b.ratingCount ? ` (${b.ratingCount} تقييم)` : ""} — قيّم انت كمان:</p>
      <div class="starRate" role="group" aria-label="قيّم الموقع بالنجوم">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${n <= myStars ? "on" : ""}" aria-label="${n} نجوم" onclick="srvRate(${n})">★</button>`).join("")}
      </div>
      <p class="srvMsg" id="rateMsg" aria-live="polite"></p>
      <div class="toolGrid">
        <button type="button" class="toolBtn" onclick="srvNotifyPerm()">🔔 فعّل إشعارات الموبايل</button>
        <button type="button" class="toolBtn" onclick="srvToggleVoice()">${srv.voiceOn ? "🔊 التعليق الصوتي شغال" : "🔇 التعليق الصوتي مقفول"}</button>
        <button type="button" class="toolBtn" onclick="srvAdminOpen()">🛠 لوحة تحكم عبدالعزيز</button>
      </div>
      <p class="snote2" id="notifyMsg" aria-live="polite">الإشعارات بتوصلك طول ما الموقع مفتوح في المتصفح بعد ما تسمح بيها، وإشعارات Push والموقع مقفول خالص مش متاحة هنا.</p>
      </section>`;
  }
  function renderSiteCard() { const w = $("siteWrap"); if (w) { w.innerHTML = siteHTML(); applyLang(); } }

  window.srvRate = async function (stars) {
    LS.set("srvMyStars", String(stars));
    try {
      const res = await api.rateSite({ visitorId, stars, name: srv.studentName() });
      srv.board.ratingAvg = res.ratingAvg;
      srv.board.ratingCount = res.ratingCount;
      renderSiteCard();
      const msg = $("rateMsg");
      if (msg) msg.textContent = `شكرًا يا بطل! قيّمت الموقع ${stars} نجوم.`;
    } catch {
      const msg = $("rateMsg");
      if (msg) msg.textContent = "معرفناش نسجّل تقييمك دلوقتي، حاول تاني.";
    }
  };
  window.srvToggleVoice = function () {
    srv.voiceOn = !srv.voiceOn;
    LS.set("srvVoice", srv.voiceOn ? "1" : "0"); srv.syncState();
    if (!srv.voiceOn && "speechSynthesis" in window) window.speechSynthesis.cancel();
    renderSiteCard();
    if (srv.voiceOn) speak("التعليق الصوتي اشتغل يا بطل!");
  };

  // ---------- live broadcast & team match ----------
  window.srvJoinLive = async function () {
    if (!srv.requireLogin("البث المباشر والمباريات لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لغرف المذاكرة والبث على طول.", { kind: "panel", panelId: "panel-room" })) return;
    const msg = $("roomMsg");
    const code = val("liveJoinCode").toUpperCase();
    const name = val("roomHost") || srv.studentName();
    if (!code || !name) { if (msg) msg.textContent = "اكتب اسمك وكود البث."; return; }
    srv.live = { code, participantId: 0, name, hostToken: "" };
    openLiveView();
  };

  function mcqBlocks(subjectId, model) {
    const blocks = srv.legacy?.DATA?.models?.[subjectId]?.[model - 1] ?? [];
    return blocks.filter((b) => b[0] === "q" && b[3] && b[3].length && b[4] >= 0);
  }

  function openLiveView() {
    const live = srv.live;
    if (!live) return;
    setView(`<button class="back" onclick="srvGoHome()">→ الرئيسية</button>
      <h1>📡 بث مباشر / مباراة</h1><div id="liveView"><p class="sub">بنتصل بالبث...</p></div>`);
    let lastSpoken = "";
    const refresh = async () => {
      try {
        const s = await api.getLive({ code: live.code, participantId: live.participantId || undefined });
        const el = $("liveView");
        if (!el) return;
        if (!s.ok) { el.innerHTML = '<p class="sub">مفيش بث أو مباراة بالكود ده.</p>'; return; }
        const isMatch = !!s.teamACode;
        const isHost = !!live.hostToken || !!srv.adminToken;
        let h = `<section class="toolCard"><h2>${isMatch ? `⚔️ مباراة: ${esc(s.teamAName)} ضد ${esc(s.teamBName)}` : "📡 بث حل نموذج مباشر"}</h2>
          <p class="snote2">${esc(s.subjectName)} — النموذج ${ORD[s.model - 1]} — كود الدخول: <b dir="ltr">${esc(live.code)}</b> — مشارك دلوقتي: ${s.participants}</p>`;
        if (isMatch) {
          h += `<div class="scoreVs"><div class="side"><div>${esc(s.teamAName)}</div><div class="big">${s.teamAScore}</div></div>
            <div class="side"><div>${esc(s.teamBName)}</div><div class="big">${s.teamBScore}</div></div></div>`;
        }
        if (!live.participantId) {
          h += `<div class="srvForm">
            ${isMatch ? `<div class="srvRow">
              <button type="button" class="toolBtn" onclick="srvJoinLiveAs('${esc(s.teamACode)}')">العب مع ${esc(s.teamAName)}</button>
              <button type="button" class="toolBtn" onclick="srvJoinLiveAs('${esc(s.teamBCode)}')">العب مع ${esc(s.teamBName)}</button>
            </div>` : `<button type="button" class="toolBtn" onclick="srvJoinLiveAs('')">ادخل البث وشارك</button>`}
            <p class="srvMsg" id="liveMsg" aria-live="polite"></p></div>`;
        } else if (s.state === "lobby") {
          h += '<p class="snote2">استنى، البث هيبدأ كمان شوية...</p>';
        } else if (s.state === "ended") {
          h += `<p class="snote2"><b>البث خلص!</b> ${isMatch ? (s.teamAScore === s.teamBScore ? "المباراة خلصت تعادل!" : `الفائز: ${esc(s.teamAScore > s.teamBScore ? s.teamAName : s.teamBName)} 🏆`) : "شوف ترتيب المشاركين تحت."}</p>`;
          const speakKey = "ended:" + s.teamAScore + ":" + s.teamBScore;
          if (lastSpoken !== speakKey) {
            lastSpoken = speakKey;
            speak(isMatch
              ? `المباراة خلصت! ${s.teamAName} جاب ${s.teamAScore}، و${s.teamBName} جاب ${s.teamBScore}. ${s.teamAScore === s.teamBScore ? "تعادل!" : "والفائز هو " + (s.teamAScore > s.teamBScore ? s.teamAName : s.teamBName)}`
              : "البث خلص يا أبطال، عاش لكل اللي شارك!");
          }
        } else {
          const qs = mcqBlocks(s.subjectId, s.model);
          const q = qs[s.qIndex];
          if (q) {
            const totalAnswers = s.counts.reduce((a, c) => a + c, 0);
            h += `<p class="snote2">سؤال ${s.qIndex + 1} من ${s.qTotal} — جاوب ${totalAnswers} طالب</p>
              <div class="qtext">${esc(q[2])}</div><div class="opts">
              ${q[3].map((o, i) => {
                const pct = totalAnswers ? Math.round((s.counts[i] ?? 0) * 100 / totalAnswers) : 0;
                const cls = s.state === "reveal" && i === s.correctChoice ? "opt correct" : s.myChoice === i ? "opt picked" : "opt";
                return `<button type="button" class="${cls}" ${s.state !== "question" || s.myChoice >= 0 ? "disabled" : ""} onclick="srvAnswerLive(${i})">
                  <span class="txt">${esc(o)}</span>${s.state === "reveal" || s.myChoice >= 0 ? `<span class="liveBar"><i style="width:${pct}%"></i></span><span>${s.counts[i] ?? 0} إجابة (${pct}%)</span>` : ""}</button>`;
              }).join("")}</div>
              ${s.myChoice >= 0 && s.state === "question" ? '<p class="snote2">اتسجلت إجابتك، استنى إعلان الصح...</p>' : ""}
              ${s.state === "reveal" ? '<p class="snote2">الإجابة الصح متعلم عليها بالكحلي.</p>' : ""}`;
            if (s.state === "reveal") {
              const speakKey = "reveal:" + s.qIndex;
              if (lastSpoken !== speakKey) {
                lastSpoken = speakKey;
                speak(`الإجابة الصح: ${q[3][s.correctChoice] ?? ""}. ${isMatch ? `النتيجة دلوقتي ${s.teamAName} ${s.teamAScore}، ${s.teamBName} ${s.teamBScore}.` : ""}`);
              }
            }
          }
        }
        if (s.top.length) {
          h += `<h2 style="margin-top:1rem">🏆 ترتيب المشاركين</h2>` +
            s.top.map((t, i) => `<div class="leaderRow"><span class="rank">${i + 1}</span><span><b>${esc(t.name)}</b></span><span class="pct">${t.score} صح</span></div>`).join("");
        }
        if (isHost) {
          h += `<h2 style="margin-top:1rem">🎛 تحكم المنظم</h2><div class="toolGrid">
            <button type="button" class="toolBtn" onclick="srvControlLive('start')">ابدأ من الأول</button>
            <button type="button" class="toolBtn" onclick="srvControlLive('reveal')">اظهر الإجابة الصح</button>
            <button type="button" class="toolBtn" onclick="srvControlLive('next')">السؤال اللي بعده</button>
            <button type="button" class="toolBtn" onclick="srvControlLive('end')">انهي البث</button>
          </div>`;
        }
        el.innerHTML = h + "</section>";
        applyLang();
      } catch {}
    };
    refresh();
    every(refresh, 2500);
  }

  window.srvJoinLiveAs = async function (teamCode) {
    const msg = $("liveMsg");
    if (!srv.live) return;
    try {
      const res = await api.joinLive({
        code: srv.live.code, name: srv.live.name || srv.studentName() || "طالب",
        teamCode: teamCode || undefined,
      });
      if (!res.ok) { if (msg) msg.textContent = res.message; return; }
      srv.live.participantId = res.participantId;
      openLiveView();
    } catch { if (msg) msg.textContent = "معرفناش ندخلك البث دلوقتي، حاول تاني."; }
  };

  window.srvAnswerLive = async function (choice) {
    if (!srv.live?.participantId) return;
    try {
      const s = await api.getLive({ code: srv.live.code, participantId: srv.live.participantId });
      await api.answerLive({ code: srv.live.code, participantId: srv.live.participantId, qIndex: s.qIndex, choice });
      openLiveView();
    } catch {}
  };

  window.srvControlLive = async function (action) {
    if (!srv.live) return;
    try {
      if (srv.live.hostToken) {
        await api.controlMatch({ hostToken: srv.live.hostToken, code: srv.live.code, action });
      } else if (srv.adminToken) {
        const res = await api.controlLive({ adminToken: srv.adminToken, code: srv.live.code, action });
        if (!res.ok) {
          await api.controlMatch({ adminToken: srv.adminToken, code: srv.live.code, action });
        }
      }
    } catch {}
  };

  // ---------- admin ----------
  window.srvAdminOpen = function () {
    if (srv.adminToken) { openAdminView(); return; }
    setView(`<button class="back" onclick="srvGoHome()">→ الرئيسية</button>
      <h1>🛠 لوحة تحكم عبدالعزيز</h1>
      <section class="toolCard"><p class="snote2">دي لوحة صاحب الموقع، الدخول باليوزر والباسورد.</p>
      <div class="srvForm">
        <input id="adminUser" class="srvInput" type="text" placeholder="اليوزر" aria-label="يوزر الأدمن" dir="ltr" autocomplete="username">
        <input id="adminPass" class="srvInput" type="password" placeholder="الباسورد" aria-label="باسورد الأدمن" dir="ltr" autocomplete="current-password">
        <button type="button" class="toolBtn" onclick="srvAdminLogin()">ادخل لوحة التحكم</button>
        <p class="srvMsg" id="adminMsg" aria-live="polite"></p>
      </div></section>`);
  };

  window.srvAdminLogin = async function () {
    const msg = $("adminMsg");
    try {
      const res = await api.adminLogin({ username: val("adminUser"), password: val("adminPass") });
      if (!res.ok) { if (msg) msg.textContent = res.message; return; }
      srv.adminToken = res.token;
      LS.set("srvAdminToken", res.token);
      openAdminView();
    } catch { if (msg) msg.textContent = "معرفناش نسجّل دخول دلوقتي، حاول تاني."; }
  };

  function openAdminView() {
    setView(`<button class="back" onclick="srvGoHome()">→ الرئيسية</button>
      <h1>🛠 لوحة تحكم عبدالعزيز</h1><div id="adminView"><p class="sub">بنحمّل البيانات...</p></div>`);
    refreshAdmin();
  }

  async function refreshAdmin() {
    try {
      const d = await api.adminData({ adminToken: srv.adminToken });
      const el = $("adminView");
      if (!el) return;
      if (!d.ok) {
        srv.adminToken = ""; LS.del("srvAdminToken");
        el.innerHTML = '<p class="sub">جلسة الأدمن خلصت، سجّل دخول تاني من الرئيسية.</p>';
        return;
      }
      el.innerHTML = `
      <section class="toolCard"><h2>📊 أرقام الموقع</h2>
        <p class="snote2">طلاب مسجلين: <b>${d.students}</b> — نتائج: <b>${d.results}</b> — غرف: <b>${d.rooms}</b> — تيمات: <b>${d.teams}</b><br>
        زوار: <b>${d.visitors}</b> — تقييم الموقع: <b>${d.ratingCount ? d.ratingAvg + " من 5 (" + d.ratingCount + ")" : "لسه مفيش"}</b></p>
        <div class="toolGrid"><button type="button" class="toolBtn" onclick="srvAdminLogout()">تسجيل خروج الأدمن</button></div>
      </section>
      <section class="toolCard"><h2>📡 ابدأ بث مباشر لحل نموذج</h2>
        <div class="srvForm"><div class="srvRow">
          <select id="liveSubject" class="srvInput" aria-label="مادة البث">${subjectOptions()}</select>
          <select id="liveModel" class="srvInput" aria-label="نموذج البث">${modelOptions()}</select>
        </div>
        <button type="button" class="toolBtn" onclick="srvCreateLive()">اعمل بث وخد الكود</button>
        <p class="srvMsg" id="adminLiveMsg" aria-live="polite"></p></div>
        ${d.liveList.length ? "<h2>بثوث ومباريات</h2>" + d.liveList.map((l) => `<div class="leaderRow"><span><b dir="ltr">${esc(l.code)}</b><br>${esc(l.subjectName)} — النموذج ${ORD[l.model - 1]} — ${esc(l.state)}</span>
          <button type="button" class="miniBtn" onclick="srvAdminOpenLive('${esc(l.code)}')">افتح</button>
          <button type="button" class="miniBtn danger" onclick="srvAdminManage('endLive','${esc(l.code)}')">انهي</button></div>`).join("") : ""}
      </section>
      <section class="toolCard"><h2>🎓 أوائل الشهر (شهاداتهم)</h2>
        ${d.monthly.length ? d.monthly.map((r, i) => `<div class="leaderRow"><span class="rank">${i + 1}</span><span><b>${esc(r.name)}</b>${r.school ? " — " + esc(r.school) : ""}<br>${esc(r.subj)} — النموذج ${ORD[r.model - 1]}</span><span class="pct">${r.pct}%</span></div>`).join("") : '<p class="snote2">لسه مفيش نتائج الشهر ده.</p>'}
      </section>
      <section class="toolCard"><h2>🏆 أحدث النتائج</h2>
        ${d.recent.length ? d.recent.map((r) => `<div class="leaderRow"><span><b>${esc(r.name)}</b>${r.school ? " — " + esc(r.school) : ""}<br>${esc(r.subj)} — النموذج ${ORD[r.model - 1]} — ${r.right} من ${r.total}</span><span class="pct">${r.pct}%</span>
          <button type="button" class="miniBtn danger" onclick="srvAdminDeleteResult(${r.id})">احذف</button></div>`).join("") : '<p class="snote2">لسه مفيش نتائج.</p>'}
      </section>
      <section class="toolCard"><h2>👥 الغرف</h2>
        ${d.roomList.length ? d.roomList.map((r) => `<div class="leaderRow"><span><b>${esc(r.name)}</b> (<span dir="ltr">${esc(r.code)}</span>)<br>${esc(r.subjectName)} — النموذج ${ORD[r.model - 1]} — ${esc(r.hostName)} — ${r.members} عضو — ${r.status === "open" ? "مفتوحة" : "مقفولة"}</span>
          <button type="button" class="miniBtn" onclick="srvAdminManage('closeRoom','${esc(r.code)}')">اقفل</button>
          <button type="button" class="miniBtn danger" onclick="srvAdminManage('deleteRoom','${esc(r.code)}')">احذف</button></div>`).join("") : '<p class="snote2">لسه مفيش غرف.</p>'}
      </section>
      <section class="toolCard"><h2>🛡 التيمات</h2>
        ${d.teamList.length ? d.teamList.map((t) => `<div class="leaderRow">${teamLogoSpan(t)}<span><b>${esc(t.name)}</b> (<span dir="ltr">${esc(t.code)}</span>)<br>${t.members} عضو — ${t.weekPoints} نقطة الأسبوع ده</span>
          <button type="button" class="miniBtn danger" onclick="srvAdminManage('deleteTeam','${esc(t.code)}')">احذف</button></div>`).join("") : '<p class="snote2">لسه مفيش تيمات.</p>'}
      </section>
      <section class="toolCard"><h2>👨‍🏫 واجبات المدرسين</h2>
        ${d.assignmentList.length ? d.assignmentList.map((a) => `<div class="leaderRow"><span><b dir="ltr">${esc(a.code)}</b><br>${esc(a.teacherName)} — ${esc(a.subjectName)} النموذج ${ORD[a.model - 1]} — سلّم ${a.submissions} طالب</span></div>`).join("") : '<p class="snote2">لسه مفيش واجبات.</p>'}
      </section>`;
      applyLang();
    } catch {}
  }

  window.srvAdminLogout = function () {
    srv.adminToken = ""; LS.del("srvAdminToken"); goHome();
  };
  window.srvCreateLive = async function () {
    const msg = $("adminLiveMsg");
    try {
      const res = await api.createLive({
        adminToken: srv.adminToken,
        subjectId: val("liveSubject"), model: Number(val("liveModel")) || 1,
      });
      if (!res.ok) { if (msg) msg.textContent = res.message; return; }
      srv.live = { code: res.code, participantId: 0, name: "عبدالعزيز", hostToken: "" };
      openLiveView();
    } catch { if (msg) msg.textContent = "معرفناش نعمل البث دلوقتي، حاول تاني."; }
  };
  window.srvAdminOpenLive = function (code) {
    srv.live = { code, participantId: 0, name: "عبدالعزيز", hostToken: "" };
    openLiveView();
  };
  window.srvAdminManage = async function (action, code) {
    try {
      await api.adminManage({ adminToken: srv.adminToken, action, code });
      await srv.refreshBoard();
      refreshAdmin();
    } catch {}
  };
  window.srvAdminDeleteResult = async function (id) {
    try {
      await api.adminManage({ adminToken: srv.adminToken, action: "deleteResult", id });
      await srv.refreshBoard();
      refreshAdmin();
    } catch {}
  };

  // ---------- English UI toggle ----------
  const DICT = {
    "النماذج الاسترشادية": "Guidance Models",
    "منصة الطالب — تالتة إعدادي": "Student Platform — Grade 9",
    "جدول الامتحانات": "Exam Schedule",
    "العد التنازلي لامتحانات الشهادة الإعدادية": "Countdown to the Prep Certificate Exams",
    "رسالة النهارده": "Today's Message",
    "📚 النماذج الاسترشادية": "📚 Guidance Models",
    "🏆 أوائل حل النماذج": "🏆 Top Students",
    "🌟 لوحة الشرف الأسبوعية": "🌟 Weekly Honor Board",
    "👤 حساب لكل طالب": "👤 Student Account",
    "👥 غرفة مذاكرة جماعية وبث مباشر": "👥 Study Room & Live Broadcast",
    "🛡 التيمات ودوري الفرق": "🛡 Teams & Team League",
    "🏫 مسابقات المدارس": "🏫 School Competition",
    "🎓 أوائل الشهر وشهاداتهم": "🎓 Monthly Top & Certificates",
    "👨‍🏫 وضع المدرس": "👨‍🏫 Teacher Mode",
    "🌐 زوار الموقع وتقييم الطلبة": "🌐 Visitors & Student Rating",
    "🧰 أدوات المذاكرة": "🧰 Study Tools",
    "⏰ تذكير المذاكرة وتنبيهات الامتحانات": "⏰ Study Reminder & Exam Alerts",
    "💪 رسائل تشجيع": "💪 Encouragement",
    "🧮 حاسبة درجات الترم الأول من 140": "🧮 Grade Calculator (out of 140)",
    "💌 رسالة النهارده من عبدالعزيز": "💌 Today's Message from Abdelaziz",
    "🗺 خريطة تقدمك ونتيجتك المتوقعة": "🗺 Your Progress Map & Expected Result",
    "🔁 أهم الأسئلة المتكررة": "🔁 Most Repeated Questions",
    "🎮 لعبة أسئلة سريعة": "🎮 Quick Questions Game",
    "🤖 مساعد المذاكرة": "🤖 Study Assistant",
    "🎧 مذاكرة بالصوت بس": "🎧 Audio-Only Study",
    "▶ فيديوهات شرح": "▶ Explanation Videos",
    "📱 ثبّت الموقع كتطبيق": "📱 Install as App",
    "👥 ذاكر مع صاحبك": "👥 Study With a Friend",
    "اعمل حساب جديد": "Create Account",
    "عندي حساب، سجّل دخول": "I Have an Account, Log In",
    "تسجيل خروج": "Log Out",
    "📊 تقرير مستواك PDF": "📊 Your Level Report (PDF)",
    "اعمل غرفة مذاكرة": "Create Study Room",
    "ادخل الغرفة بالكود": "Join Room by Code",
    "ادخل البث / المباراة": "Join Broadcast / Match",
    "إنشاء تيم جديد": "Create New Team",
    "انضم للتيم بالكود": "Join Team by Code",
    "يوم": "Days", "ساعة": "Hours", "دقيقة": "Minutes", "ثانية": "Seconds",
    "→ كل المواد": "→ All Subjects",
    "→ الرئيسية": "→ Home",
    "الحل": "Solution", "إخفاء الحل": "Hide Solution",
    "تأكيد الإجابة": "Check Answer",
    "🔊 الشرح الصوتي": "🔊 Audio Explanation",
    "⏱ وضع تحدي ضد الوقت": "⏱ Time Challenge",
    "شارك نتيجتك على واتساب": "Share Result on WhatsApp",
    "تحدّى صاحبك بنفس النموذج": "Challenge a Friend",
    "نزّل نسخة الطباعة (PDF)": "Download Print Copy (PDF)",
    "سجّل اسمي في الأوائل": "Record My Name in Top Students",
    "🎓 شهادتي": "🎓 My Certificate",
    "اسحب الكتاب ولفّه بإيدك": "Drag the book to spin it",
    "الصف الثالث الإعدادي — الترم الأول 2026 / 2027": "Grade 9 — First Term 2026/2027",
  };
  const originals = new WeakMap();
  const stripEmoji = (t) => t.replace(/[\p{Extended_Pictographic}\uFE0F\u200D★☆✓✔✗✕⚠⏱▶ℹ]/gu, "").replace(/\s+/g, " ").trim();
  const DICT_AR = {}; const DICT_EN = {};
  for (const [ar, en] of Object.entries(DICT)) {
    DICT_AR[stripEmoji(ar)] = stripEmoji(en);
    DICT_EN[stripEmoji(en)] = stripEmoji(ar);
  }
  let applyingLang = false;
  function applyLang() {
    if (applyingLang) return;
    applyingLang = true;
    try {
      const en = srv.lang === "en";
      document.documentElement.lang = en ? "en" : "ar";
      document.documentElement.dir = en ? "ltr" : "rtl";
      const btn = $("langBtn");
      if (btn) btn.textContent = en ? "🌐 عربي" : "🌐 English";
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      for (const node of nodes) {
        if (!originals.has(node)) originals.set(node, node.nodeValue);
        const orig = originals.get(node);
        const trimmed = orig.trim();
        if (!en) {
          if (node.nodeValue !== orig) node.nodeValue = orig;
          else if (DICT_EN[trimmed]) node.nodeValue = orig.replace(trimmed, DICT_EN[trimmed]);
          continue;
        }
        const enText = DICT[trimmed] ? stripEmoji(DICT[trimmed]) : DICT_AR[stripEmoji(trimmed)];
        if (enText) node.nodeValue = orig.replace(trimmed, enText);
      }
    } finally { applyingLang = false; }
  }
  window.srvToggleLang = function () {
    srv.lang = srv.lang === "en" ? "ar" : "en";
    LS.set("srvLang", srv.lang); srv.syncState();
    applyLang();
  };
  window.srvGo = function (id) {
    const el = $(id);
    if (!el) return;
    const panel = el.closest(".tabPanel") as HTMLElement | null;
    if (panel && panel.hidden && typeof window.openPanel === "function") {
      window.openPanel(panel.id);
      setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  window.srvGoHome = function () { goHome(); };


  // ---------- platform sections ----------
  function subjButtons(fnName) {
    return `<div class="toolGrid">${subjects().map((x) =>
      `<button type="button" class="toolBtn" onclick="${fnName}('${x.id}')">${esc(x.name)}</button>`).join("")}</div>`;
  }
  window.srvOpenSubject = function (id) { clearTimers(); srv.legacy?.renderSubject(id); };

  function renderPlatformSections() {
    const news = $("newsWrap");
    if (news && !news.innerHTML) {
      news.innerHTML = `<section class="toolCard" aria-label="أخبار التعليم والامتحانات"><h2>📰 أخبار التعليم والامتحانات</h2>
        <p class="snote2">آخر أخبار امتحانات الشهادة الإعدادية من مصادر إخبارية حقيقية، دوس على الخبر يفتح من مصدره.</p>
        <div id="newsList"><p class="snote2">بنحمّل آخر الأخبار...</p></div></section>`;
      api.getEducationNews({}).then((res) => {
        const el = $("newsList");
        if (!el) return;
        el.innerHTML = res.ok && res.items.length
          ? res.items.map((n) => `<div class="leaderRow"><span><a href="${esc(n.url)}" target="_blank" rel="noopener"><b>${esc(n.title)}</b></a><br>${esc(n.snippet)}</span><span class="pct">${esc(n.source)}${n.publishedAt ? "<br>" + esc(n.publishedAt) : ""}</span></div>`).join("")
          : '<p class="snote2">معرفناش نجيب أخبار دلوقتي، حاول تاني بعد شوية. جدول الامتحانات المؤكد موجود فوق في المنصة.</p>';
        applyLang();
      }).catch(() => {
        const el = $("newsList");
        if (el) el.innerHTML = '<p class="snote2">معرفناش نجيب أخبار دلوقتي، حاول تاني بعد شوية.</p>';
      });
    }
    const lessons = $("lessonsWrap");
    if (lessons) lessons.innerHTML = `<section class="toolCard" aria-label="دروس وشرح"><h2>🎬 دروس وشرح</h2>
      <p class="snote2">شرح كل مادة بالفيديو والتيك توك والمساعد، وملخصات القوانين جوه صفحة كل مادة.</p>
      <div class="toolGrid">
        <button type="button" class="toolBtn" onclick="renderVideos()">▶ فيديوهات شرح يوتيوب</button>
        <button type="button" class="toolBtn" onclick="srvGo('tiktokWrap')">🎵 أساتذة تيك توك</button>
        <button type="button" class="toolBtn" onclick="renderAssistant()">🤖 مساعد المذاكرة</button>
        <button type="button" class="toolBtn" onclick="renderVoice()">🎧 مذاكرة بالصوت بس</button>
      </div>
      <p class="snote2">📖 مكتبة الملخصات: اختار المادة وهتلاقي ملخص القوانين وأهم النقاط وملخص ليلة الامتحان في أول صفحتها.</p>
      ${subjButtons("srvOpenSubject")}</section>`;
    const bank = $("bankWrap");
    if (bank) bank.innerHTML = `<section class="toolCard" aria-label="بنك الأسئلة"><h2>🗄 بنك الأسئلة</h2>
      <p class="snote2">أسئلة من النماذج الاسترشادية نفسها (3000 سؤال)، اختار المادة وهتفتح صفحة أسئلتها لوحدها تحل وتتأكد.</p>
      ${subjButtons("srvBankQuestion")}
      <div id="bankQ" style="margin-top:.8rem"></div>
      <div class="toolGrid" style="margin-top:.8rem">
        <button type="button" class="toolBtn" onclick="srvBankTopic('maps')">🗺 خرائط الدراسات</button>
        <button type="button" class="toolBtn" onclick="srvBankTopic('experiments')">🧪 تجارب العلوم</button>
        <button type="button" class="toolBtn" onclick="srvBankTopic('grammar')">📝 قواعد النحو</button>
        <button type="button" class="toolBtn" onclick="srvBankTopic('vocab')">🔤 كلمات إنجليزي</button>
        <button type="button" class="toolBtn" onclick="srvBankTopic('laws')">📐 قوانين رياضيات</button>
        <button type="button" class="toolBtn" onclick="srvBankTopic('geometry')">✏️ رسومات هندسة</button>
        <button type="button" class="toolBtn" onclick="srvBankTopic('dates')">📅 تواريخ الدراسات</button>
      </div>
      <div id="bankTopic" style="margin-top:.8rem"></div></section>`;
    const prizes = $("prizesWrap");
    if (prizes) prizes.innerHTML = `<section class="toolCard" aria-label="مسابقات وجوائز افتراضية"><h2>🏅 مسابقات وجوائز افتراضية</h2>
      <p class="snote2">جوائز افتراضية جوه الموقع: كأس بطل الأسبوع للتيمات، شهادات أوائل الشهر، شارات الإنجاز في حسابك، ولوحة الشرف الأسبوعية. كلها بتتحسب من نتائجك الحقيقية على السيرفر.</p>
      <div class="toolGrid">
        <button type="button" class="toolBtn" onclick="srvGo('teamWrap')">🏆 دوري الفرق وكأس الأسبوع</button>
        <button type="button" class="toolBtn" onclick="srvGo('monthlyWrap')">🎓 شهادات أوائل الشهر</button>
        <button type="button" class="toolBtn" onclick="startGame()">🎮 لعبة أسئلة سريعة بالنقاط</button>
        <button type="button" class="toolBtn" onclick="srvGo('accountWrap')">🏅 شاراتك ومكافآتك</button>
      </div></section>`;
    const tips = $("tipsWrap");
    if (tips) tips.innerHTML = `<section class="toolCard" aria-label="نصائح للمذاكرة"><h2>💡 نصائح للمذاكرة</h2>
      <div class="encGrid">
        <div class="encCard">حل نموذج واحد كل يوم بتركيز أحسن من خمسة وانت سرحان.</div>
        <div class="encCard">بعد كل نموذج، راجع غلطاتك واكتب سبب الغلط: معلومة ناقصة ولا تسرّع؟</div>
        <div class="encCard">ابدأ بالمادة الصعبة وانت صاحي، وسيب السهل لآخر اليوم.</div>
        <div class="encCard">نام كويس ليلة الامتحان، المخ بيفتكر أحسن بعد نوم كفاية.</div>
        <div class="encCard">علّم على الأسئلة الصعبة بالنجمة وارجعلها في المراجعة السريعة.</div>
        <div class="encCard">ذاكر مع صحابك في غرفة مذاكرة، الشرح لغيرك بيثبّت المعلومة عندك.</div>
      </div></section>`;
    const night = $("nightWrap");
    if (night) night.innerHTML = `<section class="toolCard" aria-label="مراجعات ليلة الامتحان والأسئلة المتوقعة"><h2>🌙 مراجعات ليلة الامتحان وأسئلة متوقعة</h2>
      <p class="snote2">مراجعة ليلة الامتحان لكل مادة جوه صفحتها، والأسئلة المتوقعة هنا هي الأسئلة المتكررة فعلًا في النماذج الاسترشادية (مش توقع رسمي من الوزارة).</p>
      ${subjButtons("srvOpenSubject")}
      <div class="toolGrid" style="margin-top:.8rem">
        <button type="button" class="toolBtn" onclick="renderRepeated()">🔁 أهم الأسئلة المتكررة في النماذج</button>
      </div></section>`;
    renderGov();
    applyLang();
  }

  function renderGov() {
    const w = $("govWrap");
    if (!w) return;
    const rows = srv.board.governorates ?? [];
    w.innerHTML = `<section class="toolCard" aria-label="أوائل المحافظات"><h2>🗺 أوائل المحافظات</h2>
      <p class="snote2">ترتيب المحافظات من نتائج طلابها المسجلة على السيرفر. اختار محافظتك في حسابك أو وانت بتسجل نتيجتك عشان تتحسب لمحافظتك.</p>
      ${srv.board.loading ? '<p class="snote2">بنحمّل أوائل المحافظات...</p>'
        : !rows.length ? '<p class="snote2">لسه مفيش نتائج بمحافظات، سجّل نتيجتك واختار محافظتك وابقى أول واحد.</p>'
        : rows.map((g, i) => `<div class="leaderRow"><span class="rank">${i + 1}</span><span><b>${esc(g.governorate)}</b><br>${g.count} نتيجة — متوسط ${g.avg}% — أعلى طالب: ${esc(g.topName)}</span><span class="pct">${g.best}%</span></div>`).join("")}
      </section>`;
    applyLang();
  }

  // question bank from the models content itself
  function bankPool(subjectId) {
    const models = srv.legacy?.DATA?.models?.[subjectId] ?? [];
    const pool = [];
    models.forEach((blocks, mi) => blocks.forEach((b) => {
      if (b[0] === "q" && b[3] && b[3].length === 4 && b[4] >= 0 && b[2]) {
        pool.push({ model: mi + 1, q: b });
      }
    }));
    return pool;
  }
  window.srvBankBack = function () {
    goHome();
    setTimeout(() => window.openPanel?.("panel-bank"), 60);
  };
  window.srvBankQuestion = function (subjectId) {
    const pool = bankPool(subjectId);
    const subj = subjects().find((x) => x.id === subjectId);
    if (srv._bankSubject !== subjectId) {
      srv._bankSubject = subjectId;
      srv._bankScore = { right: 0, done: 0 };
    }
    if (!pool.length) {
      setView(`<button class="back" onclick="srvBankBack()">→ مواد بنك الأسئلة</button>
        <h1>🗄 بنك أسئلة ${esc(subj?.name ?? "")}</h1>
        <p class="sub">مفيش أسئلة اختيار في المادة دي في البنك.</p>`);
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    srv._bankPick = pick;
    const sc = srv._bankScore;
    setView(`<button class="back" onclick="srvBankBack()">→ مواد بنك الأسئلة</button>
      <h1>🗄 بنك أسئلة ${esc(subj?.name ?? "")}</h1>
      <p class="sub">أسئلة اختيار من نماذج المادة نفسها، حل واتأكد على طول.${sc.done ? ` نتيجتك في البنك لحد دلوقتي: ${sc.right} صح من ${sc.done}.` : ""}</p>
      <section class="toolCard"><div class="q" style="margin:0">
      <p class="snote2">من النموذج ${ORD[pick.model - 1]}، سؤال ${esc(pick.q[1])}</p>
      <div class="qtext">${esc(pick.q[2])}</div>
      <div class="opts">${pick.q[3].map((o, i) =>
        `<button type="button" class="opt" onclick="srvBankAnswer(this,${i})"><span class="txt">${esc(o)}</span></button>`).join("")}</div>
      <div class="feedback" id="bankFb"></div>
      <div class="ansrow">
        <button type="button" class="checkbtn" onclick="srvBankQuestion('${subjectId}')">سؤال تاني من البنك</button>
        <button type="button" class="solbtn" onclick="srvBankBack()">ارجع للمواد</button>
      </div></div></section>`);
    if (srv.legacy?.autoReadOn?.()) speak(pick.q[2]);
  };
  window.srvBankAnswer = function (btn, i) {
    const pick = srv._bankPick;
    if (!pick) return;
    const right = i === pick.q[4];
    btn.closest(".opts")?.querySelectorAll(".opt").forEach((o, idx) => {
      o.disabled = true;
      if (idx === pick.q[4]) o.classList.add("correct");
    });
    if (!right) btn.classList.add("wrong");
    const fb = $("bankFb");
    if (fb) {
      fb.className = "feedback show " + (right ? "ok" : "no");
      fb.textContent = right ? "✓ إجابة صح، أحسنت!" : "✗ إجابة غلط، الصح متعلم عليها بالكحلي. الحل: " + (pick.q[5] ?? "");
    }
    if (srv._bankScore) {
      srv._bankScore.done++;
      if (right) srv._bankScore.right++;
    }
    if (right) speak("إجابة صح يا بطل!");
  };
  window.srvBankTopic = function (topic) {
    const el = $("bankTopic");
    if (!el) return;
    const DATA = srv.legacy?.DATA;
    if (!DATA) return;
    let title = "", items = [];
    if (topic === "maps") {
      title = "🗺 خرائط الدراسات";
      (DATA.models.social ?? []).forEach((blocks, mi) => blocks.forEach((b) => {
        if (b[0] === "q" && b[6]) items.push({ model: mi + 1, q: b });
      }));
      el.innerHTML = `<h2>${title}</h2><p class="snote2">دي أسئلة الدراسات اللي في النماذج الأصلية معاها خريطة أو رسم، والموقع مكتوب نصيًا من غير صور، فجمعناها لك هنا بحلولها عشان تراجعها مع خريطة الكتاب.</p>` +
        items.slice(0, 15).map((it) => `<div class="starItem"><div class="starGo" style="cursor:default"><b>النموذج ${ORD[it.model - 1]} — سؤال ${esc(it.q[1])}:</b><br>${esc(String(it.q[2]).slice(0, 300))}<br><b>الحل:</b> ${esc(String(it.q[5] ?? "").slice(0, 300))}</div></div>`).join("");
    } else if (topic === "experiments") {
      title = "🧪 تجارب العلوم";
      (DATA.models.science ?? []).forEach((blocks, mi) => blocks.forEach((b) => {
        if (b[0] === "q" && /تجربة|نشاط|لاحظ|استنتج|علل|بم تفسر/.test(b[2] ?? "")) items.push({ model: mi + 1, q: b });
      }));
      el.innerHTML = `<h2>${title}</h2><p class="snote2">أسئلة التجارب والأنشطة والتعليل من نماذج العلوم نفسها بحلولها.</p>` +
        items.slice(0, 15).map((it) => `<div class="starItem"><div class="starGo" style="cursor:default"><b>النموذج ${ORD[it.model - 1]} — سؤال ${esc(it.q[1])}:</b><br>${esc(String(it.q[2]).slice(0, 300))}<br><b>الحل:</b> ${esc(String(it.q[5] ?? "").slice(0, 300))}</div></div>`).join("");
    } else {
      title = "📝 قواعد النحو";
      (DATA.models.arabic ?? []).forEach((blocks, mi) => blocks.forEach((b) => {
        if (b[0] === "q" && /المنادى|المشتقات|اسم الفاعل|اسم المفعول|صيغة المبالغة|أعرب|إعراب|النعت|التوكيد|العطف|البدل/.test(b[2] ?? "")) items.push({ model: mi + 1, q: b });
      }));
      el.innerHTML = `<h2>${title}</h2><p class="snote2">أسئلة النحو (المنادى والمشتقات والتوابع والإعراب) من نماذج اللغة العربية بحلولها، وملخص القوانين في صفحة المادة.</p>` +
        items.slice(0, 15).map((it) => `<div class="starItem"><div class="starGo" style="cursor:default"><b>النموذج ${ORD[it.model - 1]} — سؤال ${esc(it.q[1])}:</b><br>${esc(String(it.q[2]).slice(0, 300))}<br><b>الحل:</b> ${esc(String(it.q[5] ?? "").slice(0, 300))}</div></div>`).join("");
    }
    if (topic === "vocab") {
      title = "🔤 كلمات إنجليزي";
      (DATA.models.english ?? []).forEach((blocks, mi) => blocks.forEach((b) => {
        if (b[0] === "q" && /choose|word|meaning|opposite|synonym|antonym/i.test(b[2] ?? "")) items.push({ model: mi + 1, q: b });
      }));
      el.innerHTML = `<h2>${title}</h2><p class="snote2">أسئلة الكلمات والمعاني من نماذج اللغة الإنجليزية نفسها بحلولها.</p>` +
        items.slice(0, 15).map((it) => `<div class="starItem"><div class="starGo" style="cursor:default"><b>النموذج ${ORD[it.model - 1]} — سؤال ${esc(it.q[1])}:</b><br>${esc(String(it.q[2]).slice(0, 300))}<br><b>الحل:</b> ${esc(String(it.q[5] ?? "").slice(0, 300))}</div></div>`).join("");
    } else if (topic === "laws") {
      title = "📐 قوانين رياضيات";
      const laws = srv.legacy?.SUMMARIES?.math ?? [];
      el.innerHTML = `<h2>${title}</h2><p class="snote2">ملخص قوانين وأهم نقاط الرياضيات من ملخص المادة في الموقع.</p><ul>` +
        laws.map((t) => `<li style="line-height:1.9;font-weight:700">${esc(t)}</li>`).join("") + "</ul>";
      items = laws;
    } else if (topic === "geometry") {
      title = "✏️ رسومات هندسة";
      ["math", "mathen"].forEach((sid) => (DATA.models[sid] ?? []).forEach((blocks, mi) => blocks.forEach((b) => {
        if (b[0] === "q" && b[6]) items.push({ model: mi + 1, q: b });
      })));
      el.innerHTML = `<h2>${title}</h2><p class="snote2">أسئلة الهندسة اللي في النماذج الأصلية معاها رسم أو شكل، والموقع مكتوب نصيًا من غير صور، فجمعناها بحلولها تراجعها مع رسومات الكتاب.</p>` +
        items.slice(0, 15).map((it) => `<div class="starItem"><div class="starGo" style="cursor:default"><b>النموذج ${ORD[it.model - 1]} — سؤال ${esc(it.q[1])}:</b><br>${esc(String(it.q[2]).slice(0, 300))}<br><b>الحل:</b> ${esc(String(it.q[5] ?? "").slice(0, 300))}</div></div>`).join("");
    } else if (topic === "dates") {
      title = "📅 تواريخ الدراسات";
      (DATA.models.social ?? []).forEach((blocks, mi) => blocks.forEach((b) => {
        if (b[0] === "q" && /(1[0-9]{3}|20[0-9]{2}|عام|سنة|تاريخ|معاهدة|ثورة|حرب)/.test((b[2] ?? "") + " " + (b[5] ?? ""))) items.push({ model: mi + 1, q: b });
      }));
      el.innerHTML = `<h2>${title}</h2><p class="snote2">أسئلة التواريخ والأحداث من نماذج الدراسات الاجتماعية نفسها بحلولها.</p>` +
        items.slice(0, 15).map((it) => `<div class="starItem"><div class="starGo" style="cursor:default"><b>النموذج ${ORD[it.model - 1]} — سؤال ${esc(it.q[1])}:</b><br>${esc(String(it.q[2]).slice(0, 300))}<br><b>الحل:</b> ${esc(String(it.q[5] ?? "").slice(0, 300))}</div></div>`).join("");
    }
    if (!items.length) el.innerHTML = `<h2>${title}</h2><p class="snote2">لسه مفيش أسئلة متجمعة هنا.</p>`;
    applyLang();
  };

  // ---------- wiring ----------
  srv.bindLegacy = function (legacy) { srv.legacy = legacy; };
  srv.afterRender = function () {
    renderAccount();
    renderRoomCard();
    renderTeamCard();
    renderSchools();
    renderMonthly();
    renderTeacher();
    renderTiktok();
    renderPlatformSections();
    renderSiteCard();
    applyLang();
    // visitor counter + board + account
    api.pingVisit({ visitorId }).then((r) => {
      srv.board.visitors = r.visitors;
      renderSiteCard();
      srv.legacy?.refreshVisitors?.();
    }).catch(() => {});
    srv.refreshBoard();
    loadProgress();
    loadMe();
    // exam-soon notification once a day while open
    const examStart = Date.UTC(2027, 0, 14, 7, 0, 0);
    const diff = examStart - Date.now();
    if (diff > 0 && diff <= 48 * 3600000 && LS.get("srvExamNotified") !== new Date().toDateString()) {
      LS.set("srvExamNotified", new Date().toDateString());
      srv.notify("الامتحانات قربت يا بطل!", "أول امتحان بعد أقل من يومين، راجع على خفيف ونام كويس.");
    }
    // re-apply language after legacy re-renders (home/subject/model)
    const view = $("view");
    if (view && !srv._observed) {
      srv._observed = true;
      let queued = false;
      const obs = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        setTimeout(() => {
          queued = false;
          // refill server sections when home re-rendered with empty wraps
          if ($("accountWrap") && !$("accountWrap").innerHTML) {
            renderAccount(); renderRoomCard(); renderTeamCard();
            renderSchools(); renderMonthly(); renderTeacher(); renderTiktok(); renderPlatformSections(); renderSiteCard();
          }
          applyLang();
        }, 60);
      });
      obs.observe(view, { childList: true });
    }
  };

  return srv;
}
