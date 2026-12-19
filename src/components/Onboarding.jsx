import { useState } from "react";
import { isApp } from "../lib/reminders.js";

/* ============================================================
   ONBOARDING
   Three taps on first launch: who is learning, which track, and (in
   the App Store build only) when to send a daily reminder. Shown once,
   before the app tour. Everything here can be changed later.
   ============================================================ */

const TIMES = [
  ["08:00", "Morning", "8:00 a.m."],
  ["12:30", "Lunch", "12:30 p.m."],
  ["19:00", "Evening", "7:00 p.m."],
  [null, "No reminders", "You can turn them on later in More"],
];

function Choice({ title, sub, on, onClick }) {
  return (
    <button
      className="card"
      onClick={onClick}
      style={{ width: "100%", textAlign: "left", marginTop: 10, borderColor: on ? "var(--rubric)" : undefined }}
    >
      <div style={{ fontWeight: 700, color: "var(--bone)", fontSize: 16 }}>{title}</div>
      {sub && <div className="note" style={{ marginTop: 4 }}>{sub}</div>}
    </button>
  );
}

export function Onboarding({ track, onDone, onSkip }) {
  const app = isApp();
  const steps = app ? 3 : 2;
  const [step, setStep] = useState(0);
  const [learner, setLearner] = useState(null);
  const [pickedTrack, setPickedTrack] = useState(track || "bases");

  const finish = (reminderTime) => onDone({ learner: learner || "me", track: pickedTrack, reminderTime });

  return (
    <div
      role="dialog"
      aria-label="Get started"
      style={{ position: "fixed", inset: 0, background: "var(--ink)", zIndex: 50, overflowY: "auto" }}
    >
      <div className="wrap" style={{ paddingTop: 48, paddingBottom: 40 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div className="gz" style={{ fontSize: 44, color: "var(--rubric)" }}>ፊደል</div>
          <button className="btn ghost" style={{ width: "auto", padding: "8px 14px" }} onClick={onSkip}>Skip setup</button>
        </div>
        <div className="eyebrow" style={{ marginTop: 6 }}>Step {step + 1} of {steps}</div>

        {step === 0 && (
          <>
            <h2 style={{ fontSize: 24, margin: "8px 0 4px" }}>Who's learning?</h2>
            <Choice title="Me" sub="Learn to read Amharic at your own pace." on={learner === "me"} onClick={() => { setLearner("me"); setStep(1); }} />
            <Choice title="My child" sub="Do the lessons together. Tap hear it on every new letter so they hear it as they see it." on={learner === "child"} onClick={() => { setLearner("child"); setStep(1); }} />
          </>
        )}

        {step === 1 && (
          <>
            <h2 style={{ fontSize: 24, margin: "8px 0 4px" }}>How do you want to learn the letters?</h2>
            <Choice
              title="Base letters first (suggested)"
              sub="Learn all 34 base shapes, then one vowel column at a time across every letter. Fastest if you already know the chant."
              on={pickedTrack === "bases"}
              onClick={() => { setPickedTrack("bases"); app ? setStep(2) : onDone({ learner: learner || "me", track: "bases", reminderTime: null }); }}
            />
            <Choice
              title="Row by row"
              sub="The traditional way: one letter family at a time, all seven forms together."
              on={pickedTrack === "rows"}
              onClick={() => { setPickedTrack("rows"); app ? setStep(2) : onDone({ learner: learner || "me", track: "rows", reminderTime: null }); }}
            />
            <button className="btn ghost" style={{ marginTop: 16 }} onClick={() => setStep(0)}>Back</button>
          </>
        )}

        {step === 2 && (
          <>
            <h2 style={{ fontSize: 24, margin: "8px 0 4px" }}>When should we remind you?</h2>
            <p className="note">One short reminder a day. A few minutes is enough to keep your streak.</p>
            {TIMES.map(([t, title, sub]) => (
              <Choice key={title} title={title} sub={sub} on={false} onClick={() => finish(t)} />
            ))}
            <button className="btn ghost" style={{ marginTop: 16 }} onClick={() => setStep(1)}>Back</button>
          </>
        )}
      </div>
    </div>
  );
}
