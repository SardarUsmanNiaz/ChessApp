import { useEffect, useId, useRef, type ReactNode } from 'react'
import type { Mood } from '../lib/talk'

// The opponents are turned wooden figures with painted faces, from the same workshop as the pieces.
const WOODS = {
  maple: ['#f8e6c6', '#e6c491', '#c4935a'],
  beech: ['#eac394', '#d19c63', '#a56d3b'],
  cherry: ['#cf9060', '#ab6839', '#7c4422'],
  walnut: ['#a56f49', '#7f4e30', '#532e19'],
  slate: ['#8fb3b6', '#5d8b92', '#38616a'],
} as const

interface Look {
  wood: keyof typeof WOODS
  cloth: string
  brow: string
  /** Painted behind the head, over the clothes, and over the head. */
  behind?: ReactNode
  body?: ReactNode
  over?: ReactNode
  /** Drawn last, above the eyes. */
  front?: ReactNode
  /** Where the mouth sits, for those who hide it behind a beard or moustache. */
  mouth?: number
}

const INK = '#23140b'
const IVORY = '#f7f1e2'
const CAP = 'M31.4 50C29 29 43 21.5 60 21.5S91 29 88.6 50'

const LOOKS: Record<string, Look> = {
  pip: {
    wood: 'maple', cloth: '#f1e6cd', brow: '#8a5a2c',
    body: <g fill="#c65a41"><path d="M23 98c8-5 22-8 37-8s29 3 37 8l4 8c-9-5-25-8-41-8s-32 3-41 8z" /><path d="M15 118c10-6 28-9 45-9s35 3 45 9v6H15z" /></g>,
    over: <>
      <path d="M33 47c1-6 5-9 8-10l3 6 5-8 5 7 6-8 6 8 5-7 5 8 3-6c4 1 7 5 8 10V34H33z" fill="#a8713a" />
      <path d="M30.5 40C30 22 43 14 60 14s30 8 29.500 26c-8-4-18-5.500-29.500-5.500S38.500 36 30.500 40z" fill="#c65a41" />
      <path d="M29.500 41.500c0-4 1-6 2-7C40 31 49 29.500 60 29.500S80 31 88.500 34.500c1 1 2 3 2 7-9-4-19-5.500-30.500-5.500s-21.500 1.500-30.500 5.500z" fill={IVORY} />
      <circle cx="60" cy="12.500" r="6.500" fill={IVORY} />
    </>,
    front: <g fill="#b77b43" opacity=".75"><circle cx="43" cy="61" r="1" /><circle cx="46.500" cy="63" r="1" /><circle cx="42.500" cy="64.500" r="1" /><circle cx="77" cy="61" r="1" /><circle cx="73.500" cy="63" r="1" /><circle cx="77.500" cy="64.500" r="1" /></g>,
  },
  juniper: {
    wood: 'beech', cloth: IVORY, brow: '#8f3d1d',
    behind: <g fill="#b9552b"><circle cx="34" cy="27" r="11.500" /><circle cx="86" cy="27" r="11.500" /><g stroke="#8f3d1d" strokeWidth="1.600" fill="none" strokeLinecap="round"><path d="M28 25c2-4 7-6 11-4M29 31c3-4 6-5 10-4" /><path d="M92 25c-2-4-7-6-11-4M91 31c-3-4-6-5-10-4" /></g></g>,
    body: <><path d="M34 122V99c0-4 3-6 6-6h40c3 0 6 2 6 6v23z" fill="#2f6f73" /><path d="M36 97 31 84M84 97l5-13" stroke="#2f6f73" strokeWidth="8" strokeLinecap="round" /><circle cx="39" cy="99" r="2.600" fill="#f3c363" /><circle cx="81" cy="99" r="2.600" fill="#f3c363" /></>,
    over: <><path d={`${CAP}c-3-8-8-12-14-13-8 5-19 7-31 5-6 1-10 4-12.200 8z`} fill="#b9552b" /><path d="M75 37c-9 5-20 6-30 5" stroke="#8f3d1d" strokeWidth="1.600" fill="none" strokeLinecap="round" /><g fill="#3d5c8f"><circle cx="78" cy="31" r="3.400" /><circle cx="83" cy="34.500" r="3.400" /><circle cx="77" cy="37" r="3.400" /></g><path d="M80 29c2-4 5-5 8-5-1 4-4 6-8 5z" fill="#6d9a5b" /></>,
  },
  otto: {
    wood: 'maple', cloth: '#74854c', brow: '#6b472a', mouth: 73,
    behind: <g fill="#7d5431"><path d="M33 40c-8 1-9 11-4 17 1 4 4 6 7 5V41z" /><path d="M87 40c8 1 9 11 4 17-1 4-4 6-7 5V41z" /></g>,
    body: <><path d="M46 84h28l-14 24z" fill={IVORY} /><path d="M46 84 60 108v14M74 84 60 108" stroke="#56653a" strokeWidth="3" fill="none" /><g fill="#56653a"><circle cx="64.500" cy="114" r="2" /></g><path d="M92 101c7 2 8 8 3 9s-7-5-2-6 11 2 10 12" stroke="#a8bb74" strokeWidth="1.800" fill="none" strokeLinecap="round" /></>,
    over: <path d="M44 30c4-5 9-6 12-3M60 26c3-3 8-2 9 1" stroke="#7d5431" strokeWidth="2.600" fill="none" strokeLinecap="round" />,
    front: <>
      <path d="M60 66c-4-4-9-3-12 0-3 2.500-7 2.500-10 0 1 6 6 9 12 8.500 4-.3 8-2.500 10-5.500 2 3 6 5.200 10 5.500 6 .5 11-2.500 12-8.500-3 2.500-7 2.500-10 0-3-3-8-4-12 0z" fill="#6b472a" />
      <g fill="none" stroke="#c89234" strokeWidth="2.200" transform="rotate(-5 60 52)"><circle cx="48.500" cy="52" r="10" /><circle cx="71.500" cy="52" r="10" /><path d="M58.500 51c1-1 2-1 3 0M38.500 50.500 32 49M81.500 50.500 88 49" /></g>
    </>,
  },
  marisol: {
    wood: 'cherry', cloth: '#93303f', brow: '#23130d',
    behind: <><circle cx="60" cy="18" r="13" fill="#2b1812" /><path d="M31 48c-5 12-3 22 3 28h52c6-6 8-16 3-28z" fill="#2b1812" /></>,
    body: <><path d="M30 88c10 14 20 21 30 24 10-3 20-10 30-24l10 9c-9 14-22 23-40 27-18-4-31-13-40-27z" fill="#b8475a" /><path d="m22 100 5-4 3 8 6-4 3 8 6-3 3 8 6-2 6 7 6-7 6 2 3-8 6 3 3-8 6 4 3-8 5 4" stroke={IVORY} strokeWidth="1.800" fill="none" strokeLinejoin="round" /></>,
    over: <><path d={`${CAP}c-2-9-12-16-28.600-16.500C43 34 33.500 41 31.400 50z`} fill="#2b1812" /><path d="M60 22v11" stroke="#4b2c20" strokeWidth="1.600" /><g transform="translate(82 27)"><g fill="#e4573d"><circle cx="0" cy="-5" r="4.600" /><circle cx="4.800" cy="-1.500" r="4.600" /><circle cx="3" cy="4" r="4.600" /><circle cx="-3" cy="4" r="4.600" /><circle cx="-4.800" cy="-1.500" r="4.600" /></g><circle r="3" fill="#f3c363" /></g></>,
    front: <g fill="none" stroke="#e3ab45" strokeWidth="2.200"><circle cx="31.500" cy="69" r="4.800" /><circle cx="88.500" cy="69" r="4.800" /></g>,
  },
  kenji: {
    wood: 'beech', cloth: '#3d526b', brow: '#1d1917',
    body: <><path d="M38 84c4 9 12 14 22 14s18-5 22-14l7 4c-4 14-15 21-29 21s-25-7-29-21z" fill="#5a7391" /><path d="M51 105v11M69 105v11" stroke={IVORY} strokeWidth="2.200" strokeLinecap="round" /></>,
    over: <><path d="M31 51c-3-8-3-15 0-20l5 2c0-6 4-11 9-13l3 5c3-5 9-8 15-7l-1 5c6-3 13-2 18 3l-4 3c7 1 12 6 13 12l-4 1c2 3 2 6 .600 10-2-7-6-11-10-13l-2 5-7-7-3 6-8-7-4 6-6-5-3 7-4-3c-4 2-7 5-8 10z" fill="#25201d" /><path d="M47 27c4-3 9-4 13-3M68 25c4 0 8 2 10 4" stroke="#4c4440" strokeWidth="1.800" fill="none" strokeLinecap="round" /></>,
    front: <><path d="M30 50C29 24 44 13 60 13s31 11 30 37" stroke="#c9503a" strokeWidth="4.600" fill="none" /><rect x="24" y="46" width="11" height="20" rx="5.500" fill="#c9503a" /><rect x="85" y="46" width="11" height="20" rx="5.500" fill="#c9503a" /><rect x="26" y="50" width="4" height="12" rx="2" fill="#e88469" /></>,
  },
  ingrid: {
    wood: 'maple', cloth: '#263d57', brow: '#a87a2c',
    behind: <path d="M32 46c-4 10-3 20 1 27h54c4-7 5-17 1-27z" fill="#d9ab4c" />,
    body: <><path d="M41 76h38c3 0 4 3 4 6s-2 7-5 8c-11 3-25 3-36 0-3-1-5-5-5-8s1-6 4-6z" fill="#34506f" /><path d="M46 79v9M53 80v10M60 80v10M67 80v10M74 79v9" stroke="#263d57" strokeWidth="1.500" /></>,
    over: <><path d={`${CAP}c-3-9-13-14.500-28.600-15C44 35.500 34.500 41 31.400 50z`} fill="#e6bd62" /><g fill="#efcd7d" stroke="#b98a34" strokeWidth="1.300">{[[-33, 0], [-22, 0], [-11, 0], [0, 0], [11, 0], [22, 0], [33, 0]].map(([a]) => <ellipse key={a} cx="60" cy="21.500" rx="8.400" ry="5.400" transform={`rotate(${a! * 1.75} 60 52) rotate(${a! < 0 ? -16 : 16} 60 21.500)`} />)}</g></>,
    front: <g fill={IVORY} stroke="#cdbb95" strokeWidth=".8"><circle cx="32" cy="65" r="2.800" /><circle cx="88" cy="65" r="2.800" /></g>,
  },
  viktor: {
    wood: 'beech', cloth: '#30343d', brow: '#6d675c', mouth: 74,
    body: <><path d="M44 84h32l-16 30z" fill={IVORY} /><path d="M44 84 60 116 48 124H30zM76 84 60 116l12 8h18z" fill="#444a56" /><path d="m56 95 4-3 4 3-2 6 3 15-5 5-5-5 3-15z" fill="#8c2f3d" /></>,
    behind: <path d="M31 48c-4 3-4 12 0 16zM89 48c4 3 4 12 0 16z" fill="#a39c8d" />,
    front: <><path d="M32 57c1 5 5 8 10 8 6-3 12-3 18 1 6-4 12-4 18-1 5 0 9-3 10-8 3 20-8 38-28 41-20-3-31-21-28-41z" fill="#bdb6a6" /><path d="M60 67c-5-4-11-3-16 1 4 5 11 6 16 3 5 3 12 2 16-3-5-4-11-5-16-1z" fill="#d6d0c2" /><path d="M45 79c2 6 6 10 9 12M75 79c-2 6-6 10-9 12M60 82v11" stroke="#9a9383" strokeWidth="1.700" fill="none" strokeLinecap="round" /></>,
  },
  adaeze: {
    wood: 'walnut', cloth: '#5a2d6e', brow: '#1a0c06',
    behind: <path d="M22 34C14 16 32 2 52 5c8-8 34-6 40 6 12 4 14 18 5 27z" fill="#6f3a86" />,
    body: <><path d="M36 86c6 8 14 12 24 12s18-4 24-12l5 3c-5 12-16 18-29 18s-24-6-29-18z" fill="#e3ab45" /><g fill="#d9593f"><circle cx="42" cy="93" r="3" /><circle cx="50" cy="98" r="3" /><circle cx="60" cy="100" r="3.400" /><circle cx="70" cy="98" r="3" /><circle cx="78" cy="93" r="3" /></g></>,
    over: <><path d="M29.500 43C25 26 38 12 60 12s35 14 30.500 31C82 35 72 32.500 60 32.500S38 35 29.500 43z" fill="#7d4696" /><path d="M29.500 43c8-9 19-12.500 30.500-12.500S82 34 90.500 43l1-6.500C83 29 72 25.500 60 25.500S37 29 28.500 36.500z" fill="#e3ab45" /><path d="M36 24c8-8 22-12 38-8M40 12c10-4 26-5 38 2M84 13c5 5 7 12 6 18" stroke="#e3ab45" strokeWidth="2" fill="none" strokeLinecap="round" /></>,
    front: <g fill="#e3ab45"><circle cx="32" cy="65" r="2.400" /><path d="m32 68 4 7-4 5-4-5zM88 68l4 7-4 5-4-5z" /><circle cx="88" cy="65" r="2.400" /></g>,
  },
  stockfish: {
    wood: 'slate', cloth: '#46737b', brow: '#1d3a41', mouth: 70,
    behind: <><path d="M60 26C54 14 58 5 70 2c-2 7 2 12 8 18l-6 12z" fill="#38616a" /><path d="M33 58C20 50 11 54 7 64c8-2 9 5 8 11 8 0 16-3 20-9zM87 58c13-8 22-4 26 6-8-2-9 5-8 11-8 0-16-3-20-9z" fill="#5d8b92" /><path d="M31 59c-8-3-14-2-19 2M31 64c-6 0-9 2-12 6M89 59c8-3 14-2 19 2M89 64c6 0 9 2 12 6" stroke="#38616a" strokeWidth="1.600" fill="none" strokeLinecap="round" /></>,
    body: <><path d="M36 124c2-20 11-32 24-32s22 12 24 32z" fill="#e9e2cb" /><path d="M42 111c6 4 12 4 18 0 6 4 12 4 18 0M45 101c5 3 10 3 15 0 5 3 10 3 15 0" stroke="#b9c3b1" strokeWidth="1.800" fill="none" strokeLinecap="round" /><path d="M21 106c4 3 8 3 11 0M88 106c4 3 8 3 11 0" stroke="#38616a" strokeWidth="1.800" fill="none" strokeLinecap="round" /></>,
    over: <><path d="M36 66c6 12 14 16 24 16s18-4 24-16c-6 5-14 7-24 7s-18-2-24-7z" fill="#dfe3cf" opacity=".9" /><path d="M45 34c5-3 9-3 14 0M61 34c5-3 9-3 14 0M53 28c5-3 9-3 14 0" stroke="#38616a" strokeWidth="1.700" fill="none" strokeLinecap="round" opacity=".75" /></>,
  },
  // Someone from outside the workshop: turned, but not painted.
  rival: {
    wood: 'beech', cloth: '#d6a970', brow: '#8a5a2c',
    body: <g stroke="#a56d3b" strokeWidth="1.500" fill="none" opacity=".6"><path d="M16 104c14-8 30-11 44-11s30 3 44 11M12 114c15-7 32-10 48-10s33 3 48 10" /></g>,
    over: <g stroke="#a56d3b" strokeWidth="1.500" fill="none" opacity=".55" strokeLinecap="round"><path d="M36 37c7-5 15-7.500 24-7.500S77 32 84 37M42 29.500c5-3 11-4.500 18-4.500s13 1.500 18 4.500" /></g>,
  },
  sessa: {
    wood: 'cherry', cloth: '#1f4a40', brow: '#efe9da', mouth: 74,
    behind: <path d="M60 12C32 12 22 34 24 62c1 14 6 24 14 30h44c8-6 13-16 14-30 2-28-8-50-36-50z" fill="#17362f" />,
    body: <><path d="M17 122c1-16 8-28 20-33l10 33zM103 122c-1-16-8-28-20-33l-10 33z" fill="#28594d" /><path d="M37 89c-1 13 3 25 9 34M83 89c1 13-3 25-9 34" stroke="#f3c363" strokeWidth="2.200" fill="none" /><g fill="#f3c363"><ellipse cx="29" cy="102" rx="1.800" ry="3" /><ellipse cx="25" cy="112" rx="1.800" ry="3" /><ellipse cx="32" cy="112" rx="1.800" ry="3" /><ellipse cx="91" cy="102" rx="1.800" ry="3" /><ellipse cx="88" cy="112" rx="1.800" ry="3" /><ellipse cx="95" cy="112" rx="1.800" ry="3" /></g></>,
    over: <><path d="M30 56c-3-26 10-38 30-38s33 12 30 38c-3-14-12-22-30-22s-27 8-30 22z" fill="#1f4a40" /><path d="M30 56c3-14 12-22 30-22s27 8 30 22" stroke="#f3c363" strokeWidth="2.400" fill="none" strokeLinecap="round" /></>,
    front: <><path d="M35 62c2 4 5 5 9 5 5-3 11-3 16 1 5-4 11-4 16-1 4 0 7-1 9-5 2 16-5 35-25 50-20-15-27-34-25-50z" fill="#f2ecdd" /><path d="M60 68c-5-4-11-3-17 2 6 3 13 4 17 1 4 3 11 2 17-1-6-5-12-6-17-2z" fill="#fffaf0" /><path d="M47 82c2 8 6 15 10 20M73 82c-2 8-6 15-10 20M60 84v18" stroke="#d6cdb8" strokeWidth="1.700" fill="none" strokeLinecap="round" /></>,
  },
}

const MOUTHS: Record<Mood, ReactNode> = {
  calm: <path d="M53 0c4 3 10 3 14 0" />,
  thinking: <path d="M55 1.500c4-1.500 7-1.500 11-3" />,
  pleased: <path d="M50-2c4 8 16 8 20 0-6 2-14 2-20 0z" fill="#7c2f27" />,
  worried: <path d="M52 2.500c3-3.500 5-3 8-1s5 2 8-1.500" />,
  startled: <ellipse cx="60" cy="1" rx="3.600" ry="4.600" fill="#7c2f27" />,
}
// Each brow as its two ends' height and its lift, left then right.
const BROWS: Record<Mood, [string, string]> = {
  calm: ['M42 41c4-3 9-3 13-1', 'M78 41c-4-3-9-3-13-1'],
  thinking: ['M42 42c4-2 9-1 13 1', 'M78 37c-4-4-9-4-13-1'],
  pleased: ['M42 39c4-4 9-4 13-1', 'M78 39c-4-4-9-4-13-1'],
  worried: ['M42 43c3-3 8-6 13-6', 'M78 43c-3-3-8-6-13-6'],
  startled: ['M42 35c4-4 9-4 13-1', 'M78 35c-4-4-9-4-13-1'],
}
const GAZE: Record<Mood, [number, number]> = { calm: [0, 0], thinking: [2.200, -2.400], pleased: [0, 0], worried: [-1, 1.400], startled: [0, 0] }

/** Blinks now and then, at no fixed time. Between blinks nothing runs, so a room full of faces costs next to nothing. */
function useBlink() {
  const eyes = useRef<SVGGElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer: ReturnType<typeof setTimeout>
    const wait = () => {
      timer = setTimeout(() => {
        if (!document.hidden) eyes.current?.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.08)' }, { transform: 'scaleY(1)' }], { duration: 170, easing: 'ease-in-out' })
        wait()
      }, 2200 + Math.random() * 5500)
    }
    wait()
    return () => clearTimeout(timer)
  }, [])
  return eyes
}

/** `tag` is the letter on the name tag of someone who has no face of their own here. */
export function Figure({ who, mood = 'calm', tag }: { who: string; mood?: Mood; tag?: string }) {
  const look = LOOKS[who] ?? LOOKS.pip!
  const [light, middle, dark] = WOODS[look.wood]
  const id = useId()
  const eyes = useBlink()
  const [dx, dy] = GAZE[mood]
  const wide = mood === 'startled' ? 1.16 : 1
  const mouth = look.mouth ?? 67
  return (
    <svg className={`figure ${mood}`} viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}h`} cx=".36" cy=".3" r=".85"><stop offset="0" stopColor={light} /><stop offset=".55" stopColor={middle} /><stop offset="1" stopColor={dark} /></radialGradient>
        <linearGradient id={`${id}s`} x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity=".2" /><stop offset=".32" stopColor="#fff" stopOpacity="0" /><stop offset=".62" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".34" /></linearGradient>
        <clipPath id={`${id}b`}><path d="M12 124c0-26 16-41 48-41s48 15 48 41z" /></clipPath>
      </defs>
      <g>
        {look.behind}
        <g clipPath={`url(#${id}b)`}>
          <path d="M12 124c0-26 16-41 48-41s48 15 48 41z" fill={look.cloth} />
          {look.body}
          {who === 'rival' && <g transform="rotate(-4 60 106)"><rect x="43" y="95" width="34" height="21" rx="3.500" fill={IVORY} stroke="#b99e6d" strokeWidth="1" /><rect x="56" y="92" width="8" height="5" rx="1.500" fill="#8d6a3d" /><text x="60" y="111.500" textAnchor="middle" fontSize="16" fontWeight="700" fill={INK}>{tag?.toUpperCase()}</text></g>}
          <path d="M12 124c0-26 16-41 48-41s48 15 48 41z" fill={`url(#${id}s)`} />
        </g>
        <ellipse cx="60" cy="81.500" rx="17" ry="5.500" fill={dark} />
        <ellipse cx="60" cy="79.500" rx="17" ry="5" fill={`url(#${id}h)`} />
        <g className="head">
          <circle cx="60" cy="52" r="29" fill={`url(#${id}h)`} />
          <g fill="none" stroke={dark} strokeWidth="1.100" opacity=".28"><path d="M38 66c8 10 32 12 44 0M44 73c9 6 23 6 32 0" /><path d="M86 42c2 7 2 13-1 20" /></g>
          {who !== 'stockfish' && <g fill="#c8472f" opacity={look.wood === 'walnut' ? 0.2 : 0.22}><circle cx="42" cy="61" r="5.400" /><circle cx="78" cy="61" r="5.400" /></g>}
          {look.over}
          {mood === 'pleased' ? (
            <g fill="none" stroke={INK} strokeWidth="2.800" strokeLinecap="round"><path d="M43 53c2.500-5.500 8.500-5.500 11 0M66 53c2.500-5.500 8.500-5.500 11 0" /></g>
          ) : (
            <g className="eyes" ref={eyes}>
              {[48.500, 71.500].map((x) => (
                <g key={x} transform={`translate(${x} 52) scale(${wide})`}>
                  <ellipse rx="5.600" ry="6.600" fill="#fbf7ec" stroke={INK} strokeWidth="1.100" />
                  <circle cx={dx} cy={dy} r={mood === 'startled' ? 2.500 : 3.400} fill={INK} />
                  <circle cx={dx - 1.100} cy={dy - 1.300} r="1.050" fill="#fff" />
                </g>
              ))}
            </g>
          )}
          <g fill="none" stroke={look.brow} strokeWidth={who === 'viktor' ? 5 : 3} strokeLinecap="round"><path d={BROWS[mood][0]} /><path d={BROWS[mood][1]} /></g>
          {look.front}
          <g transform={`translate(0 ${mouth})`} fill="none" stroke={INK} strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round">{MOUTHS[mood]}</g>
        </g>
      </g>
    </svg>
  )
}
