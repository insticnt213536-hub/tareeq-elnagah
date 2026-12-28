// Platform shell: the black intro (spinning gold star, «طريق النجاح» typed
// letter by letter with typing clicks, then a gradual fade-out), the
// Home/Developer tabs on top, a glass bottom navigation (Home / Profile /
// Setting / Team) with black line icons, and the main view the ported site
// renders into. All content and server features live in legacy.ts /
// server-features.ts. The intro is fully self-contained here — inline black
// background and its own classes — so no old intro styling or logic remains
// anywhere for it to fall back to.
import { useEffect, useRef, useState } from "react";
import { SafeAreaTopScrim } from "./safe-area";
// @ts-ignore - plain-JS ported module
import { initLegacy } from "./legacy";
// @ts-ignore - plain-JS module
import { createSrv } from "./server-features";

declare global {
  interface Window {
    showTab?: (t: string) => void;
    showBottomTab?: (t: string) => void;
    toggleFocus?: () => void;
  }
}

// Black line icons (stroke = currentColor) instead of emojis, so the
// navigation reads like a modern app.
function NavIcon({ paths }: { paths: string[] }) {
  return (
    <svg className="navIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((d, i) => (d.startsWith("circle:")
        ? <circle key={i} cx={d.split(":")[1]} cy={d.split(":")[2]} r={d.split(":")[3]} />
        : <path key={i} d={d} />))}
    </svg>
  );
}

const ICONS = {
  home: ["M3 10.5 12 3l9 7.5", "M5 9.5V21h14V9.5", "M9.5 21v-6h5v6"],
  code: ["M8 6 3 12l5 6", "M16 6l5 6-5 6"],
  profile: ["circle:12:8:4", "M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"],
  setting: ["M4 7h9", "M19 7h1", "circle:16:7:2.2", "M4 17h3", "M13 17h7", "circle:10:17:2.2"],
  team: ["circle:9:8:3.5", "M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5",
    "M16 5.2a3.5 3.5 0 0 1 0 6.6", "M18.5 15.3c1.6.7 2.6 2.2 3 4.7"],
};

const BOTTOM_TABS = [
  { id: "home", label: "Home", aria: "Home — الرئيسية", icon: ICONS.home },
  { id: "profile", label: "Profile", aria: "Profile — حسابك وشاراتك", icon: ICONS.profile },
  { id: "setting", label: "Setting", aria: "Setting — إعدادات الموقع", icon: ICONS.setting },
  { id: "team", label: "Team", aria: "Team — التيمات والدوري", icon: ICONS.team },
] as const;

const INTRO_NAME = "طريق النجاح";

function BlackIntro() {
  const [typed, setTyped] = useState("");
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);
  const audioRef = useRef<{ ctx: AudioContext; master: GainNode } | null>(null);
  const timersRef = useRef<number[]>([]);
  const closedRef = useRef(false);

  // Typing clicks need a user gesture before the browser lets audio run,
  // so the context is created/resumed on the first touch of the intro.
  function initAudio() {
    try {
      if (!audioRef.current) {
        const AC = window.AudioContext
          || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        const master = ctx.createGain();
        master.gain.value = 0.95;
        master.connect(ctx.destination);
        audioRef.current = { ctx, master };
      }
      const { ctx } = audioRef.current;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    } catch {
      audioRef.current = null;
    }
  }

  function keyClick() {
    const audio = audioRef.current;
    if (!audio || audio.ctx.state !== "running") return;
    const { ctx, master } = audio;
    const t = ctx.currentTime;
    const dur = 0.04;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1700 + Math.random() * 1400;
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.34, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
  }

  function close() {
    if (closedRef.current) return;
    closedRef.current = true;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setTyped(INTRO_NAME);
    setFading(true);
    document.body.style.overflow = "";
    timersRef.current.push(window.setTimeout(() => {
      setGone(true);
      const audio = audioRef.current;
      if (audio) void audio.ctx.close().catch(() => {});
    }, 950));
  }

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setTyped(INTRO_NAME);
      timersRef.current.push(window.setTimeout(close, 700));
    } else {
      let i = 0;
      const step = () => {
        if (closedRef.current) return;
        i += 1;
        setTyped(INTRO_NAME.slice(0, i));
        keyClick();
        if (i < INTRO_NAME.length) {
          const ch = INTRO_NAME.charAt(i - 1);
          timersRef.current.push(
            window.setTimeout(step, ch === " " ? 90 : 170 + Math.random() * 70),
          );
        } else {
          timersRef.current.push(window.setTimeout(close, 1000));
        }
      };
      timersRef.current.push(window.setTimeout(step, 350));
    }
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      document.body.style.overflow = "";
    };
    // Runs once on mount; close/keyClick read only refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (gone) return null;

  return (
    <div
      className={`blackIntro${fading ? " blackIntroFading" : ""}`}
      style={{ background: "#000" }}
      role="dialog"
      aria-label="طريق النجاح — الصف الثالث الإعدادي"
      onPointerDown={initAudio}
    >
      <div className="blackIntroStars" aria-hidden="true"></div>
      <div className="blackIntroStar" aria-hidden="true">
        <svg viewBox="0 0 100 100">
          <path d="M50 4 L61.8 36.6 L96 38.2 L68.6 59.4 L78.2 92.6 L50 73.4 L21.8 92.6 L31.4 59.4 L4 38.2 L38.2 36.6 Z" fill="#ffd34d" stroke="#e8a90c" strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
      </div>
      <div className="blackIntroName" aria-hidden="true">
        <span>{typed}</span>
        <span className="blackIntroCaret"></span>
      </div>
      <p className="blackIntroHint" aria-live="polite">الصف الثالث الإعدادي</p>
      <button
        className="blackIntroSkip"
        type="button"
        onClick={() => {
          initAudio();
          close();
        }}
      >
        تخطي
      </button>
    </div>
  );
}

export function App() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    initLegacy(createSrv());
  }, []);

  return (
    <div dir="rtl">
      <SafeAreaTopScrim backgroundColor="#000000" />
      <BlackIntro />
      <nav className="top" aria-label="التنقل الرئيسي">
        <div className="tabBar" role="tablist" aria-label="Home و Developer">
          <button className="tab on" id="tabHome" type="button" role="tab" aria-selected="true" onClick={() => window.showTab?.("home")}>
            <NavIcon paths={ICONS.home} /> Home
          </button>
          <button className="tab" id="tabDev" type="button" role="tab" aria-selected="false" onClick={() => window.showTab?.("dev")}>
            <NavIcon paths={ICONS.code} /> Developer
          </button>
        </div>
      </nav>
      <button className="focusExit" type="button" onClick={() => window.toggleFocus?.()}>
        اخرج من وضع التركيز
      </button>
      <div id="remindBanner" hidden>
        <div id="remindText"></div>
        <button
          type="button"
          onClick={() => {
            const b = document.getElementById("remindBanner");
            if (b) b.hidden = true;
          }}
        >
          تمام، هذاكر
        </button>
      </div>
      <main className="wrap" id="view"></main>
      <nav className="bottomNav" aria-label="التنقل الأساسي">
        <div className="bottomNavInner" role="tablist" aria-label="Home و Profile و Setting و Team">
          {BOTTOM_TABS.map((t) => (
            <button key={t.id} id={`bottom-${t.id}`} type="button" role="tab"
              className={`bottomTab${t.id === "home" ? " on" : ""}`}
              aria-selected={t.id === "home" ? "true" : "false"}
              aria-label={t.aria}
              onClick={() => window.showBottomTab?.(t.id)}>
              <NavIcon paths={t.icon} />
              <span dir="ltr">{t.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
