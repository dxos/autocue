/**
 * Adopted as a constructed stylesheet: a page's `style-src` policy blocks `<style>` elements and style attributes, but
 * not these.
 */
export const STYLES = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .layer { position: fixed; inset: 0; pointer-events: none; overflow: hidden;
    font-family: ui-sans-serif, system-ui, sans-serif;
    --surface: 0, 0, 0; --fg: #fff; --muted: #b3b3b3; --caption-alpha: 0.6; }
  .layer.black-on-white { --surface: 255, 255, 255; --fg: #000; --muted: #595959; }

  .text { text-align: center; color: var(--fg); transition: opacity 300ms ease; }
  .text.hidden { opacity: 0; }
  .title, .subtitle { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .caption { position: absolute; left: 50%; bottom: 56px; transform: translateX(-50%); width: max-content; max-width: 80%;
    padding: 14px 30px 16px; border-radius: 14px; background: rgba(var(--surface), var(--caption-alpha));
    backdrop-filter: blur(8px); }
  .caption.top { top: 56px; bottom: auto; }
  .caption.middle { top: 50%; bottom: auto; transform: translate(-50%, -50%); }
  .caption .title { font: 700 40px/1.2 'Helvetica Neue', Helvetica, Arial, sans-serif; letter-spacing: -0.01em; }
  .caption .subtitle { font: 500 20px/1.3 'Helvetica Neue', Helvetica, Arial, sans-serif; margin-top: 6px; }

  .band { position: absolute; top: 0; left: 0; right: 0; padding: 16px 24px; background: rgba(var(--surface), 0.72);
    backdrop-filter: blur(6px); }
  .band .title { font-weight: 600; font-size: 30px; line-height: 1.2; }
  .band .subtitle { font-size: 18px; line-height: 1.35; margin-top: 4px; color: var(--muted); }

  .opening { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: max-content; max-width: 80%;
    padding: 24px 48px; border-radius: 12px; background: rgba(var(--surface), 0.92);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); transition-duration: 600ms; }
  .opening .title { font-weight: 600; font-size: 48px; line-height: 1.2; }
  .opening .subtitle { font-size: 24px; line-height: 1.35; margin-top: 8px; color: var(--muted); }

  .speed { position: absolute; top: 16px; right: 16px; padding: 6px 12px; border-radius: 999px; color: #fff;
    background: rgba(17, 17, 17, 0.85); font-weight: 600; font-size: 15px; line-height: 1.2; }

  .feed { position: absolute; top: 10px; right: 10px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;
    font-size: 11px; line-height: 14px; }
  .feed.bottom { top: auto; bottom: 96px; flex-direction: column-reverse; }
  .feed.left { right: auto; left: 16px; align-items: flex-start; }
  /* A fixed size: a feed that reflows with its content draws the eye away from the demo. */
  .entry { width: 240px; height: 36px; display: flex; gap: 6px; align-items: center; padding: 0 8px; border-radius: 6px;
    color: #fff; background: rgba(17, 17, 17, 0.55); backdrop-filter: blur(4px); transition: opacity 400ms ease; }
  .entry.fade { opacity: 0; }
  .badge { flex: none; width: 34px; text-align: center; padding: 1px 0; border-radius: 3px; color: #111; background: #e5e7eb;
    font: 600 8px/12px ui-monospace, monospace; letter-spacing: 0.4px; text-transform: uppercase; }
  .badge.click, .badge.drag { background: #7dd3fc; }
  .badge.key, .badge.type { background: #fcd34d; }
  .badge.eval { background: #86efac; }
  .badge.error { background: #fca5a5; }
  .entry .body { flex: 1; min-width: 0; }
  .entry .label, .entry .detail { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .entry .label.keys { font-family: ui-monospace, monospace; letter-spacing: 1px; }
  .entry .detail { font: 10px/13px ui-monospace, monospace; opacity: 0.65; }
  .entry .status { flex: none; }

  .cursor { position: absolute; left: 0; top: 0; width: 22px; height: 22px; margin: -3px 0 0 -3px;
    transition: transform 280ms cubic-bezier(.3, .7, .4, 1); filter: drop-shadow(0 1px 2px rgba(0, 0, 0, .5)); }
  .ripple { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%;
    border: 3px solid #0ea5e9; background: rgba(14, 165, 233, 0.25); animation: ripple 650ms ease-out forwards; }
  @keyframes ripple { from { transform: scale(0.3); opacity: 1; } to { transform: scale(1.6); opacity: 0; } }

  .curtain { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(8, 8, 10, 0.62);
    backdrop-filter: blur(3px); transition: opacity 350ms ease; }
  .curtain.out { opacity: 0; }
  .ring { position: relative; width: 180px; height: 180px; padding: 0; border: none; background: none; color: #38bdf8; }
  button.ring { pointer-events: auto; cursor: pointer; }
  .hoop { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
  .arc { fill: none; stroke: rgba(255, 255, 255, 0.9); stroke-width: 3; stroke-linecap: round; stroke-dasharray: 100 100; }
  .arc.unwind { animation: unwind linear forwards; }
  @keyframes unwind { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -100; } }
  .triangle { position: absolute; inset: 0; margin: auto; width: 60px; height: 60px; transform: translateX(5px); }
  .number { position: absolute; inset: 0; display: grid; place-items: center; font-weight: 200; font-size: 110px;
    line-height: 1; font-variant-numeric: tabular-nums; animation: pop 1000ms ease-out forwards; }
  @keyframes pop { 0% { transform: scale(1.35); opacity: 0; } 15% { transform: scale(1); opacity: 1; }
    85% { opacity: 1; } 100% { transform: scale(0.92); opacity: 0; } }
`;
