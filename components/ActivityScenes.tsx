"use client";

import { useState, type ReactNode } from "react";
import { Pasta } from "./Pasta";

function Drawing({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 480 425" fill="none" stroke="#163e33" strokeWidth="4"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function Spark({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return <path transform={`translate(${x} ${y}) scale(${size})`} strokeWidth="3.5" fill="#ffbf39"
    d="M0-17Q2-2 13 0Q2 2 0 17Q-2 2-13 0Q-2-2 0-17Z"/>;
}

function Smile({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g fill="#163e33" stroke="none">
        <ellipse cx="-35" rx="6" ry="11"/><ellipse cx="35" rx="6" ry="11"/>
        <ellipse cx="-50" cy="10" rx="11" ry="5" fill="#ff986d"/>
        <ellipse cx="50" cy="10" rx="11" ry="5" fill="#ff986d"/>
      </g>
      <path d="M-17 6Q0 30 17 6"/>
    </g>
  );
}

function Pine({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-6 0V-37H6V0Z" fill="#dc9362"/>
      <path d="M0-132L-26-87H-15L-35-52H-22L-46-17Q0-7 46-17L22-52H35L15-87H26Z" fill="#469568"/>
      <path d="M0-96V-15M-11-75L0-66L10-77M-18-42L0-32L19-49" strokeWidth="3"/>
    </g>
  );
}

function Hike() {
  return (
    <Drawing>
      <g transform="translate(317 96)">
        {Array.from({length:12}, (_, i) => <path key={i} transform={`rotate(${i*30})`} d="M0-67V-81"/>)}
        <circle r="54" fill="#ffc547"/>
        <path d="M-37-10Q-30-33-9-38" stroke="#fff1aa" strokeWidth="7"/>
      </g>
      <path d="M68 288L126 158Q135 137 149 155L203 225L318 150L416 293Z" fill="#8ac3b0"/>
      <path d="M111 192L127 157Q136 138 149 155L173 187L152 181L140 195L129 183Z" fill="#fffdf4"/>
      <path d="M83 300L207 81Q224 51 244 79L377 303Z" fill="#99cb79"/>
      <path d="M225 67Q240 66 250 89L377 303L303 283L241 138Z" fill="#6cae70" stroke="none"/>
      <path d="M160 164L207 81Q224 51 244 79L296 165L255 147L232 170L209 146L189 162L182 150Z" fill="#fffdf4"/>
      <path d="M212 110L224 89M176 201L160 230M167 236L162 246" stroke="#f2f5c6" strokeWidth="6"/>
      <Smile x={226} y={210}/>
      <path d="M31 305Q90 231 213 275Q334 239 448 303Q424 385 242 391Q82 382 31 305Z" fill="#bad979"/>
      <path d="M213 275C377 283 294 316 226 327Q147 346 263 390Q210 397 151 375C91 318 251 316 267 302Q282 289 213 275Z" fill="#ffda85"/>
      <path d="M157 352Q157 338 188 332M183 365L194 371M238 305L225 307" stroke="#ce823d" strokeWidth="3"/>
      <Pine x={372} y={299} size={.83}/><Pine x={424} y={312} size={.56}/>
      <Pine x={98} y={316} size={1.12}/><Pine x={49} y={318} size={.66}/>
      <g transform="translate(329 328) rotate(7)">
        <path d="M-6 0V-87H6V0Z" fill="#e59c62"/>
        <path d="M-36-80H31L52-65L31-50H-36Z" fill="#ff714a"/>
        <path d="M-14-65H23M16-72L24-65L16-58" stroke="#fffaf0" strokeWidth="3"/>
      </g>
      <path d="M117 345L109 337M124 346L127 335M155 300L149 292M161 300L165 291M277 353L271 349M283 353L286 346M371 325L374 319M192 56L177 44M195 38L190 25M382 64Q391 60 399 70Q402 57 415 56M68 145Q80 144 85 156Q90 143 101 142" strokeWidth="3.5"/>
      <Spark x={132} y={111} size={.82}/><Spark x={33} y={200}/><Spark x={451} y={226} size={.76}/>
    </Drawing>
  );
}

function Kernel({ x, y, turn }: { x: number; y: number; turn: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`} strokeWidth="3.5">
      <path d="M-13-6C-20-24 10-33 15-12C37-14 31 15 14 14C3 32-15 22-15 11C-33 13-32-8-13-6Z" fill="#ffe69c"/>
      <path d="M-11-5Q-1-10 6 0Q13-3 16 2M-3 10L-2 3" stroke="#d58833"/>
    </g>
  );
}

function Movies() {
  return (
    <Drawing>
      <ellipse cx="228" cy="361" rx="160" ry="20" fill="#dedfbe" stroke="none"/>
      <g transform="translate(336 265) rotate(26)">
        <path d="M-52-63H52V-10Q30 0 52 13V77H-52V13Q-30 0-52-10Z" fill="#ffbb50"/>
        <path d="M-32 0H32M-30 41H30M-30 56H30" strokeDasharray="7 7"/>
        <path d="M0-52L6-39L21-37L10-26L13-12L0-19L-13-12L-10-26L-21-37L-6-39Z" fill="#ff7153"/>
      </g>
      <g transform="rotate(-7 210 240)">
        <path d="M113 190Q88 159 124 145Q110 114 154 113Q152 78 189 96Q210 57 236 96Q283 75 276 112Q316 109 305 148Q337 148 317 197Z" fill="#ffcf57"/>
        {[[137,135,0],[176,111,36],[211,92,20],[250,104,10],[280,130,-25],[223,134,20],[180,150,-20],[124,170,29],[253,163,-8],[298,170,25],[211,174,0],[157,175,-5]].map(([x,y,turn]) =>
          <Kernel key={x} x={x} y={y} turn={turn}/>)}
        <path d="M100 180H320L288 345Q211 371 132 345Z" fill="#fff8de"/>
        <path d="M101 180H134L155 351L132 345ZM176 180H199L202 357L183 355ZM299 180H318L287 345L268 350ZM245 180H267L251 355L229 357Z" fill="#f86948" stroke="none"/>
        <path d="M100 180H320L288 345Q211 371 132 345Z"/>
        <rect x="94" y="171" width="232" height="29" rx="12" fill="#fc6c48"/>
        <path d="M108 183H164M178 183H189" stroke="#ffcc8d"/>
        <ellipse cx="210" cy="272" rx="81" ry="55" fill="#fff8dd"/>
        <Smile x={210} y={267}/>
      </g>
      <Kernel x={95} y={336} turn={35}/><Kernel x={54} y={313} turn={-21}/>
      <Kernel x={298} y={51} turn={42}/><Kernel x={399} y={79} turn={22}/>
      <path d="M193 46L185 29M211 40L213 17M230 43L239 28M79 231L56 221M76 246L52 248M408 297L432 290M409 309L428 316"/>
      <Spark x={65} y={159}/><Spark x={351} y={97} size={.8}/><Spark x={431} y={227} size={.85}/>
    </Drawing>
  );
}

function RoadTrip() {
  return (
    <Drawing>
      <circle cx="336" cy="91" r="61" fill="#ffbc54"/>
      <path d="M302 64Q313 46 335 45M311 105H390M321 119H381" stroke="#ffebae" strokeWidth="6"/>
      <path d="M269 88Q265 69 285 69C288 37 330 45 329 69Q352 62 353 88Z" fill="#fffdf3"/>
      <path d="M42 338Q220 326 438 341L395 367H93Z" fill="#c4dda1" stroke="none"/>
      <path d="M29 338H440M85 361H147M165 361H179M205 376H249" strokeWidth="3"/>
      <Pine x={405} y={337} size={.97}/><Pine x={449} y={337} size={.61}/>
      <g transform="rotate(-4 215 251)">
        <path d="M130 144V120H286V149M164 91V77H202V91" strokeWidth="7"/>
        <rect x="132" y="89" width="103" height="42" rx="10" fill="#ffc451"/>
        <path d="M150 89V130M218 89V130"/>
        <rect x="235" y="97" width="55" height="34" rx="14" fill="#99c8a6"/>
        <path d="M250 98V130M274 98V130M108 132H309" strokeWidth="6"/>
        {[133,316].map(x=><g key={x}>
          <circle cx={x} cy="309" r="35" fill="#204d43"/>
          <circle cx={x} cy="309" r="18" fill="#fff4cb"/><circle cx={x} cy="309" r="6" fill="#ed9651"/>
        </g>)}
        <path d="M69 291V179Q69 145 103 145H287Q309 145 324 176L353 234L376 244Q388 249 388 268V307H356Q346 267 316 267Q284 267 276 307H174Q167 267 133 267Q101 267 93 307H69Z" fill="#ff7751"/>
        <path d="M69 227V179Q69 145 103 145H287Q309 145 324 176L353 233H69Z" fill="#fff6d8"/>
        <path d="M69 186Q69 149 103 149H285Q307 149 316 168H80" fill="#fbce68" stroke="none"/>
        <g fill="#9edbdb">
          <rect x="86" y="166" width="67" height="53" rx="9"/>
          <rect x="165" y="166" width="84" height="53" rx="9"/>
          <path d="M267 166H290Q301 165 309 183L327 219H267Z"/>
        </g>
        <path d="M106 202L126 180M121 202L133 189M186 202L205 181M202 202L213 190M278 196L289 183" stroke="#fffdf3" strokeWidth="6"/>
        <path d="M258 151V287H273M285 243H272M166 249H174M337 221H350V210" strokeWidth="3"/>
        <rect x="343" y="192" width="18" height="27" rx="6" fill="#ffbd4e"/>
        <rect x="369" y="257" width="21" height="22" rx="9" fill="#ffe89d"/>
        <path d="M69 251H88V271H69" fill="#e94536"/>
        <rect x="58" y="289" width="33" height="18" rx="7" fill="#fff4de"/>
        <rect x="355" y="289" width="43" height="18" rx="7" fill="#fff4de"/>
        <g transform="translate(59 94) scale(.68)"><Smile x={216} y={250}/></g>
      </g>
      <path d="M25 243H48M17 259H42M36 277H51M396 53L408 40M404 70L424 62M408 89H424M190 45L180 31M208 41L207 22M227 43L238 27"/>
      <Spark x={72} y={134}/><Spark x={31} y={195} size={.7}/><Spark x={444} y={236} size={.78}/>
    </Drawing>
  );
}

const activities = [
  { label: "Hike", Art: Hike, invite: "Hike at 9 or 10?", vote: "10 works!", result: "Hike at 10 AM",
    icon: "M2 19L10 4L15 13L18 8L23 19ZM7 10L10 12L13 10" },
  { label: "Dinner", Art: Pasta, invite: "Dinner at 6 or 7?", vote: "7 works for me!", result: "Dinner at 7 PM",
    icon: "M3 3V9Q3 13 7 13Q11 13 11 9V3M7 3V21M19 21V3Q14 6 15 14H19" },
  { label: "Movies", Art: Movies, invite: "Movie at 7 or 8?", vote: "8 for me!", result: "Movie at 8 PM",
    icon: "M3 10H21V21H3ZM3 10L2 5L20 2L21 7ZM7 5L10 8M14 4L17 7M10 13L15 15.5L10 18Z" },
  { label: "Road trip", Art: RoadTrip, invite: "Leave at 8 or 9?", vote: "I vote 9!", result: "Depart at 9 AM",
    icon: "M3 12L6 6H18L21 12V19H3ZM3 12H21M7 15H8M16 15H17M5 19V21M19 19V21" },
];

export function ActivityScenes({ bridge }: { bridge: boolean }) {
  const [index, setIndex] = useState(0);
  const { label, Art, invite, vote, result } = activities[index];
  return (
    <div className="examples">
      <div aria-live="polite" aria-atomic="true">
        <figure key={label} className="scene" aria-label={`Example vote for ${label}`}>
          <Art />
          <div className="note note-first"><small>iMessage</small>{invite}</div>
          <div className="note note-next"><small>{bridge ? "WhatsApp" : "iMessage"}</small>{vote}</div>
          <figcaption><span aria-hidden="true">✓</span>{result}</figcaption>
        </figure>
      </div>
      <div className="choices" role="group" aria-label="Choose an example plan">
        {activities.map((item, i) =>
          <button key={item.label} type="button" aria-pressed={index === i} onClick={() => setIndex(i)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={item.icon}/>
            </svg>
            {item.label}
          </button>
        )}
      </div>
    </div>
  );
}
