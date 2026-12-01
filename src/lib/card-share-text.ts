// The prefilled share text, built where the page renders (server or client). Kept out of the client
// share module so server pages can call it.
/** the prefilled share line (ko/en): mine → "나는 … '빌더'가 나왔어요. 당신은?" */
export function shareText(t: (k: string, v?: Record<string, string>) => string, opts: { mine: boolean; name: string; type: string | null }): string {
  if (!opts.type) return opts.mine ? t('AI쓰발에서 내 AI 프로필 카드를 만들었어요. 당신은 어떤 유형일까요?') : t('{name}님의 AI 프로필 카드', { name: opts.name })
  return opts.mine
    ? t("나는 AI쓰발 유형 테스트에서 '{type}'가 나왔어요. 당신은?", { type: opts.type })
    : t("{name}님은 AI쓰발 유형 테스트에서 '{type}'가 나왔어요. 당신은?", { name: opts.name, type: opts.type })
}
