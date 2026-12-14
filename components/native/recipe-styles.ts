// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#FFF6F1;--surface:#FFF6F1;--surface-alt:#FBE3D9;--ground:#C81E4E;--text:#35121F;--text-muted:color-mix(in srgb,var(--text) 78%,var(--surface));--ink-muted:color-mix(in srgb,var(--text) 78%,var(--surface));--ground-muted:color-mix(in srgb,var(--on-accent) 92%,var(--ground));--accent:#B0103A;--accent-deep:#8C0B30;--on-accent:#FFF6F1;--line:#7C4638;--gold:#F7B32B;--radius:18px;--radius-small:12px;--radius-control:12px}html{background:var(--ground);color:var(--on-accent);font-family:'Nunito',system-ui,sans-serif;line-height:1.6}h1,h2,h3{font-family:'Fredoka','Baloo 2',system-ui,sans-serif;font-weight:600;letter-spacing:-0.01em}";
