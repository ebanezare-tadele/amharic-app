import { missingAudio } from "../lib/missingAudio.js";
import { Voice } from "./AudioWidgets.jsx";

/* ============================================================
   NEEDS A VOICE
   Every letter and word that has neither a built-in clip nor a
   recording yet, in one list, so a relative can record them all in
   one sitting instead of hunting through the chart and the word
   lists. An item drops off the list as soon as it's recorded.
   ============================================================ */

function Row({ item, audio }) {
  return (
    <div style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }} data-testid="needs-voice-row">
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <span className="gz" style={{ fontSize: 26 }}>{item.text}</span>
        <span className="note">
          <b style={{ color: "var(--bone)" }}>{item.rom}</b> — {item.gloss}
        </span>
      </div>
      <div style={{ marginTop: 8 }}>
        <Voice fam={item.fam} order={item.order} have={false} onSaved={audio.onSaved} />
      </div>
    </div>
  );
}

export function NeedsVoice({ audio }) {
  const { letters, words } = missingAudio(audio);
  if (!letters.length && !words.length) {
    return <p className="note" style={{ marginTop: 10 }}>Every letter and word has a voice now. Nothing left to record.</p>;
  }
  return (
    <div style={{ marginTop: 10 }}>
      <p className="note" style={{ marginBottom: 8, fontSize: 11.5 }}>
        None of these has a built-in clip that passed the pronunciation check. Hand the phone to someone
        who speaks Amharic and go down the list: tap record, say it once, slowly. Each one drops off the
        list once it's saved and plays everywhere it shows up in the app.
      </p>
      {letters.length > 0 && (
        <>
          <div className="eyebrow" style={{ margin: "12px 0 4px" }}>Letters ({letters.length})</div>
          {letters.map((x) => <Row key={x.key} item={x} audio={audio} />)}
        </>
      )}
      {words.length > 0 && (
        <>
          <div className="eyebrow" style={{ margin: "16px 0 4px" }}>Words and phrases ({words.length})</div>
          {words.map((x) => <Row key={x.key} item={x} audio={audio} />)}
        </>
      )}
    </div>
  );
}
