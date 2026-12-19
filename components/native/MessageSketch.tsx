// A code-drawn sketch of a useful message, for the contact page: the four
// lines a message needs (what it is about, where to reply, what happened,
// what would help), annotated the way the "what to write" section describes
// them. Drawn in the site's own palette variables so it sits in the page's
// design language; no photograph, nothing to load.
export function MessageSketch() {
  return (
    <figure className="ss-figure">
      <svg
        className="ss-figure-art"
        viewBox="0 0 560 240"
        role="img"
        aria-label="A sketch of a useful contact message: a subject, an address to reply to, what happened and what would help"
      >
        {/* the sketch sits on one ivory panel, so every annotation reads
            on one light surface in dark ink — never pale ground ink on
            the cream sheet */}
        <rect x="0" y="0" width="560" height="240" fill="var(--surface)" />
        {/* the message sheet */}
        <rect x="150" y="24" width="260" height="180" rx="12" fill="var(--surface-alt)" stroke="var(--control-line)" strokeWidth="3" />
        {/* fold of an envelope at the top of the sheet */}
        <path d="M150 52 L280 108 L410 52" fill="none" stroke="var(--control-line)" strokeWidth="3" />
        {/* line 1: subject */}
        <rect x="176" y="122" width="150" height="12" rx="6" fill="var(--accent)" opacity="0.9" />
        {/* line 2: reply address */}
        <rect x="176" y="146" width="208" height="10" rx="5" fill="var(--on-accent)" opacity="0.35" />
        {/* line 3: what happened */}
        <rect x="176" y="166" width="184" height="10" rx="5" fill="var(--on-accent)" opacity="0.25" />
        {/* annotations */}
        <g fontSize="15" fill="var(--on-accent)" fontFamily="inherit">
          <text x="24" y="52">what it is about</text>
          <text x="430" y="151">where to reply</text>
          <text x="24" y="182">what happened</text>
          <text x="430" y="203">what would help</text>
        </g>
        <g stroke="var(--control-line)" strokeWidth="2" fill="none">
          <path d="M138 48 L174 124" />
          <path d="M426 147 L388 151" />
          <path d="M138 178 L174 171" />
          <path d="M426 199 L330 178" />
        </g>
        <g fill="var(--flame)">
          <circle cx="138" cy="48" r="4" />
          <circle cx="426" cy="147" r="4" />
          <circle cx="138" cy="178" r="4" />
          <circle cx="426" cy="199" r="4" />
        </g>
      </svg>
      <figcaption>A useful message names the page, gives a way to reply, says what happened and what would help.</figcaption>
    </figure>
  );
}
