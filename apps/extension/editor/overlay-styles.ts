export const overlayStyles = `
:host{all:initial}
*{box-sizing:border-box}
.root{--bg:#fffdf8;--fg:#1c1917;--muted:#57534e;--line:#e7e5e4;--accent:#166534;--on:#fff;--soft:#f5f5f4;font:13px/1.45 system-ui,sans-serif;color:var(--fg)}
.root[data-theme=dark]{--bg:#1c1917;--fg:#f5f5f4;--muted:#d6d3d1;--line:#44403c;--accent:#6ee7b7;--on:#052e16;--soft:#292524}
@media (prefers-color-scheme:dark){.root[data-theme=system]{--bg:#1c1917;--fg:#f5f5f4;--muted:#d6d3d1;--line:#44403c;--accent:#6ee7b7;--on:#052e16;--soft:#292524}}
button,input{font:inherit;color:inherit}
button{pointer-events:auto;cursor:pointer;border:1px solid var(--line);border-radius:7px;background:var(--bg);padding:4px 9px;min-height:28px}
button:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button:disabled{opacity:.5;cursor:default}
.primary{background:var(--accent);border-color:var(--accent);color:var(--on)}
.mark{position:fixed;height:6px;min-height:0;padding:0;border:0;border-radius:0;background:transparent;border-bottom:2px solid #c2410c}
.mark[data-category=grammar]{border-bottom-color:#2563eb}
.mark[data-category=punctuation],.mark[data-category=style]{border-bottom-color:#a16207}
.badge{position:fixed;width:30px;height:30px;min-height:0;padding:0;border-radius:50%;background:var(--accent);color:var(--on);border:2px solid var(--bg);box-shadow:0 2px 10px #0004;font-weight:700;touch-action:none;user-select:none}
.preview:empty{display:none}
.badge[data-dragging=true]{cursor:grabbing;box-shadow:0 6px 18px #0006}
.panel{pointer-events:auto;position:fixed;width:340px;max-width:calc(100vw - 16px);max-height:min(470px,calc(100vh - 16px));overflow:auto;background:var(--bg);border:1px solid var(--line);border-radius:14px;box-shadow:0 10px 40px #0004;padding:12px;overscroll-behavior:contain}
.head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}
h2,h3{font:600 13px/1.4 system-ui,sans-serif;margin:0}
p{margin:4px 0}
.muted{color:var(--muted);font-size:12px}
.row{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
.section{border-top:1px solid var(--line);padding-top:9px;margin-top:9px}
.item[data-active=true]{background:var(--soft);margin-inline:-6px;padding-inline:6px;border-radius:8px}
.status{background:var(--soft);border-radius:8px;padding:6px 8px;margin-top:8px}
.preview{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--soft);border-radius:8px;padding:8px;max-height:150px;overflow:auto}
del{color:#b91c1c}ins{color:var(--accent);text-decoration:none;font-weight:600}
input{pointer-events:auto;flex:1;min-width:0;border:1px solid var(--line);border-radius:7px;background:var(--bg);padding:5px 8px}
.hidden{display:none}
`;
