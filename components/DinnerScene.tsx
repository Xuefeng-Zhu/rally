// A little table for two. The sample chat is static and never touches live data.
function Pasta() {
  return (
    <svg viewBox="0 0 480 425" fill="none" stroke="#163e33" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <defs>
        <pattern id="cloth" width="38" height="38" patternUnits="userSpaceOnUse" patternTransform="rotate(-18) skewX(21)">
          <rect width="38" height="38" fill="#fff7e7" />
          <path d="M0 9.5H38M9.5 0V38" stroke="#f67a55" opacity=".51" strokeWidth="19" strokeLinecap="butt" />
          <rect width="19" height="19" fill="#e65839" stroke="none" />
        </pattern>
        <path id="star" d="M0-17Q2-2 13 0Q2 2 0 17Q-2 2-13 0Q-2-2 0-17Z" />
        <path id="basil" d="M0 0Q3-35 49-28Q43 8 0 0Z" fill="#6dac54" />
        <g id="tomato">
          <circle r="15" fill="#f45838" />
          <path d="M-7 -5Q-5-9 0-9" stroke="#fff3cc" strokeWidth="3" />
        </g>
      </defs>
      <path d="M32 303L266 223L451 335L221 408Z" fill="url(#cloth)" strokeWidth="3" />
      <ellipse cx="233" cy="328" rx="126" ry="32" fill="#204436" opacity=".85" stroke="none" />
      <path d="M173 313L174 337Q227 359 286 337L287 313Z" fill="#e6e6cd" />
      <ellipse cx="230" cy="231" rx="156" ry="45" fill="#fefbea" />
      <ellipse cx="230" cy="231" rx="140" ry="33" fill="#e8e5cd" strokeWidth="3" />
      {/* Fork, with a strand looping back into the bowl. */}
      <path d="M211 138L266 101Q277 94 287 95L301 95L412 14Q428 2 437 16Q444 29 426 39L311 109Q307 123 294 132L235 170" fill="#fffbee" />
      <path d="M230 138L281 105M241 145L290 113M252 150L296 121M397 36L421 19" strokeWidth="3"/>
      <g strokeWidth="15">
        <path d="M173 196C222 172 156 130 223 125C282 120 244 177 284 202M185 202C240 169 178 146 218 143Q244 139 245 162L251 190" />
        <path d="M173 196C222 172 156 130 223 125C282 120 244 177 284 202M185 202C240 169 178 146 218 143Q244 139 245 162L251 190" stroke="#ffcb54" strokeWidth="9"/>
      </g>
      <g transform="rotate(-30 251 131)" fill="#ffd363" strokeWidth="3.5">
        <rect x="211" y="100" width="64" height="63" rx="21" />
        {[219,230,241,252,263].map(x=><rect key={x} x={x} y={x===241?95:99} width="12" height={x===241?72:65} rx="6"/>)}
      </g>
      <path d="M106 237Q103 197 148 196Q165 158 205 181Q238 150 277 183Q313 169 331 204Q353 200 357 236L344 259L127 261Z" fill="#ffcb54"/>
      <g strokeWidth="3.4">
        <path d="M114 230Q140 192 174 222M118 237Q137 209 167 229M149 196Q185 195 186 229M159 188Q186 185 195 214M170 180Q191 178 201 201M205 181Q223 190 217 214M217 177Q231 184 231 207M229 172Q244 183 242 201M243 172Q257 182 254 204M263 177Q269 188 267 202M277 183Q285 189 280 204M286 184Q299 190 294 208M299 183Q312 189 307 207"/>
        <path d="M289 231Q312 187 343 216M302 231Q322 202 350 227M312 237Q331 216 353 238M330 205Q316 196 316 189M153 249Q161 222 198 227Q223 194 255 214Q276 191 303 214M168 248Q173 234 199 238Q221 206 260 229Q270 207 293 221M184 252Q212 246 230 222M203 256Q230 219 258 249Q274 220 310 246M223 253Q232 236 245 254M269 254Q284 232 302 257"/>
        <use href="#tomato" x="142" y="211" />
        <use href="#tomato" x="229" y="201" />
        <use href="#tomato" x="316" y="223" />
        <g transform="translate(165 192) rotate(-8)">
          <use href="#basil" transform="rotate(-28) scale(.85)" />
          <use href="#basil" transform="scale(-1 1) rotate(5)" />
          <path d="M-31-14L0 0L15-24" />
        </g>
        <g transform="translate(284 197) rotate(7)">
          <use href="#basil" /><use href="#basil" transform="rotate(-60) scale(.8)" />
          <path d="M-1-22L0 0L32-18"/>
        </g>
      </g>
      <path d="M74 231C80 359 376 385 386 231C361 278 101 280 74 231Z" fill="#fffdf4"/>
      <path d="M83 252C124 297 336 299 377 252" stroke="#ec5733" strokeWidth="5" />
      <path d="M95 279Q112 306 154 316M105 277Q119 296 136 301" stroke="#d5debe" />
      <g fill="#163e33" stroke="none">
        <ellipse cx="193" cy="303" rx="5.5" ry="10"/>
        <ellipse cx="265" cy="303" rx="5.5" ry="10"/>
        <ellipse cx="176" cy="311" rx="10" ry="5" fill="#ffac82"/>
        <ellipse cx="282" cy="311" rx="10" ry="5" fill="#ffac82"/>
      </g>
      <path d="M209 306Q228 333 250 306"/>
      <g strokeWidth="3">
        <use href="#star" transform="translate(102 146) rotate(9)" fill="#ffbe37"/>
        <use href="#star" transform="translate(56 208) scale(.65)" fill="#ffbe37"/>
        <use href="#star" transform="translate(419 246) scale(.85)" fill="#ffbe37"/>
        <path d="M159 124L149 112M174 110L171 95M187 102L194 92M389 277L403 269M396 288L414 288"/>
        <use href="#tomato" x="104" y="329" />
        <use href="#basil" transform="translate(121 343) rotate(42) scale(.64)" />
        <path d="M121 343L142 347"/>
      </g>
    </svg>
  );
}

export function DinnerScene({ bridge }: { bridge: boolean }) {
  return (
    <figure className="scene" aria-label="Example dinner vote">
      <Pasta />
      <div className="note note-first"><small>iMessage</small>Dinner at 6 or 7?</div>
      <div className="note note-next"><small>{bridge ? "WhatsApp" : "iMessage"}</small>7 works for me!</div>
      <figcaption><span aria-hidden="true">✓</span> Dinner at 7 PM</figcaption>
    </figure>
  );
}
