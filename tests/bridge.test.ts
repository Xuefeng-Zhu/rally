import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleInbound, handlePollVote, parseMessageReceived, tick, type AgentDeps } from "@/lib/agent";
import { parseWhatsApp, sendWhatsApp } from "@/lib/whatsapp";
import { getKV, setKV } from "@/lib/store";
import { MemoryKV } from "@/lib/store/memory";
import { lastTurns, loadPlan } from "@/lib/state";
import { GET as calendar } from "@/app/api/ics/[planId]/route";
import { POST as waHook } from "@/app/api/whatsapp/webhook/route";
import { POST as imHook } from "@/app/api/linq/webhook/route";
import { signStandardWebhook } from "@/lib/signature";
import { parseRSVP } from "@/lib/rsvp";
import { randomUUID } from "node:crypto";

const tasks: Array<() => Promise<void>> = [];
vi.mock("next/server", () => ({ after: (job: () => Promise<void>) => tasks.push(job) }));
const imKey = "whsec_" + Buffer.from("imessage-test").toString("base64");
const waKey = "whsec_" + Buffer.from("whatsapp-test").toString("base64");
const date = Date.parse("2026-12-19T01:00:00Z");
let now = date;
const proposal = {
  should_speak: true, action: "propose_options", topic: "Dinner", reply: "Which time?",
  options: [{label: "Sat 6pm", start_iso:"2026-12-19T18:00:00-08:00"},
    {label:"Sat 7pm",start_iso:"2026-12-19T19:00:00-08:00",place:"Garden"}],
};
const im = (text: string, group=false) => ({
  event_type:"message.received", event_id:randomUUID(),
  data:{chat:{id:"same",is_group:group},sender_handle:{handle:"+12025550111"},service:"iMessage",parts:[{type:"text",value:text}]}
});
const wa = (body:string, id="same", customer="12025550112") => ({
  type:"message.received",id:randomUUID(),timestamp:new Date(now).toISOString(),
  data:{customer,customer_kind:"phone_number",chat_id:id,message:{direction:"inbound",from:"15555550123",chat_id:id,
    created_at:new Date(now).toISOString(),parts:[{type:"text",body}]}}
});
const inbox: Record<string,string[]> = {};
const record = (id:string,text:string) => { (inbox[id] ??= []).push(text); };
const last = (id="same") => inbox[id].at(-1)!;
const deps: AgentDeps = {
  now:()=>now,
  linq:{
    sendText: async(id,p)=>{record(id,typeof p==="string"?p:p.value);return null;},
    createPoll:async (id,options)=>({chat_id:id,message_id:"poll",poll:{total_voters:0,options:options.map((text,i)=>({option_id:String(i),text}))}}),
    getChat:async id=>({id,is_group:true,service:"iMessage",handles:[{handle:"+12025550111"},{handle:"+12025550113"}]}),
    startTyping:async()=>{},createChat:async()=>({}),
  },
  whatsapp:async(id,text)=>record(id,text),
  llm:async()=>({text:JSON.stringify(proposal),telemetry:{provider:"nebius-token-factory",model:"mock",latencyMs:4,completionTokens:80,tokensPerSec:100}}),
};
const apple=(text:string, group=false)=>handleInbound(parseMessageReceived(im(text,group))!,deps);
const whats=(text:string,id?:string,customer?:string)=>handleInbound(parseWhatsApp(wa(text,id,customer))!,deps);
async function start(group=false){
  const {planId}=await apple("Rally dinner Saturday?",group);
  await apple("Rally share",group);
  const join=last().match(/JOIN [A-F0-9]{12}/)![0];
  return {planId:planId!,join};
}
beforeEach(()=>{
  now=date;
  setKV(new MemoryKV());
  for(const k of Object.keys(inbox)) delete inbox[k];
  vi.stubEnv("PUBLIC_BASE_URL","https://rally.example");
  vi.stubEnv("LINQ_API_KEY","im-test");vi.stubEnv("LINQ_WEBHOOK_SECRET",imKey);
  vi.stubEnv("LINQ_WHATSAPP_API_KEY","wa-test");vi.stubEnv("LINQ_WHATSAPP_WEBHOOK_SECRET",waKey);
  vi.stubEnv("MS_INGEST_KEY","");
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();tasks.length=0;});

it("accepts the documented event and ignores echoes, unsupported media, missing customers and wrong chat ids",()=>{
  const e=wa("2");
  expect(parseWhatsApp(e)).toMatchObject({chatId:"wa:same",sender:"+12025550112",text:"2",service:"WhatsApp"});
  expect(parseWhatsApp(wa("2","same",""))).toBeNull();
  e.data.chat_id="other";expect(parseWhatsApp(e)).toBeNull();
  e.data.chat_id="same";e.data.message.direction="outbound";expect(parseWhatsApp(e)).toBeNull();
  e.data.message.direction="inbound";e.data.message.parts[0].type="unsupported";expect(parseWhatsApp(e)).toBeNull();
});

it("validates signatures on separate endpoints and exercises both production transport formats",async()=>{
  const wire: string[][]=[];
  vi.stubEnv("NEBIUS_API_KEY","unit");vi.stubEnv("NEBIUS_MODEL_ID","mock-model");
  vi.stubGlobal("fetch",vi.fn(async(url:string,init:RequestInit)=>{
    if(url.includes("chat/completions")) return Response.json({choices:[{message:{content:JSON.stringify(proposal)}}]});
    if(url.endsWith("/typing")) return Response.json({});
    const payload=JSON.parse(String(init.body));
    const isWa=url.includes("whatsapp.messages.");
    wire.push([url,new Headers(init.headers).get("Authorization")!,isWa?payload.parts[0].body:payload.message.parts[0].value]);
    return Response.json({id:"accepted"},{status:202});
  }));
  const deliver=async(e:object,channel:"wa"|"im",secret=channel==="wa"?waKey:imKey)=>{
    const id=randomUUID(),ts=String(Math.floor(Date.now()/1000)),body=JSON.stringify(e);
    const response=await (channel==="wa"?waHook:imHook)(new Request("https://rally.example",{method:"POST",body,headers:{
      "webhook-id":id,"webhook-timestamp":ts,"webhook-signature":signStandardWebhook(secret,id,ts,body),
    }}));
    while(tasks.length) await tasks.shift()!();
    return response;
  };
  expect((await deliver(wa("START"),"wa",imKey)).status).toBe(401);
  expect((await deliver(im("START"),"im",waKey)).status).toBe(401);
  now=Date.now();
  await deliver(im("Rally dinner Saturday?"),"im");
  await deliver(im("Rally share"),"im");
  const join=wire.at(-1)![2].match(/JOIN [A-F0-9]{12}/)![0];
  await deliver(wa(join),"wa");
  await deliver(im("2"),"im");
  const event=wa("2");
  await deliver(event,"wa"); await deliver(event,"wa");
  const locked=wire.filter(x=>x[2].includes("Locked"));
  expect(locked).toHaveLength(2);
  expect(locked.map(x=>x[0])).toContain("https://whatsapp.messages.api.linqapp.com/v1/chats/same/messages");
  expect(locked.map(x=>x[1]).sort()).toEqual(["Bearer im-test","Bearer wa-test"]);
  expect(locked[0][2]).toEqual(locked[1][2]);
  const planId=locked[0][2].split("/").at(-1)!;
  const response=await calendar(new Request("https://rally.example"),{params:Promise.resolve({planId})});
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toMatch(/attachment.*\.ics/);
  const file=await response.text();
  expect(file).toContain("DTSTART:20261220T030000Z");
  expect(file).toContain("LOCATION:Garden");
  expect(file).toContain("UID:"+planId+"@rally");
  expect(JSON.stringify(await lastTurns(20))).not.toContain(join);
});

it("merges concurrent votes and sends one winner to each chat",async()=>{
  const {planId,join}=await start();
  await whats(join);
  await Promise.all([apple("2"),whats("2")]);
  expect(await loadPlan(planId)).toMatchObject({lockedOption:1,votes:{"+12025550111":[1],"+12025550112":[1]}});
  for(const id of ["same","wa:same"]) expect(inbox[id].filter(t=>t.includes("/api/ics/"))).toHaveLength(1);
  await whats("Rally cancel");expect(last("wa:same")).toContain("organizer");
  await apple("Rally cancel");expect(last("wa:same")).toContain("cancelled");
  await whats(join,"stranger","12025550199");expect(last("wa:stranger")).toContain("expired");
});

it("counts a native iMessage group vote and a WhatsApp ballot together",async()=>{
  const {planId,join}=await start(true);
  await whats(join);
  await handlePollVote({chatId:"same",eventId:"poll-event",messageId:"poll",optionId:"0",voter:"+12025550113",op:"add"},deps);
  expect((await loadPlan(planId))?.status).toBe("collecting");
  await whats("1"); expect(last()).toContain("Locked");expect(last("wa:same")).toContain(planId);
});

it("supports a WhatsApp organizer and prevents double counting the same phone",async()=>{
  const {planId}=await whats("Dinner Saturday?","phone","12025550111");
  await whats("Rally share","phone","12025550111");
  await apple(last("wa:phone").match(/JOIN [A-F0-9]{12}/)![0]);
  await apple("2");expect((await loadPlan(planId))?.participants).toEqual(["+12025550111"]);
  expect(last("wa:phone")).toContain("Locked");
});

it("does not relay ordinary texts, requires bilateral opt-in and keeps relays private",async()=>{
  const {join}=await start();await whats(join);
  await apple("Rally chat on");await apple("Rally say hello");expect(last()).toContain("No other");
  await whats("Rally chat on");await apple("Private note");
  expect(last("wa:same")).not.toContain("Private note");
  await apple("Rally say see you there");expect(last("wa:same")).toContain("see you there");
  await whats("Rally chat off");await apple("Rally say bye");expect(last()).toContain("No other");
  const mirror=JSON.stringify(await lastTurns(20));
  expect(mirror).not.toMatch(/JOIN|see you there|Private note/);
});

it("rejects stale and expired codes and handles guest departure",async()=>{
  const {planId,join}=await start();const next=(await apple("Rally share"), last().match(/JOIN [A-F0-9]{12}/)![0]);
  await whats(join);expect(last("wa:same")).toContain("expired");
  await whats(next);await whats("Rally leave");expect((await loadPlan(planId))?.participants).toHaveLength(1);
  now+=86400001;
  await whats(next);expect(last("wa:same")).toContain("expired");
});

it("respects the WhatsApp reply window and recovers a calendar with status",async()=>{
  const {planId,join}=await start();await whats(join);await whats("1");now+=86400001;
  await apple("1");expect(last()).toContain(planId);expect(last("wa:same")).not.toContain("Locked");
  await whats("Rally status");expect(last("wa:same")).toContain(planId);
  await tick(deps,[planId]);
});

it("retries a transient WhatsApp failure with the same idempotency key",async()=>{
  const fake=vi.fn().mockResolvedValueOnce(new Response(null,{status:503})).mockResolvedValueOnce(new Response(null,{status:202}));
  vi.stubGlobal("fetch",fake);await sendWhatsApp("wa:phone","Hi");
  expect(fake).toHaveBeenCalledTimes(2);
  const keys=fake.mock.calls.map(c=>c[1].headers["Idempotency-Key"]);
  expect(keys[0]).toBeTruthy();expect(keys[0]).toBe(keys[1]);
  expect(await getKV().keys("invite:")).toHaveLength(0);
});

it("notifies the organizer of joins, honors mute, and restores shared updates",async()=>{
  const {join}=await start(); await whats(join);
  expect(last()).toContain("2 people");
  await whats("Rally quiet");await apple("2");
  expect(last("wa:same")).toContain("muted");
  await whats("Rally back"); await apple("Rally lock 2");
  expect(last("wa:same")).toContain("Locked");
});

it("separates attendance from votes and keeps responses out of the mirror, history and calendar", async () => {
  const {planId, join} = await start();
  await whats(join);
  await whats("IN");
  expect(last("wa:same")).toContain("RSVP opens");
  await apple("2");
  await whats("2");
  expect(last()).toContain("Reply IN or OUT");
  expect(last()).toContain("0 attending · 0 declined · 2 pending");
  const before = await lastTurns(20);
  const history = (await getKV().get<{history:unknown[]}>("chat:same"))!.history;
  const initial = await loadPlan(planId);
  await apple("in!");
  expect(last("wa:same")).toContain("1 attending · 0 declined · 1 pending");
  expect(last("wa:same")).not.toMatch(/1202555|RSVP recorded/);
  const messages = inbox["wa:same"].length;
  await apple("Rally IN");
  expect(last()).toContain("Already marked IN");
  expect(inbox["wa:same"]).toHaveLength(messages);
  await whats("OUT");
  expect(last()).toContain("1 attending · 1 declined · 0 pending");
  expect(last()).toContain("Everyone has replied.");
  await whats("Rally RSVP in");
  expect(last()).toContain("2 attending · 0 declined · 0 pending");
  await apple("Rally headcount");
  expect(last()).toContain("2 attending");
  await whats("Rally status");
  expect(last("wa:same")).toContain("2 attending");
  expect(last("wa:same")).toContain("/api/ics/" + planId);
  expect((await loadPlan(planId))?.votes).toEqual(initial?.votes);
  const file = await calendar(new Request("https://rally.example"), {params:Promise.resolve({planId})});
  expect(await file.text()).not.toMatch(/attending|1202555|RSVP/);
  expect(await lastTurns(20)).toEqual(before);
  expect((await getKV().get<{history:unknown[]}>("chat:same"))!.history).toEqual(history);
  await whats("Rally leave");
  expect(last()).toContain("1 attending · 0 declined · 0 pending");
  expect((await loadPlan(planId))?.rsvps).toEqual({"+12025550111":"in"});
  await apple("Rally cancel");
  await apple("OUT");
  expect(last()).toContain("cancelled");
  expect((await loadPlan(planId))?.rsvps).toEqual({"+12025550111":"in"});
});

it("preserves simultaneous replies and ignores webhook redelivery and nonmembers", async () => {
  const {planId, join} = await start();
  await whats(join);
  await apple("Rally lock 2");
  const response = parseWhatsApp(wa("OUT"))!;
  await Promise.all([apple("IN"),handleInbound(response,deps)]);
  expect((await loadPlan(planId))?.rsvps).toEqual({"+12025550111":"in","+12025550112":"out"});
  expect((await handleInbound(response,deps)).decision).toBe("duplicate event");
  await whats("in", "same", "12025550199");
  expect(last("wa:same")).toContain("not on this plan");
  await whats("Rally headcount");
  expect(last("wa:same")).toContain("1 attending · 1 declined · 0 pending");
});

it("counts one phone using two channels once, even after one chat leaves",async()=>{
  const {join}=await start();
  const same=(text:string)=>whats(text,"guest","12025550111");
  await same(join);
  await apple("1");
  await apple("IN");
  await same("OUT");
  expect(last()).toContain("0 attending · 1 declined · 0 pending");
  await same("Rally leave");
  await apple("Rally status");
  expect(last()).toContain("0 attending · 1 declined · 0 pending");
});

it("supports standalone iMessage groups, including after reminders, without interpreting chatter",async()=>{
  const {planId}=await apple("Rally dinner Saturday?",true);
  await apple("2",true);
  const guest=(text:string)=>handleInbound({...parseMessageReceived(im(text,true))!,sender:"+1 (202) 555-0113"},deps);
  await handlePollVote({chatId:"same",eventId:"standalone-poll",messageId:"poll",optionId:"1",voter:"+12025550113",op:"add"},deps);
  expect(inbox.same.some(t=>t.includes("Reply IN or OUT"))).toBe(true);
  await guest("IN");
  expect(last()).toContain("1 attending · 0 declined · 1 pending");
  await apple("going out tonight",true);
  expect((await loadPlan(planId))?.rsvps).toEqual({"+12025550113":"in"});
  now=Date.parse("2026-12-20T02:00:00Z");
  await tick(deps,[planId!]);
  expect((await loadPlan(planId))?.status).toBe("reminded");
  await apple("不参加",true);
  await guest("Rally status");
  expect(last()).toContain("1 attending · 1 declined · 0 pending");
});

it("keeps counts available after a muted guest or a closed WhatsApp window resumes", async()=>{
  const {join}=await start();
  await whats(join);await apple("Rally lock 2");
  await whats("Rally quiet");await apple("IN");
  expect(last("wa:same")).toContain("muted");
  await whats("Rally back");now+=86400001;
  await apple("OUT");
  expect(last("wa:same")).not.toContain("declined");
  await whats("Rally headcount");
  expect(last("wa:same")).toContain("0 attending · 1 declined · 1 pending");
});

it("preserves an iMessage RSVP that arrives while the event reminder is being delivered",async()=>{
  const {planId}=await apple("Rally dinner Saturday?");
  await apple("2");
  now=Date.parse("2026-12-20T02:00:00Z");
  const duringReminder={...deps,linq:{...deps.linq,sendText:async()=>{
    await apple("IN");
    return null;
  }}};
  expect(await tick(duringReminder,[planId!])).toEqual({nudged:0,reminded:1});
  expect(await loadPlan(planId)).toMatchObject({status:"reminded",rsvps:{"+12025550111":"in"}});
  expect(await tick(deps,[planId!])).toEqual({nudged:0,reminded:0});
});

it("does not carry attendance into a new plan",async()=>{
  await apple("Rally dinner Saturday?");
  await apple("1");
  await apple("IN");
  const {planId}=await apple("Rally new dinner Saturday?");
  await apple("2");
  await apple("Rally headcount");
  expect(last()).toContain("0 attending · 0 declined · 1 pending");
  expect((await loadPlan(planId))?.rsvps).toBeUndefined();
});

it("counts guests across chats, replaces an answer and preserves vote and calendar privacy",async()=>{
  const {planId,join}=await start();
  await whats(join);
  await apple("IN +2");
  expect(last()).toContain("RSVP opens");
  await apple("2"); await whats("2");
  expect(last()).toContain("IN +1");
  const locked=await loadPlan(planId);
  const turns=await lastTurns(20);
  await apple("IN +2");
  expect(last()).toContain("RSVP recorded: IN +2");
  expect(last("wa:same")).toContain("Party of 3 (1 confirmed + 2 guests)\n0 declined · 1 pending");
  expect(last("wa:same")).not.toMatch(/IN \+2|1202555/);
  await whats("in+1");
  for (const id of ["same","wa:same"]) expect(last(id)).toContain("Party of 5 (2 confirmed + 3 guests)\n0 declined · 0 pending\nEveryone has replied.");
  const messages=inbox.same.length;
  await whats("Rally RSVP IN + 1!");
  expect(last("wa:same")).toContain("Already marked IN +1.");
  expect(inbox.same).toHaveLength(messages);
  await whats("参加＋2");
  await apple("Rally headcount");
  expect(last()).toContain("Party of 6 (2 confirmed + 4 guests)");
  await whats("Rally status");
  expect(last("wa:same")).toContain("Party of 6");
  expect(last("wa:same")).toContain("/api/ics/"+planId);
  await whats("OUT");
  expect(last()).toContain("Party of 3 (1 confirmed + 2 guests)\n1 declined · 0 pending");
  await apple("IN");
  expect(last("wa:same")).toContain("1 attending · 1 declined · 0 pending");
  expect((await loadPlan(planId))?.votes).toEqual(locked?.votes);
  expect((await loadPlan(planId))?.participants).toEqual(locked?.participants);
  const file=await calendar(new Request("https://rally.example"),{params:Promise.resolve({planId})});
  expect(await file.text()).not.toMatch(/guests|attending|1202555|RSVP|Party of/);
  expect(await lastTurns(20)).toEqual(turns);
});

it("private validation keeps a malformed guest count from editing attendance or entering the feed",async()=>{
  const {planId,join}=await start(); await whats(join); await apple("Rally lock 1");
  await whats("IN +1");
  const before=await loadPlan(planId);
  const turns=await lastTurns(20);
  const n=inbox.same.length;
  for(const bad of ["IN +","Rally IN +100","IN -1","IN +1.5","OUT +2","IN +two","IN +2 +3"]){
    await whats(bad);
    expect(last("wa:same")).toContain("0–99 guests");
  }
  expect(await loadPlan(planId)).toEqual(before);
  expect(inbox.same).toHaveLength(n);
  expect(await lastTurns(20)).toEqual(turns);
  await whats("IN +0");
  expect(last()).toContain("1 attending · 0 declined · 1 pending");
});

it("preserves concurrent parties, counts a guest only once and removes guests on departure",async()=>{
  const {planId,join}=await start();await whats(join);await apple("Rally lock 1");
  const event=parseWhatsApp(wa("IN +1"))!;
  await Promise.all([apple("IN +2"),handleInbound(event,deps)]);
  expect((await handleInbound(event,deps)).decision).toBe("duplicate event");
  await apple("Rally headcount");
  expect(last()).toContain("Party of 5 (2 confirmed + 3 guests)");
  await whats("Rally leave");
  expect(last()).toContain("Party of 3 (1 confirmed + 2 guests)");
  expect((await loadPlan(planId))?.rsvps).toEqual({"+12025550111":{guests:2}});
  await apple("Rally cancel");await apple("IN +3");
  expect(last()).toContain("cancelled");
});

it("replaces guests when one phone switches channels and supports native iMessage group plans",async()=>{
  const {join}=await start();
  const same=(text:string)=>whats(text,"guest","12025550111");
  await same(join); await apple("1"); await apple("IN +2"); await same("IN +1");
  expect(last()).toContain("Party of 2 (1 confirmed + 1 guest)");
  await same("Rally leave");await apple("Rally headcount");
  expect(last()).toContain("Party of 2");
  await apple("Rally cancel");
  await apple("Rally dinner Saturday?",true);
  await apple("2",true);
  await handlePollVote({chatId:"same",eventId:"v4-native-poll",messageId:"poll",optionId:"1",voter:"+12025550113",op:"add"},deps);
  await apple("IN +1",true);
  expect(last()).toContain("Party of 2 (1 confirmed + 1 guest)\n0 declined · 1 pending");
});

it("recognizes only explicit guest replies and keeps normal conversation quiet",()=>{
  expect(parseRSVP("IN +99")).toEqual({guests:99});
  expect(parseRSVP("参加 +0")).toBe("in");
  for (const text of ["in-person dinner", "out-of-town guests", "in for dinner", "Anyone bringing a +1?"]) {
    expect(parseRSVP(text)).toBeNull();
  }
});
