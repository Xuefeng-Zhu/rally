import type { Lang } from "./lang";

/** Fixed bilingual strings. Everything the model writes is matched to the group's language too. */
export const copy = {
  welcome: {
    zh: "嗨，我是 Rally 👋 群聊计划小管家。把我拉进你们的家庭群或朋友群，说“Rally 周五吃饭”，我来出选项、发投票、催还没回的人、定下来再提醒。想先试试？直接在这里告诉我你想约什么。",
    en: "Hi, I'm Rally 👋 the group-chat butler. Add me to your family or friends group and say \"Rally, dinner Friday?\". I'll offer options, run the vote, nudge the quiet ones, lock it and remind everyone. Want to try first? Tell me here what you're planning.",
  },
  mutedAck: { zh: "好的，我先安静 🤫 需要我的时候喊一声 Rally。", en: "Got it, going quiet 🤫 Say \"Rally\" when you need me." },
  unmutedAck: { zh: "我回来啦 👋", en: "I'm back 👋" },
  pollFallbackIntro: { zh: "回复数字投票：", en: "Reply with a number to vote:" },
  nudge: { zh: "👋 还差你一票，看看上面哪个时间方便？", en: "👋 still need your vote, which option works for you?" },
  locked: {
    zh: (what: string) => `定了 ✅ ${what}`,
    en: (what: string) => `Locked ✅ ${what}`,
  },
  icsLine: { zh: "加到日历：", en: "Add to calendar:" },
  reminder: {
    zh: (what: string) => `提醒一下：今天 ${what}，不见不散！`,
    en: (what: string) => `Reminder: today, ${what}. See you there!`,
  },
  cancelled: { zh: "好的，这个计划取消了。", en: "OK, that plan is cancelled." },
  voteNoted: { zh: "收到 👍", en: "Noted 👍" },
} as const;

export const pick = <T>(m: { zh: T; en: T }, lang: Lang): T => m[lang];
