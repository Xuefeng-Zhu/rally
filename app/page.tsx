import { env } from "@/lib/env";
import { LiveMirror } from "@/components/LiveMirror";
import { BrainPlayground } from "@/components/BrainPlayground";

export const dynamic = "force-dynamic";

function prettyPhone(e164: string): string {
  const m = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : e164;
}

export default function Home() {
  const phone = process.env.LINQ_PHONE_E164 || process.env.NEXT_PUBLIC_LINQ_PHONE_E164 || "";
  const sms = phone ? `sms:${phone}?&body=START` : "#";
  return (
    <main>
      <div className="hero">
        <div className="eyebrow">Rally · iMessage group-chat butler</div>
        <h1>Plans that actually happen.</h1>
        <p>Add Rally to your family or friends group. It turns &ldquo;we should hang out&rdquo; into a vote, nudges whoever hasn&rsquo;t answered, locks the plan and reminds everyone. And it knows when to shut up.</p>
        <a className="cta" href={sms}>
          Text START to Rally <small>{phone ? prettyPhone(phone) : "number coming soon"}</small>
        </a>
        <div className="sub">One tap opens iMessage. No app, no login, no sign-up form.</div>
      </div>

      {env.bridgeReady && (
        <section>
          <h2>One vote across iMessage and WhatsApp</h2>
          <ol className="steps">
            <li>Ask Rally for options, then send <b>Rally share</b> before voting.</li>
            <li>Send the private invite to your friends. Each friend messages Rally with <b>JOIN</b> and the code. WhatsApp is currently limited to the linked sandbox phone.</li>
            <li>Once everyone has joined, reply with a number. Rally sends the winning time and the same calendar file to each chat.</li>
          </ol>
          <p>Send <b>Rally status</b> for the tally or <b>Rally leave</b> to exit. For direct chats, both sides can opt in with <b>Rally chat on</b> and forward a message with <b>Rally say</b>. Turn it off with <b>Rally chat off</b>.</p>
        </section>
      )}

      <section id="test">
        <h2>Test the brain</h2>
        <BrainPlayground />
      </section>

      <section>
        <h2>Add Rally to your group</h2>
        <ol className="steps">
          <li>Text <b>START</b> to Rally first (the button above), so it can reply to you.</li>
          <li>Open your group chat → tap the group name → <b>Add Contact</b> → add Rally&rsquo;s number.</li>
          <li>Say <b>&ldquo;Rally, dinner this Friday?&rdquo;</b> (or <b>&ldquo;Rally 周五吃饭&rdquo;</b>). Rally posts 2-3 options as a poll.</li>
          <li>Vote in the poll (or reply 1 / 2 / 3). Rally nudges the quiet ones, one at a time.</li>
          <li>Once there&rsquo;s a winner, Rally locks it with a calendar link and reminds the group on the day.</li>
        </ol>
        <ul className="rules">
          <li>🤫 <b>&ldquo;Rally quiet&rdquo;</b> / <b>&ldquo;Rally 安静&rdquo;</b> mutes it. <b>&ldquo;Rally back&rdquo;</b> / <b>&ldquo;Rally 回来&rdquo;</b> unmutes.</li>
          <li>Unprompted, Rally only speaks when it is confident a plan is forming, once per topic, with a daily cap.</li>
          <li>Speaks your group&rsquo;s language: English or 中文.</li>
        </ul>
      </section>

      <section>
        <h2>Live, redacted</h2>
        <LiveMirror />
      </section>

      <section>
        <h2>Plan Board (built with Shelled)</h2>
        <p>
          The companion dashboard for a group plan: options, votes, who still needs a nudge, tie-break, lock and a real .ics.{" "}
          <a href="/plan-board">Open the Plan Board →</a>
        </p>
      </section>

      <footer>
        Built on Linq (iMessage) and open models on Nebius Token Factory. The public mirror redacts contact details and omits shared-plan commands and forwarded messages.
        {" "}<a href="/api/health">/api/health</a> · <a href="/api/turns">/api/turns</a> · POST /api/brain
      </footer>
    </main>
  );
}
