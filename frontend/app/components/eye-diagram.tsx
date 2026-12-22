const OPENING = "M48 118 Q200 -36 352 118 Q290 224 200 224 Q110 224 48 118Z";

/** What a good photo looks like: lower lid pulled down, pink inside, white of the eye above. */
export function EyeDiagram() {
  return (
    <svg
      viewBox="0 0 400 300"
      role="img"
      aria-label="Drawing of an eye with a finger pulling the lower lid down. A dashed guide surrounds the pink inside of the lid and some of the white of the eye above it."
      className="w-full rounded-xl"
    >
      <defs>
        <clipPath id="opening">
          <path d={OPENING} />
        </clipPath>
      </defs>
      <rect width="400" height="300" fill="#e3b79c" />
      <path d="M52 92 Q200 -28 348 92" fill="none" stroke="#c48d74" strokeWidth="4" strokeLinecap="round" />
      <g stroke="#3a2a24" strokeWidth="4" strokeLinecap="round">
        <path d="M84 84 L66 62 M112 65 L98 40 M144 50 L135 23 M178 42 L174 14 M222 42 L226 14 M256 50 L265 23 M288 65 L302 40 M316 84 L334 62" />
      </g>
      <path d={OPENING} fill="#fbfbfd" />
      <g clipPath="url(#opening)">
        <circle cx="200" cy="88" r="45" fill="#6b4a36" />
        <circle cx="200" cy="88" r="20" fill="#1c1514" />
        <circle cx="213" cy="78" r="7" fill="#fff" />
        <path d="M48 118 Q200 236 352 118 L352 260 L48 260Z" fill="#dc7083" />
        <path d="M100 160 Q200 214 300 160 M132 186 Q200 212 268 186" fill="none" stroke="#c4546a" strokeWidth="1.5" />
      </g>
      <path d="M48 118 Q200 -36 352 118" fill="none" stroke="#3a2a24" strokeWidth="6" strokeLinecap="round" />
      <path d="M48 118 Q110 224 200 224 Q290 224 352 118" fill="none" stroke="#cf9780" strokeWidth="8" strokeLinecap="round" />
      <path d="M172 300 V262 Q172 234 200 234 Q228 234 228 262 V300Z" fill="#cf9a7e" stroke="#a87359" strokeWidth="2" />
      <path d="M182 258 Q182 243 200 243 Q218 243 218 258 Q200 266 182 258Z" fill="#f0d3c4" />
      <path d="M250 246 V282 M239 271 L250 283 L261 271" fill="none" stroke="#1c2033" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="200" cy="176" rx="146" ry="54" fill="none" stroke="#1c2033" strokeWidth="2.5" strokeDasharray="8 6" />
      <g fontSize="15" fontWeight="600" textAnchor="middle" fill="#1c2033">
        <text x="200" y="157">White of the eye</text>
        <text x="200" y="207">Pink inner lid</text>
      </g>
    </svg>
  );
}
