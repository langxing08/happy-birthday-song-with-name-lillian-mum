// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#C81E4E;--surface:#FFF6F1;--surface-alt:#FBE3D9;--text:#35121F;--accent:#B0103A;--accent-deep:#8C0B30;--on-accent:#FFF6F1;--line:#7C4638;--gold:#F7B32B;--radius:18px;--radius-small:12px}html{background:var(--background);color:var(--text);font-family:'Nunito',system-ui,sans-serif;line-height:1.6}h1,h2,h3{font-family:'Fredoka','Baloo 2',system-ui,sans-serif;font-weight:600;letter-spacing:-0.01em}";
