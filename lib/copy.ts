import type { Lang } from "./lang";

/** Fixed bilingual strings. Everything the model writes is matched to the group's language too. */
export const copy = {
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
