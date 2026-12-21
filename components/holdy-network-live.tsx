"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";

const DESIGN_W = 760;
const DESIGN_H = 310;

// One story loop = 9s (--T):
//  0%  Cloudflare reaches the left end of its orbit and hands data to DeepSeek
//  10% DeepSeek sends data chips to Holdy (orb pulses)
//  36% Holdy sends an image to Gemini (Gemini flashes)
//  57% Gemini analyzes the image (scan line + detection boxes)
//  74% Gemini sends the text answer back to Holdy (orb pulses)
const CSS = `
.hn-wrap{position:relative;width:100%;max-width:760px;margin:36px auto 18px;overflow:hidden;border-radius:20px;border:1px solid rgba(139,92,246,.28);background:radial-gradient(ellipse at 50% 48%,rgba(99,60,220,.28),transparent 58%),linear-gradient(180deg,#050816,#080a22 55%,#040612);box-shadow:0 0 70px rgba(124,58,237,.16);user-select:none;box-sizing:border-box}
.hn-canvas{--T:9s;position:absolute;left:0;top:0;width:760px;height:310px;transform-origin:0 0;pointer-events:none;font-family:system-ui,-apple-system,Segoe UI,sans-serif}
.hn-code{position:absolute;left:0;top:0;width:760px;height:310px;display:flex;flex-direction:column;justify-content:space-around;padding:10px 0;box-sizing:border-box;opacity:.07;-webkit-mask-image:linear-gradient(90deg,transparent,#000 15%,#000 85%,transparent);mask-image:linear-gradient(90deg,transparent,#000 15%,#000 85%,transparent)}
.hn-code-row{display:flex;width:max-content;white-space:nowrap;font:11px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.04em;color:#67e8f9;animation:hn-code 4s linear infinite}
.hn-code-row span{padding-right:30px}
.hn-code-row.rev{color:#c4b5fd;animation-direction:reverse;animation-duration:3.2s}
@keyframes hn-code{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.hn-head{position:absolute;left:20px;top:14px;display:flex;align-items:center;gap:8px;font:700 11px/1 system-ui,sans-serif;letter-spacing:.16em;color:#67e8f9}
.hn-dot{width:8px;height:8px;border-radius:50%;background:#22d3ee;box-shadow:0 0 10px #22d3ee;animation:hn-blink 1.6s ease-in-out infinite}
@keyframes hn-blink{0%,100%{opacity:.45}50%{opacity:1}}
.hn-ring{position:absolute;left:50px;top:40px;width:660px;height:220px;box-sizing:border-box;border-radius:50%;border:1px dashed rgba(56,189,248,.35);z-index:1}
.hn-wave{position:absolute;top:138px;width:118px;height:24px;overflow:visible;z-index:2}
.hn-wave.l{left:205px}
.hn-wave.r{left:438px}
.hn-wave path{fill:none;stroke-width:2;stroke-linecap:round;stroke-dasharray:5 7;animation:hn-flow 1.1s linear infinite}
@keyframes hn-flow{to{stroke-dashoffset:-24}}
.hn-chip{position:absolute;display:grid;place-items:center;opacity:0;z-index:3;animation:hn-run var(--T) linear infinite}
.hn-chip.code{left:207px;top:141px;width:28px;height:18px;border-radius:5px;border:1px solid #67e8f9;background:rgba(6,182,212,.22);box-shadow:0 0 10px rgba(34,211,238,.8);font:700 10px/1 ui-monospace,Menlo,monospace;color:#a5f3fc}
.hn-chip.img{left:416px;top:139px;width:30px;height:22px;border-radius:5px;border:1px solid rgba(216,180,254,.95);box-shadow:0 0 10px rgba(168,85,247,.8);background:radial-gradient(circle at 72% 30%,#fef9c3 0 2px,transparent 2.6px),linear-gradient(to top,#3b0764 0 32%,transparent 33%),linear-gradient(160deg,#38bdf8,#7c3aed)}
@keyframes hn-run{0%{opacity:0;transform:translateX(0) scale(.7)}2%{opacity:1;transform:translateX(8px) scale(1)}11%{opacity:1;transform:translateX(108px) scale(1)}14%{opacity:0;transform:translateX(128px) scale(.6)}100%{opacity:0;transform:translateX(128px) scale(.6)}}
.hn-hand{position:absolute;left:70px;top:144px;width:12px;height:12px;border-radius:50%;background:#fb923c;box-shadow:0 0 12px 3px rgba(249,115,22,.9);opacity:0;z-index:5;animation:hn-hand var(--T) linear infinite}
@keyframes hn-hand{0%,1.5%{opacity:0;transform:translateX(0)}2.5%{opacity:1;transform:translateX(2px)}6%{opacity:1;transform:translateX(70px)}7.5%,100%{opacity:0;transform:translateX(80px)}}
.hn-node{position:absolute;top:127px;width:46px;height:46px;display:grid;place-items:center;border-radius:13px;background:rgba(15,23,42,.9);border:1px solid rgba(103,232,249,.4);box-shadow:0 0 14px rgba(56,189,248,.25);z-index:4;animation:hn-flash var(--T) linear infinite,hn-bob 3.4s ease-in-out infinite}
.hn-node img{width:28px;height:28px;display:block}
.hn-ds{left:157px;animation-delay:calc(var(--T)*.06),0s}
.hn-gm{left:557px;animation-delay:calc(var(--T)*.54),-1.7s}
@keyframes hn-bob{0%,100%{translate:0 -5px}50%{translate:0 5px}}
@keyframes hn-flash{0%{box-shadow:0 0 14px rgba(56,189,248,.25);border-color:rgba(103,232,249,.4);transform:scale(1)}3%{box-shadow:0 0 34px rgba(34,211,238,.95);border-color:#a5f3fc;transform:scale(1.14)}12%,100%{box-shadow:0 0 14px rgba(56,189,248,.25);border-color:rgba(103,232,249,.4);transform:scale(1)}}
.hn-label{position:absolute;width:120px;text-align:center;font:600 12px/1 system-ui,-apple-system,sans-serif;color:#e2e8f0;text-shadow:0 0 10px rgba(0,0,0,.8);z-index:4}
.hn-label.ds{left:120px;top:182px;animation:hn-bob 3.4s ease-in-out infinite}
.hn-label.gm{left:520px;top:182px;animation:hn-bob 3.4s ease-in-out -1.7s infinite}
.hn-label.hy{left:320px;top:210px;font-size:14px;letter-spacing:.22em;font-weight:700;color:#ede9fe}
.hn-holdy{position:absolute;left:324px;top:94px;width:112px;height:112px;z-index:4;animation:hn-orbpulse var(--T) linear infinite}
@keyframes hn-orbpulse{0%,20%{transform:scale(1);filter:brightness(1)}27%{transform:scale(1.14);filter:brightness(1.35)}34%{transform:scale(1);filter:brightness(1)}38%{transform:scale(1.1);filter:brightness(1.25)}46%,84%{transform:scale(1);filter:brightness(1)}90%{transform:scale(1.16);filter:brightness(1.4)}97%,100%{transform:scale(1);filter:brightness(1)}}
.hn-frame{position:absolute;left:611px;top:128px;width:60px;height:44px;box-sizing:border-box;border-radius:8px;border:1px dashed rgba(196,181,253,.8);opacity:0;z-index:4;animation:hn-frame var(--T) linear infinite}
@keyframes hn-frame{0%,54%{opacity:0}57%,73%{opacity:1}76%,100%{opacity:0}}
.hn-art{position:absolute;left:614px;top:131px;width:54px;height:38px;border-radius:5px;opacity:0;z-index:4;background:radial-gradient(circle at 74% 28%,#fef9c3 0 4px,transparent 5px),linear-gradient(to top,#3b0764 0 30%,transparent 31%),linear-gradient(160deg,#38bdf8,#7c3aed);animation:hn-art var(--T) linear infinite}
@keyframes hn-art{0%,55%{opacity:0}58%,73%{opacity:1}76%,100%{opacity:0}}
.hn-scan{position:absolute;left:611px;top:129px;width:60px;height:2px;background:#e9d5ff;box-shadow:0 0 8px #c4b5fd;opacity:0;z-index:5;animation:hn-scan var(--T) linear infinite}
@keyframes hn-scan{0%,58%{opacity:0;transform:translateY(0)}59%{opacity:1;transform:translateY(0)}64%{opacity:1;transform:translateY(40px)}68%{opacity:1;transform:translateY(0)}72%{opacity:1;transform:translateY(40px)}74%,100%{opacity:0;transform:translateY(40px)}}
.hn-box{position:absolute;box-sizing:border-box;border:1.5px solid #5eead4;border-radius:3px;box-shadow:0 0 8px rgba(94,234,212,.9);opacity:0;z-index:5}
.hn-box.b1{left:646px;top:133px;width:17px;height:15px;animation:hn-box1 var(--T) linear infinite}
.hn-box.b2{left:616px;top:153px;width:26px;height:15px;animation:hn-box2 var(--T) linear infinite}
@keyframes hn-box1{0%,62%{opacity:0}64%,73%{opacity:1}75%,100%{opacity:0}}
@keyframes hn-box2{0%,67%{opacity:0}69%,73%{opacity:1}75%,100%{opacity:0}}
.hn-chip.txt{left:540px;top:139px;width:30px;height:22px;border-radius:5px;border:1px solid #86efac;box-shadow:0 0 10px rgba(52,211,153,.8);background:linear-gradient(#bbf7d0,#bbf7d0) 5px 5px/18px 2px no-repeat,linear-gradient(#bbf7d0,#bbf7d0) 5px 10px/13px 2px no-repeat,linear-gradient(#bbf7d0,#bbf7d0) 5px 15px/16px 2px no-repeat,rgba(16,185,129,.22);animation-name:hn-runback}
@keyframes hn-runback{0%{opacity:0;transform:translateX(0) scale(.7)}2%{opacity:1;transform:translateX(-8px) scale(1)}11%{opacity:1;transform:translateX(-108px) scale(1)}14%{opacity:0;transform:translateX(-128px) scale(.6)}100%{opacity:0;transform:translateX(-128px) scale(.6)}}
.hn-cap{position:absolute;left:581px;top:196px;width:120px;text-align:center;font:600 10px/1 system-ui,sans-serif;color:#ddd6fe;opacity:0;z-index:4}
.hn-cap.c1{animation:hn-cap1 var(--T) linear infinite}
.hn-cap.c2{animation:hn-cap2 var(--T) linear infinite}
@keyframes hn-cap1{0%,56%{opacity:0}58%,72%{opacity:1}74%,100%{opacity:0}}
@keyframes hn-cap2{0%,74%{opacity:0}76%,86%{opacity:1}89%,100%{opacity:0}}
.hn-step{position:absolute;left:0;top:284px;width:760px;text-align:center;font:600 12px/1 system-ui,sans-serif;letter-spacing:.06em;color:#a5f3fc;opacity:0;z-index:4;animation-duration:var(--T);animation-timing-function:linear;animation-iteration-count:infinite}
.hn-step.s1{animation-name:hn-s1}
.hn-step.s2{animation-name:hn-s2}
.hn-step.s3{animation-name:hn-s3}
.hn-step.s4{animation-name:hn-s4}
.hn-step.s5{animation-name:hn-s5}
@keyframes hn-s1{0%,7%{opacity:1}9%,95%{opacity:0}100%{opacity:1}}
@keyframes hn-s2{0%,7%{opacity:0}9%,32%{opacity:1}35%,100%{opacity:0}}
@keyframes hn-s3{0%,33%{opacity:0}36%,56%{opacity:1}59%,100%{opacity:0}}
@keyframes hn-s4{0%,56%{opacity:0}59%,72%{opacity:1}75%,100%{opacity:0}}
@keyframes hn-s5{0%,73%{opacity:0}76%,92%{opacity:1}95%,100%{opacity:0}}
.hn-orbit{position:absolute;left:380px;top:150px;width:0;height:0;z-index:6}
.hn-ox{position:absolute;left:0;top:0;width:0;height:0;animation:hn-ox calc(var(--T)/2) cubic-bezier(.37,0,.63,1) infinite alternate;animation-delay:calc(var(--T)*-.98)}
.hn-oy{position:absolute;left:0;top:0;width:0;height:0;animation:hn-oy calc(var(--T)/2) cubic-bezier(.37,0,.63,1) infinite alternate;animation-delay:calc(var(--T)*-.23)}
@keyframes hn-ox{from{transform:translateX(-330px)}to{transform:translateX(330px)}}
@keyframes hn-oy{from{transform:translateY(-110px)}to{transform:translateY(110px)}}
.hn-cf{position:absolute;left:-17px;top:-17px;width:34px;height:34px;display:grid;place-items:center;border-radius:10px;background:rgba(15,23,42,.92);border:1px solid rgba(251,146,60,.65);box-shadow:0 0 16px rgba(249,115,22,.55)}
.hn-cf img{width:20px;height:20px;display:block}
.hn-cflabel{position:absolute;left:50%;bottom:40px;transform:translateX(-50%);font:600 11px/1 system-ui,sans-serif;color:#fed7aa;white-space:nowrap}
@media (prefers-reduced-motion:reduce){.hn-canvas *{animation:none !important}.hn-ox{transform:translateX(-330px)}}
`;

const CODE_ROWS = [
  "const a = 0x2f; if (a > 7) { return [a, 1]; } let i = 0; while (i < 9) i++; 01101001",
  "</> => { } && || ?? != === 0b1010 { x: 1, y: 2 } ( ) [ ] import * from 'm'; 1011",
  "for (let k = 0; k < n; k++) { buf[k] ^= 0xff; } 11010010 return null; export default x;",
  "let s = new Set(); s.add(3); const f = (n) => n * 2; 0xdeadbeef; if (!s.has(1)) { }",
  "while (true) { break; } switch (x) { case 1: y++; } 10100110 try { } catch (e) { }",
] as const;

const WAVE = "M0 12 C20 0 39 24 59 12 S98 0 118 12";

export default function HoldyNetworkLive() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setScale(Math.min(1, el.clientWidth / DESIGN_W));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={wrapRef}
      className="hn-wrap"
      style={{ height: DESIGN_H * scale }}
      role="img"
      aria-label="Animated Holdy AI network: Cloudflare orbits and hands data to DeepSeek, DeepSeek passes it to Holdy, Holdy sends an image to Gemini, and Gemini analyzes it and sends the answer back to Holdy as text"
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div
        className="hn-canvas"
        aria-hidden="true"
        style={{ transform: `scale(${scale})` }}
      >
        <div className="hn-code">
          {CODE_ROWS.map((row, i) => (
            <div key={i} className={i % 2 ? "hn-code-row rev" : "hn-code-row"}>
              <span>{row}</span>
              <span>{row}</span>
            </div>
          ))}
        </div>

        <div className="hn-head">
          <i className="hn-dot" />
          HOLDY AI NETWORK
        </div>

        <div className="hn-ring" />

        <svg className="hn-wave l" viewBox="0 0 118 24">
          <defs>
            <linearGradient id="hn-gl" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#22d3ee" />
              <stop offset="1" stopColor="#a78bfa" />
            </linearGradient>
          </defs>
          <path d={WAVE} stroke="url(#hn-gl)" />
        </svg>
        <svg className="hn-wave r" viewBox="0 0 118 24">
          <defs>
            <linearGradient id="hn-gr" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#a78bfa" />
              <stop offset="1" stopColor="#38bdf8" />
            </linearGradient>
          </defs>
          <path d={WAVE} stroke="url(#hn-gr)" />
        </svg>

        {[0.1, 0.13, 0.16].map((d) => (
          <div
            key={d}
            className="hn-chip code"
            style={{ animationDelay: `calc(var(--T) * ${d})` }}
          >
            {"{…}"}
          </div>
        ))}
        {[0.36, 0.39, 0.42].map((d) => (
          <div
            key={d}
            className="hn-chip img"
            style={{ animationDelay: `calc(var(--T) * ${d})` }}
          />
        ))}
        {[0.74, 0.77, 0.8].map((d) => (
          <div
            key={d}
            className="hn-chip txt"
            style={{ animationDelay: `calc(var(--T) * ${d})` }}
          />
        ))}
        {[0, 0.01, 0.02].map((d) => (
          <div
            key={d}
            className="hn-hand"
            style={{ animationDelay: `calc(var(--T) * ${d})` }}
          />
        ))}

        <div className="hn-node hn-ds">
          <img src="/ai-logos/deepseek.svg" alt="" width={28} height={28} draggable={false} />
        </div>
        <div className="hn-label ds">DeepSeek</div>

        <div className="hn-holdy">
          <span className="holdy-core">
            <span className="holdy-core__aura" />
            <span className="holdy-core__ring holdy-core__ring--one" />
            <span className="holdy-core__ring holdy-core__ring--two" />
            <span className="holdy-core__orb" />
            <span className="holdy-core__spark holdy-core__spark--one" />
            <span className="holdy-core__spark holdy-core__spark--two" />
            <span className="holdy-core__spark holdy-core__spark--three" />
          </span>
        </div>
        <div className="hn-label hy">HOLDY AI</div>

        <div className="hn-node hn-gm">
          <img src="/ai-logos/gemini.svg" alt="" width={28} height={28} draggable={false} />
        </div>
        <div className="hn-label gm">Gemini</div>

        <div className="hn-frame" />
        <div className="hn-art" />
        <div className="hn-scan" />
        <div className="hn-box b1" />
        <div className="hn-box b2" />
        <div className="hn-cap c1">Analyzing image…</div>
        <div className="hn-cap c2">Answer ready ✓</div>

        <div className="hn-step s1">Cloudflare hands the request to DeepSeek</div>
        <div className="hn-step s2">DeepSeek reasons, then passes it to Holdy</div>
        <div className="hn-step s3">Holdy sends the image to Gemini</div>
        <div className="hn-step s4">Gemini analyzes the image</div>
        <div className="hn-step s5">Gemini sends the answer back to Holdy as text</div>

        <div className="hn-orbit">
          <div className="hn-ox">
            <div className="hn-oy">
              <div className="hn-cf">
                <img src="/ai-logos/cloudflare.svg" alt="" width={20} height={20} draggable={false} />
                <span className="hn-cflabel">Cloudflare</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
