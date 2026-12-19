import { DemoVideo } from "@/components/DemoVideo";
import { PlanSimulator } from "@/components/PlanSimulator";
import { env } from "@/lib/env";
import { LiveMirror } from "@/components/LiveMirror";
import { BrainPlayground } from "@/components/BrainPlayground";
import { ActivityScenes } from "@/components/ActivityScenes";

export const dynamic = "force-dynamic";

function prettyPhone(e164: string): string {
  const m = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : e164;
}

function Wordmark() {
  return (
    <a className="brand" href="#top" aria-label="Rally home">
      <svg viewBox="0 0 44 44" fill="none" aria-hidden="true">
        <path d="M4 21C4-3 42-3 42 21C42 36 26 42 15 37L3 41L7 30Q4 27 4 21Z" fill="#ff714a" stroke="currentColor" strokeWidth="2.6"/>
        <path d="M14 23Q20 34 31 23M17 15V18M27 15V18" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
      </svg>
      Rally
    </a>
  );
}

export default function Home() {
  const phone = env.linqPhone;
  const bridge = env.bridgeReady;
  return (
    <main id="top">
      <nav className="wrap" aria-label="Main">
        <Wordmark />
        <div className="links">
          <a href="#share">How it works</a>
          <a href="#live">Live activity</a>
          <a href="/plan-board">Plan Board</a>
        </div>
        <DemoVideo />
      </nav>

      <header className="wrap hero">
        <div className="pitch">
          <h1>{bridge ? <>Different chats.<br/><em>One plan.</em></> : <>Group chats.<br/><em>Real plans.</em></>}</h1>
          <p>Your AI group planner for <strong className="imessage">iMessage</strong>{bridge && <> and <strong className="whatsapp">WhatsApp</strong></>}.</p>
          <p className="intro">From weekend hikes to family dinners, friends vote and RSVP in their own chat. Rally sends everyone the same calendar link and counts the whole party, including guests.</p>
          <div className="actions">
            {phone && <a className="cta" href={`sms:${phone}?&body=START`}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2C6 2 1 6 1 11c0 3 1.6 5.2 4 7l-1.8 4L10 20h2c6 0 11-4 11-9S18 2 12 2Z"/>
              </svg>
              Text START to Rally
            </a>}
            <a className="text-link" href="#test">Try in browser <span aria-hidden="true">↓</span></a>
          </div>
          {phone && <p className="phone">{prettyPhone(phone)} <span>·</span> No sign-up needed</p>}
        </div>
        <ActivityScenes bridge={bridge} />
      </header>

      <section id="test" aria-labelledby="simulator-title">
        <div className="wrap">
          <div className="eyebrow">Interactive demo</div>
          <div className="simulator-heading">
            <h2 id="simulator-title">Plan Friday dinner.</h2>
            <DemoVideo />
          </div>
          <noscript>Enable JavaScript to vote and RSVP in this demo.</noscript>
          <PlanSimulator bridge={bridge} />
        </div>
        <div className="wrap" id="brain">
          <div className="eyebrow">Message playground</div>
          <h2 id="tester-title">When does Rally speak?</h2>
          <noscript>Enable JavaScript to compare messages, or text Rally directly.</noscript>
          <BrainPlayground />
        </div>
      </section>

      <section id="share" className="wrap guide">
        <div className="eyebrow">How it works</div>
        <h2>From group chat to calendar.</h2>
        <ol className="steps">
          <li><h3>Pick a couple of times</h3>Text <b>START</b> in iMessage. Then ask “Rally, hike Saturday at 9 or 10 AM?”</li>
          {bridge ?
            <li><h3>Invite your friends</h3>Before voting, send <b>Rally share</b>. Share the private code with a friend. They send <b>JOIN</b> and the code to Rally on WhatsApp.</li> :
            <li><h3>Bring the group in</h3>Tap your iMessage group name, choose <b>Add Contact</b> and add Rally to start a group vote.</li>}
          <li><h3>Vote, then RSVP</h3>Vote by number or in the group poll. When the time is set, reply <b>IN</b> for yourself, <b>IN +1</b> for two or <b>OUT</b> to decline.</li>
        </ol>
        {bridge && <p className="sandbox">WhatsApp is limited to the linked sandbox phone. You can try iMessage or the browser demo independently.</p>}
        <details>
          <summary>How many people are coming?</summary>
          <p>Send <b>Rally headcount</b> to see the party size and pending replies. Voting picks the time. Your RSVP tells Rally how many seats you need. For example, <b>IN +2</b> counts you and two guests. Send <b>IN +1</b> to bring just one guest, <b>IN</b> to come alone or <b>OUT</b> to remove your whole party. Each reply replaces your last one.</p>
        </details>
        <details>
          <summary>How do I use Rally in a group?</summary>
          <p>Text START to Rally first. In iMessage, tap your group name, choose Add Contact and add Rally’s number. Ask “Rally, movie night this Friday?” or “Rally 周五看电影？” Rally suggests options, nudges missing voters and reminds the group on the day.</p>
        </details>
        <details>
          <summary>Can I mute Rally?</summary>
          <p>Send <b>Rally quiet</b> or <b>Rally 安静</b> to mute it. Send <b>Rally back</b> or <b>Rally 回来</b> to resume. Rally limits unsolicited suggestions to one per topic, with a daily cap.</p>
        </details>
        {bridge && <details>
          <summary>What gets shared between chats?</summary>
          <p>Participants share the plan, the vote and RSVP totals. Individual replies stay in their own chat. Send <b>Rally status</b> for the tally or <b>Rally leave</b> to exit. In direct chats, both sides can opt in with <b>Rally chat on</b> and forward a message with <b>Rally say</b>. Turn forwarding off with <b>Rally chat off</b>.</p>
        </details>}
      </section>

      <section id="live" className="wrap live">
        <div>
          <div className="eyebrow">Live activity</div>
          <h2>Inside the chat.</h2>
          <p>Follow the last five messages. Contact details are redacted. RSVPs, shared-plan commands and forwarded messages stay private.</p>
          <a className="text-link" href="/plan-board">Open the Plan Board →</a>
          <p className="sub">Explore votes, reminders and calendar downloads in the dashboard built with Shelled.</p>
        </div>
        <LiveMirror />
      </section>

      <footer className="wrap">
        <Wordmark />
        <span>Built with Linq and open models on Nebius Token Factory.</span>
        <a href="/api/health">Health</a><a href="/api/turns">Turns</a>
        <a href="/api/brain">Brain API</a>
      </footer>
    </main>
  );
}
