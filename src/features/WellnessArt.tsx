// Small original vector scenes. These are decorative, never sensor charts.
function Sprig({ x, y, angle = 0, color }: { x: number; y: number; angle?: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`} fill={color}>
      <path d="M0 0Q-2 -21 10 -45" stroke={color} strokeWidth="1.9" fill="none" />
      <path d="M1-10C-14-14-15-23-14-27C-2-26 2-17 1-10ZM3-20C5-33 15-34 20-34C20-25 13-22 3-20ZM6-33C0-44 5-51 12-56C15-50 14-40 6-33Z" />
    </g>
  )
}
function Daisy({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`} fill="#fffcf0">
      {[0, 60, 120, 180, 240, 300].map((n) => (
        <ellipse key={n} cy="-8.5" rx="5.2" ry="8.4" transform={'rotate(' + n + ')'} />
      ))}
      <circle r="5.6" fill="#edac31" />
    </g>
  )
}
function Star({ x, y }: { x: number; y: number }) {
  return (
    <path transform={`translate(${x} ${y})`} d="M0-7Q1-1 6 0Q1 1 0 7Q-1 1-6 0Q-1-1 0-7Z" fill="#fff3c5" />
  )
}
function Night() {
  return (
    <>
      <path fill="#575080" d="M27 77a67 67 0 0 1 134 0v15H27Z" />
      <path fill="#fff1b7" d="M101 24a24 24 0 1 0 24 30 25 25 0 0 1-24-30Z" />
      <Star x={57} y={37} />
      <Star x={124} y={30} />
      <Star x={143} y={55} />
      <path fill="#a297d1" d="M20 88Q53 41 91 71T166 69L162 98H20Z" />
      <path fill="#7768ae" d="M34 96Q66 99 105 74T176 71L169 97Z" />
      <path fill="#323963" d="M16 79Q33 66 76 84C130 104 139 68 179 80Q164 110 99 111Q26 111 16 79Z" />
      <Sprig x={45} y={94} angle={-38} color="#353b64" />
      <Sprig x={149} y={103} angle={28} color="#353b64" />
      <Daisy x={35} y={85} size={0.62} />
      <Daisy x={157} y={84} size={0.55} />
    </>
  )
}
function Care() {
  return (
    <>
      <circle cx={95} cy={59} r={52} fill="#ffdba4" />
      <ellipse cx={100} cy={104} rx={79} ry={9} fill="#e9be91" />
      <Sprig x={63} y={100} angle={-40} color="#4e896b" />
      <Sprig x={143} y={100} angle={21} color="#276348" />
      <rect x="57" y="36" width="44" height="67" rx="9" fill="#488663" />
      <path d="M69 26h20v11H69z" fill="#357254" />
      <path d="M79 26V16H57" fill="none" stroke="#27503b" strokeWidth="6" strokeLinecap="round" />
      <path fill="#ecf6d7" d="M57 55h44v33H57z" />
      <Daisy x={79} y={72} size={0.67} />
      <path fill="#fffbeb" d="M111 31h39l-7 58h-25z" />
      <path fill="#e19278" d="M111 31h39v5h-39zm6 59h27v11h-27z" />
      <path fill="#e99e74" d="M131 53c-4 7-8 10-8 15a8 8 0 0 0 16 0c0-5-3-8-8-15z" />
      <rect x="84" y="81" width="42" height="26" rx="7" fill="#f5ab86" />
      <rect x="83" y="78" width="44" height="9" rx="3" fill="#fffbeb" />
      <Daisy x={55} y={96} size={0.84} />
    </>
  )
}
function Meadow() {
  return (
    <>
      <path fill="#c2e3d6" d="M29 79a66 66 0 0 1 132 0v14H29Z" />
      <circle cx={109} cy={48} r={24} fill="#ffcf67" />
      <path fill="#fffdeb" d="M38 49q1-9 13-9q5-15 23-8q6 3 6 10q9-2 11 7Z" />
      <path d="M85 65Q138 42 176 80Q158 116 39 104Z" fill="#78b48a" />
      <path d="M14 76Q54 41 140 100Q48 123 14 76Z" fill="#559569" />
      <path d="M16 77Q44 109 124 85T172 87Q134 128 46 105Q23 98 16 77Z" fill="#22604a" />
      <Sprig x={153} y={100} angle={11} color="#256047" />
      <Sprig x={48} y={102} angle={-39} color="#28674a" />
      <Daisy x={33} y={73} size={0.72} />
      <Daisy x={60} y={90} size={0.54} />
      <Daisy x={144} y={85} size={0.68} />
    </>
  )
}
export function WellnessArt({ scene }: { scene: 'night' | 'care' | 'meadow' }) {
  return (
    <svg className="db-well-art" aria-hidden="true" focusable="false" viewBox="0 0 195 120">
      {scene === 'night' ? <Night /> : scene === 'care' ? <Care /> : <Meadow />}
    </svg>
  )
}
