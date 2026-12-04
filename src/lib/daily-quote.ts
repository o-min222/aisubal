/**
 * t447u: 오늘의 한마디 — one real, sourced AI/computing quote per KST day, shown under the logo while the app opens.
 * Static and bundled on purpose: no network, no DB, nothing added to startup. Each entry's source is in the comment
 * above it (checked Dec 2026 against the primary text, Wikiquote's sourced list, or Quote Investigator).
 * `en` is the original wording; `ko` is our translation.
 */
export type DailyQuote = { en: string; ko: string; by: { en: string; ko: string } }

export const DAILY_QUOTES: readonly DailyQuote[] = [
  // Turing, "Computing Machinery and Intelligence", Mind (1950) — closing line
  { en: 'We can only see a short distance ahead, but we can see plenty there that needs to be done.', ko: '우리는 바로 앞밖에 보지 못하지만, 그곳에도 해야 할 일은 얼마든지 보인다.', by: { en: 'Alan Turing', ko: '앨런 튜링' } },
  // Turing, "Computing Machinery and Intelligence" (1950), p. 450
  { en: 'Machines take me by surprise with great frequency.', ko: '기계는 아주 자주 나를 놀라게 한다.', by: { en: 'Alan Turing', ko: '앨런 튜링' } },
  // Turing, "Computing Machinery and Intelligence" (1950) — opening sentence
  { en: 'I propose to consider the question, "Can machines think?"', ko: '"기계는 생각할 수 있는가?"라는 질문을 생각해 보고자 한다.', by: { en: 'Alan Turing', ko: '앨런 튜링' } },
  // Ada Lovelace, Note G, Sketch of the Analytical Engine (1843)
  { en: 'The Analytical Engine has no pretensions whatever to originate any thing. It can do whatever we know how to order it to perform.', ko: '해석기관은 무언가를 스스로 만들어 낼 생각이 전혀 없다. 우리가 시키는 법을 아는 일이라면 무엇이든 해낼 뿐이다.', by: { en: 'Ada Lovelace', ko: '에이다 러브레이스' } },
  // Arthur C. Clarke, Profiles of the Future (1973 rev.) — Clarke's third law
  { en: 'Any sufficiently advanced technology is indistinguishable from magic.', ko: '충분히 발달한 기술은 마법과 구별할 수 없다.', by: { en: 'Arthur C. Clarke', ko: '아서 C. 클라크' } },
  // Norbert Wiener, God & Golem, Inc. (1964), p. 69
  { en: 'The world of the future will be an ever more demanding struggle against the limitations of our intelligence, not a comfortable hammock in which we can lie down to be waited upon by our robot slaves.', ko: '미래는 로봇 하인의 시중을 받으며 누워 있는 편안한 해먹이 아니라, 우리 지능의 한계와 벌이는 갈수록 치열한 싸움이 될 것이다.', by: { en: 'Norbert Wiener', ko: '노버트 위너' } },
  // Donald Knuth, foreword to A=B (1996)
  { en: 'Science is what we understand well enough to explain to a computer. Art is everything else we do.', ko: '과학은 컴퓨터에게 설명할 수 있을 만큼 잘 이해한 것이다. 예술은 그 밖에 우리가 하는 모든 것이다.', by: { en: 'Donald Knuth', ko: '도널드 커누스' } },
  // Marvin Minsky, "Will Robots Inherit the Earth?", Scientific American (Oct 1994)
  { en: 'Will robots inherit the earth? Yes, but they will be our children.', ko: '로봇이 지구를 물려받을까? 그렇다. 하지만 그들은 우리의 자식일 것이다.', by: { en: 'Marvin Minsky', ko: '마빈 민스키' } },
  // Marvin Minsky (1968), quoted in Whitby, Reflections on Artificial Intelligence (1996), p. 20
  { en: 'Artificial intelligence is the science of making machines do things that would require intelligence if done by men.', ko: '인공지능은 사람이 하려면 지능이 필요한 일을 기계가 하게 만드는 과학이다.', by: { en: 'Marvin Minsky', ko: '마빈 민스키' } },
  // Alan Perlis, "Epigrams on Programming" (1982), #31
  { en: 'Simplicity does not precede complexity, but follows it.', ko: '단순함은 복잡함보다 먼저 오지 않는다. 복잡함 뒤에 온다.', by: { en: 'Alan Perlis', ko: '앨런 펄리스' } },
  // Alan Perlis, "Epigrams on Programming" (1982), #79
  { en: 'A year spent in artificial intelligence is enough to make one believe in God.', ko: '인공지능 분야에서 1년을 보내면 신을 믿게 된다.', by: { en: 'Alan Perlis', ko: '앨런 펄리스' } },
  // Alan Kay, Xerox PARC meeting (1971) — Quote Investigator 2012-09-27
  { en: 'The best way to predict the future is to invent it.', ko: '미래를 예측하는 가장 좋은 방법은 미래를 발명하는 것이다.', by: { en: 'Alan Kay', ko: '앨런 케이' } },
  // Alan Kay, Creative Think seminar (20 July 1982), folklore.org
  { en: 'Point of view is worth 80 IQ points.', ko: '관점 하나가 IQ 80만큼의 가치가 있다.', by: { en: 'Alan Kay', ko: '앨런 케이' } },
  // Edsger W. Dijkstra, "The threats to computing science", EWD898 (1984)
  { en: 'The question of whether Machines Can Think is about as relevant as the question of whether Submarines Can Swim.', ko: '기계가 생각할 수 있느냐는 질문은 잠수함이 헤엄칠 수 있느냐는 질문만큼이나 의미가 있다.', by: { en: 'Edsger W. Dijkstra', ko: '에츠허르 데이크스트라' } },
  // I. J. Good, "Speculations Concerning the First Ultraintelligent Machine", Advances in Computers 6 (1965)
  { en: 'The first ultraintelligent machine is the last invention that man need ever make.', ko: '최초의 초지능 기계는 인류가 만들어야 할 마지막 발명품이다.', by: { en: 'I. J. Good', ko: 'I. J. 굿' } },
  // J. C. R. Licklider, "Man-Computer Symbiosis", IRE Transactions on Human Factors in Electronics (March 1960)
  { en: 'The hope is that, in not too many years, human brains and computing machines will be coupled together very tightly.', ko: '머지않아 사람의 뇌와 컴퓨터가 아주 긴밀하게 하나로 이어지기를 바란다.', by: { en: 'J. C. R. Licklider', ko: 'J. C. R. 리클라이더' } },
  // Grace Hopper, "The Wit and Wisdom of Grace Hopper", OCLC Newsletter No. 167 (1987) — Quote Investigator 2014-11-27
  { en: 'Humans are allergic to change. They love to say, "We\'ve always done it this way." I try to fight that.', ko: '사람은 변화에 알레르기가 있다. "늘 이렇게 해 왔어"라고 말하길 좋아한다. 나는 그것과 싸우려 한다.', by: { en: 'Grace Hopper', ko: '그레이스 호퍼' } },
  // Grace Hopper, same compilation (Philip Schieber, OCLC Newsletter No. 167, Mar/Apr 1987)
  { en: 'A human must turn information into intelligence or knowledge. We\'ve tended to forget that no computer will ever ask a new question.', ko: '정보를 지혜나 지식으로 바꾸는 건 사람의 몫이다. 어떤 컴퓨터도 새로운 질문을 던지지 않는다는 걸 우리는 자주 잊는다.', by: { en: 'Grace Hopper', ko: '그레이스 호퍼' } },
  // Steve Jobs, "Memory & Imagination" (Library of Congress film, 1990)
  { en: 'What a computer is to me is it\'s the most remarkable tool that we\'ve ever come up with, and it\'s the equivalent of a bicycle for our minds.', ko: '내게 컴퓨터는 인류가 만든 가장 놀라운 도구이고, 우리 마음을 위한 자전거와 같다.', by: { en: 'Steve Jobs', ko: '스티브 잡스' } },
  // Roy Amara (c. 1978), "Amara's law"
  { en: 'We tend to overestimate the effect of a technology in the short run and underestimate the effect in the long run.', ko: '우리는 기술의 효과를 단기적으로는 과대평가하고, 장기적으로는 과소평가하는 경향이 있다.', by: { en: 'Roy Amara', ko: '로이 아마라' } },
  // William Gibson, NPR Talk of the Nation (30 Nov 1999) — Quote Investigator 2012-01-24
  { en: 'The future is already here — it\'s just not very evenly distributed.', ko: '미래는 이미 와 있다. 다만 고르게 퍼져 있지 않을 뿐이다.', by: { en: 'William Gibson', ko: '윌리엄 깁슨' } },
  // Stephen Hawking, Stuart Russell, Max Tegmark, Frank Wilczek, The Independent (1 May 2014)
  { en: 'Success in creating AI would be the biggest event in human history.', ko: 'AI를 만드는 데 성공한다면 그것은 인류 역사상 가장 큰 사건이 될 것이다.', by: { en: 'Stephen Hawking et al.', ko: '스티븐 호킹 외' } },
  // Kevin Kelly, "The Three Breakthroughs That Have Finally Unleashed AI on the World", Wired (Oct 2014)
  { en: 'The business plans of the next 10,000 startups are easy to forecast: Take X and add AI.', ko: '다음 1만 개 스타트업의 사업 계획은 쉽게 예측할 수 있다. X에 AI를 더하면 된다.', by: { en: 'Kevin Kelly', ko: '케빈 켈리' } },
  // Pedro Domingos, The Master Algorithm (2015); UW News Q&A (17 Sep 2015)
  { en: 'People worry that computers will get too smart and take over the world, but the real problem is that they\'re too stupid and they\'ve already taken over the world.', ko: '사람들은 컴퓨터가 너무 똑똑해져 세상을 지배할까 걱정하지만, 진짜 문제는 컴퓨터가 너무 멍청한데 이미 세상을 지배하고 있다는 것이다.', by: { en: 'Pedro Domingos', ko: '페드로 도밍고스' } },
  // Andrew Ng, "Artificial Intelligence is the New Electricity", Stanford MSx Future Forum (25 Jan 2017)
  { en: 'AI is the new electricity.', ko: 'AI는 새로운 전기다.', by: { en: 'Andrew Ng', ko: '앤드루 응' } },
  // Baron Schwartz, Twitter (15 Nov 2017)
  { en: 'When you\'re fundraising, it\'s AI. When you\'re hiring, it\'s ML. When you\'re implementing, it\'s linear regression. When you\'re debugging, it\'s printf().', ko: '투자받을 땐 AI, 채용할 땐 ML, 구현할 땐 선형 회귀, 디버깅할 땐 printf().', by: { en: 'Baron Schwartz', ko: '배런 슈워츠' } },
  // Sundar Pichai, MSNBC/Recode "Revolution" interview (Jan 2018)
  { en: 'AI is one of the most important things humanity is working on. It\'s more profound than, I don\'t know, electricity or fire.', ko: 'AI는 인류가 매달리고 있는 가장 중요한 일 중 하나다. 글쎄, 전기나 불보다도 더 근본적이다.', by: { en: 'Sundar Pichai', ko: '순다르 피차이' } },
  // Fei-Fei Li, testimony to the U.S. House Science Committee (26 June 2018)
  { en: 'There\'s nothing "artificial" about AI. It\'s inspired by people, it\'s created by people, and — most importantly — it impacts people.', ko: 'AI에 "인공적인" 것은 없다. 사람에게서 영감을 받고, 사람이 만들고, 무엇보다 사람에게 영향을 준다.', by: { en: 'Fei-Fei Li', ko: '페이페이 리' } },
  // Rich Sutton, "The Bitter Lesson" (13 March 2019)
  { en: 'We want AI agents that can discover like we can, not which contain what we have discovered.', ko: '우리가 원하는 AI는 우리가 발견한 것을 담은 AI가 아니라, 우리처럼 발견할 수 있는 AI다.', by: { en: 'Rich Sutton', ko: '리치 서튼' } },
  // DeepMind's founding mission (2010), Demis Hassabis — MIT Technology Review (31 Mar 2016)
  { en: 'Solve intelligence, and then use that to solve everything else.', ko: '지능을 풀어내고, 그다음 그것으로 나머지 모든 것을 푼다.', by: { en: 'Demis Hassabis', ko: '데미스 허사비스' } },
  // Andrej Karpathy, X/Twitter (24 Jan 2023) — Quote Investigator 2024-10-20
  { en: 'The hottest new programming language is English.', ko: '요즘 가장 뜨는 프로그래밍 언어는 영어다.', by: { en: 'Andrej Karpathy', ko: '안드레이 카파시' } },
]

const DAY_MS = 86_400_000
const KST_OFFSET_MS = 9 * 3_600_000 // Korea has no DST

/** Days since 1970-01-01 on the Korean calendar: the quote changes at 00:00 KST, the same for everyone. */
export function kstDayNumber(now: Date): number {
  return Math.floor((now.getTime() + KST_OFFSET_MS) / DAY_MS)
}

/** Today's quote. A stride coprime to the list length visits every entry once per cycle without neighbours in a row. */
export function dailyQuote(now: Date = new Date(), list: readonly DailyQuote[] = DAILY_QUOTES): DailyQuote {
  const n = list.length
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  const stride = [7, 5, 3, 1].find((k) => gcd(k, n) === 1) ?? 1
  return list[(((kstDayNumber(now) * stride) % n) + n) % n]
}
