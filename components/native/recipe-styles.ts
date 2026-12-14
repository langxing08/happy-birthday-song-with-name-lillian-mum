// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#45102F;--surface:#57183C;--text:#FFF2EC;--accent:#FFB347;--on-accent:#45102F;--secondary:#FF5C8A;--line:#7A3357;--radius:14px;--radius-small:10px;} body{background:var(--background);color:var(--text);font-family:'Public Sans',system-ui,sans-serif;} h1,h2,h3{font-family:'Fredoka','Public Sans',sans-serif;font-weight:600;letter-spacing:-0.01em;} .ss-primary{background:var(--accent);color:var(--on-accent);border:none;border-radius:var(--radius-small);min-height:52px;font-weight:700;} .ss-primary[data-notready]{opacity:.55;} .ss-primary[data-notready]:hover{opacity:.7;}";
