// data/blind-canvas/prompts.js

export const BLIND_PHRASES = [
  "In the top-left corner...",
  "Right in the center...",
  "Touching the right edge of...",
  "Overlapping the circle...",
  "Tilted slightly to the right...",
  "About half the size of...",
  "Inside the rectangle, draw...",
  "Connect the two shapes with...",
  "Parallel to the bottom edge...",
  "Fill it in with red / green / orange..."
];

export const BLIND_PROMPTS = [
  {
    id: "geo-robot",
    title: "Suspicious Robot",
    forbidden: ["robot", "face", "cloud", "antenna"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <circle cx="55" cy="55" r="18" fill="none" stroke="#1D1B16" stroke-width="4"/>
      <circle cx="75" cy="48" r="22" fill="none" stroke="#1D1B16" stroke-width="4"/>
      <circle cx="95" cy="58" r="16" fill="none" stroke="#1D1B16" stroke-width="4"/>
      <rect x="95" y="110" width="110" height="100" rx="8" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <line x1="150" y1="110" x2="180" y2="70" stroke="#1D1B16" stroke-width="4"/>
      <circle cx="180" cy="70" r="8" fill="#A30023" stroke="#1D1B16" stroke-width="3"/>
      <polygon points="118,155 130,132 142,155" fill="none" stroke="#1D1B16" stroke-width="4"/>
      <circle cx="172" cy="145" r="14" fill="none" stroke="#1D1B16" stroke-width="4"/>
      <polyline points="120,185 135,175 150,185 165,175 180,185" fill="none" stroke="#1D1B16" stroke-width="4"/>
      <line x1="245" y1="230" x2="245" y2="265" stroke="#005A53" stroke-width="4"/>
      <line x1="228" y1="248" x2="262" y2="248" stroke="#005A53" stroke-width="4"/>
    </svg>`
  },
  {
    id: "floating-house",
    title: "House on a Hill",
    forbidden: ["house", "roof", "sun", "door", "hill"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <path d="M 10 250 Q 150 170 290 250" fill="none" stroke="#005A53" stroke-width="5"/>
      <rect x="105" y="130" width="90" height="80" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <polygon points="90,130 150,70 210,130" fill="none" stroke="#A30023" stroke-width="5"/>
      <rect x="135" y="165" width="30" height="45" fill="none" stroke="#1D1B16" stroke-width="4"/>
      <circle cx="240" cy="60" r="24" fill="#FC9022" stroke="#1D1B16" stroke-width="4"/>
      <line x1="50" y1="70" x2="90" y2="70" stroke="#1D1B16" stroke-width="4"/>
      <line x1="40" y1="88" x2="80" y2="88" stroke="#1D1B16" stroke-width="4"/>
    </svg>`
  },
  {
    id: "alien-ufo",
    title: "UFO Beam",
    forbidden: ["ufo", "spaceship", "alien", "beam", "star"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <path d="M 110 95 A 40 35 0 0 1 190 95" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <ellipse cx="150" cy="105" rx="75" ry="20" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <circle cx="115" cy="105" r="5" fill="#A30023"/>
      <circle cx="150" cy="105" r="5" fill="#FC9022"/>
      <circle cx="185" cy="105" r="5" fill="#005A53"/>
      <line x1="120" y1="125" x2="75" y2="265" stroke="#FC9022" stroke-width="4" stroke-dasharray="10,8"/>
      <line x1="180" y1="125" x2="225" y2="265" stroke="#FC9022" stroke-width="4" stroke-dasharray="10,8"/>
      <rect x="132" y="215" width="36" height="36" fill="none" stroke="#1D1B16" stroke-width="4"/>
    </svg>`
  },
  {
    id: "geometric-cat",
    title: "Geometric Cat",
    forbidden: ["cat", "ears", "whiskers", "nose", "animal"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <circle cx="150" cy="160" r="65" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <polygon points="95,120 85,55 135,98" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <polygon points="205,120 215,55 165,98" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <circle cx="128" cy="145" r="8" fill="#1D1B16"/>
      <circle cx="172" cy="145" r="8" fill="#1D1B16"/>
      <polygon points="142,165 158,165 150,178" fill="#A30023"/>
      <line x1="65" y1="160" x2="110" y2="165" stroke="#1D1B16" stroke-width="4"/>
      <line x1="65" y1="180" x2="110" y2="175" stroke="#1D1B16" stroke-width="4"/>
      <line x1="235" y1="160" x2="190" y2="165" stroke="#1D1B16" stroke-width="4"/>
      <line x1="235" y1="180" x2="190" y2="175" stroke="#1D1B16" stroke-width="4"/>
    </svg>`
  },
  {
    id: "ice-cream",
    title: "Melting Cone",
    forbidden: ["ice cream", "cone", "cherry", "scoop"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <polygon points="110,145 190,145 150,265" fill="none" stroke="#FC9022" stroke-width="5"/>
      <line x1="125" y1="175" x2="175" y2="175" stroke="#FC9022" stroke-width="3"/>
      <line x1="135" y1="210" x2="165" y2="210" stroke="#FC9022" stroke-width="3"/>
      <circle cx="150" cy="115" r="42" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <circle cx="150" cy="60" r="12" fill="#A30023" stroke="#1D1B16" stroke-width="3"/>
      <line x1="150" y1="48" x2="170" y2="30" stroke="#005A53" stroke-width="4"/>
      <circle cx="220" cy="240" r="14" fill="none" stroke="#005A53" stroke-width="4"/>
    </svg>`
  },
  {
    id: "sailboat",
    title: "Boat on Waves",
    forbidden: ["boat", "ship", "sail", "sea", "wave", "flag"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <polygon points="75,185 225,185 195,230 105,230" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <line x1="150" y1="185" x2="150" y2="65" stroke="#1D1B16" stroke-width="5"/>
      <polygon points="150,75 150,165 215,165" fill="none" stroke="#A30023" stroke-width="5"/>
      <polygon points="150,65 120,78 150,90" fill="#FC9022"/>
      <path d="M 30 250 Q 60 230 90 250 T 150 250 T 210 250 T 270 250" fill="none" stroke="#005A53" stroke-width="5"/>
    </svg>`
  },
  {
    id: "balance-scale",
    title: "Tilted Balance",
    forbidden: ["scale", "balance", "seesaw", "weight"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <polygon points="120,255 180,255 150,185" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <line x1="55" y1="145" x2="245" y2="215" stroke="#1D1B16" stroke-width="6"/>
      <circle cx="85" cy="122" r="24" fill="none" stroke="#A30023" stroke-width="5"/>
      <rect x="200" y="160" width="40" height="40" fill="none" stroke="#005A53" stroke-width="5"/>
      <line x1="55" y1="60" x2="115" y2="60" stroke="#FC9022" stroke-width="5"/>
      <circle cx="235" cy="60" r="10" fill="#1D1B16"/>
    </svg>`
  },
  {
    id: "rocket-launch",
    title: "Simple Rocket",
    forbidden: ["rocket", "flame", "fire", "moon", "window"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <rect x="120" y="95" width="60" height="110" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <polygon points="120,95 150,40 180,95" fill="none" stroke="#A30023" stroke-width="5"/>
      <polygon points="120,165 85,205 120,205" fill="none" stroke="#1D1B16" stroke-width="4"/>
      <polygon points="180,165 215,205 180,205" fill="none" stroke="#1D1B16" stroke-width="4"/>
      <circle cx="150" cy="135" r="16" fill="none" stroke="#005A53" stroke-width="4"/>
      <polyline points="128,215 140,255 150,230 160,255 172,215" fill="none" stroke="#FC9022" stroke-width="5"/>
      <circle cx="60" cy="70" r="18" fill="none" stroke="#1D1B16" stroke-width="4"/>
    </svg>`
  },
  {
    id: "abstract-target",
    title: "Corner Target",
    forbidden: ["target", "arrow", "bullseye"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <circle cx="130" cy="170" r="70" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <circle cx="130" cy="170" r="42" fill="none" stroke="#A30023" stroke-width="5"/>
      <circle cx="130" cy="170" r="14" fill="#FC9022"/>
      <line x1="255" y1="45" x2="138" y2="162" stroke="#005A53" stroke-width="5"/>
      <polyline points="225,45 255,45 255,75" fill="none" stroke="#005A53" stroke-width="5"/>
      <rect x="35" y="35" width="45" height="45" fill="none" stroke="#1D1B16" stroke-width="4"/>
    </svg>`
  },
  {
    id: "stick-umbrella",
    title: "Rainy Umbrella",
    forbidden: ["umbrella", "rain", "handle", "drops"],
    svg: `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
      <rect width="300" height="300" fill="#FFFFFF"/>
      <path d="M 65 155 A 85 80 0 0 1 235 155 Z" fill="none" stroke="#A30023" stroke-width="5"/>
      <line x1="150" y1="155" x2="150" y2="245" stroke="#1D1B16" stroke-width="5"/>
      <path d="M 150 245 A 16 16 0 0 1 118 245" fill="none" stroke="#1D1B16" stroke-width="5"/>
      <line x1="70" y1="45" x2="55" y2="75" stroke="#005A53" stroke-width="4"/>
      <line x1="150" y1="35" x2="135" y2="65" stroke="#005A53" stroke-width="4"/>
      <line x1="230" y1="45" x2="215" y2="75" stroke="#005A53" stroke-width="4"/>
    </svg>`
  }
];