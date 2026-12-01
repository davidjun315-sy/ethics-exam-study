/** 철학자 대난투 규칙 점검.  npm run test:game */
import { opponentLevel, runBattle, seededRandom, type Fighter } from "../src/lib/game/battle.ts";
import { canUpgrade, DEFAULT_RARITY_MULT, effectiveRates, fusionProblem, nextRarity, quizCoins, RARITIES, SHARDS_FOR_CARD, statsAt, statsFor, upgradeCost } from "../src/lib/game/rules.ts";
import { teamSynergies, withSynergy } from "../src/lib/game/synergy.ts";
import { achievements, bonusText, canUseTitle, titleSynergy } from "../src/lib/game/achievements.ts";
import { rankWeekly, weekStart } from "../src/lib/game/ranking.ts";
import { buildDialogue, josa, pickResponder } from "../src/lib/game/dialogue.ts";
import { RIVALS, THOUGHTS } from "../src/lib/game/thought.ts";
import { clock, LIFE_MAX, LIFE_REGEN_SEC, lifeNow } from "../src/lib/game/lives.ts";
import { baseName, clusterNames, CONQUEST_MIN, conquestCells, conquestRarity, mainTradition, mondayOf, OTHER, rankDaily, sameName, weekReport } from "../src/lib/quiz/fun-core.ts";
import { artPrompt, faceFor, portraitSearchUrl, suggestFor } from "../src/lib/game/suggestions.ts";

let failed = 0;
const check = (label: string, ok: boolean, d = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${label}${d ? ` — ${d}` : ""}`);
};

// 능력치 · 강화
check("Lv.1 = 기본 능력치", JSON.stringify(statsAt({ atk: 50, hp: 400 }, 1)) === '{"atk":50,"hp":400}');
check("Lv.5 = 기본의 148%", JSON.stringify(statsAt({ atk: 50, hp: 400 }, 5)) === '{"atk":74,"hp":592}');
check("강화 비용: Lv1→2 조각1·50코인, Lv4→5 조각4·250코인", upgradeCost(1).shards === 1 && upgradeCost(1).coins === 50 && upgradeCost(4).shards === 4 && upgradeCost(4).coins === 250);
check("강화 가능 판정", canUpgrade({ level: 1, shards: 1 }, 50, 5).ok && canUpgrade({ level: 1, shards: 0 }, 999, 5).reason === "조각 부족" && canUpgrade({ level: 2, shards: 5 }, 10, 5).reason === "코인 부족" && canUpgrade({ level: 5, shards: 9 }, 999, 5).reason === "최대 레벨");

// 학습 코인
const q = (o: Partial<Parameters<typeof quizCoins>[0]>) => quizCoins({ format: "fill", selfGraded: false, result: "correct", answerLength: 3, xpAwarded: true, reconquered: false, ...o });
check("기입형 정답 20 · 오답 5", q({}).base === 20 && q({ result: "wrong" }).base === 5);
check("서술형 완벽 30 · 부분 15 (답안 30자 이상)", q({ format: "essay", selfGraded: true, answerLength: 40 }).base === 30 && q({ format: "essay", selfGraded: true, result: "partial", answerLength: 40 }).base === 15);
check("서술형 자기평가 악용 방지: 답안 없이 '완벽'이면 5만", q({ format: "essay", selfGraded: true, answerLength: 0 }).base === 5 && q({ format: "essay", selfGraded: true, answerLength: 10 }).reconquer === 0);
check("자기평가 기입형도 답을 써야 정답 코인", q({ selfGraded: true, answerLength: 0 }).base === 5 && q({ selfGraded: true, answerLength: 3 }).base === 20);
check("자동 채점 기입형은 서버 판정이라 제한 없음", q({ selfGraded: false, answerLength: 1 }).base === 20);
check("재정복 +15 (정답일 때만)", q({ reconquered: true }).reconquer === 15 && q({ reconquered: true, result: "wrong" }).reconquer === 0);
check("같은 문제 같은 날 (경험치 없음) → 코인 0", q({ xpAwarded: false }).base === 0 && q({ xpAwarded: false, reconquered: true }).reconquer === 0);

// 확률: 모든 사상가가 네 등급 모두로 나오므로 네 등급 전체 비율
const er = effectiveRates({ common: 60, rare: 28, epic: 10, legendary: 2 });
check("등급 확률 (네 등급 합 100%)", Math.abs(er.common - 0.6) < 1e-9 && Math.abs(er.legendary - 0.02) < 1e-9 && Math.abs(RARITIES.reduce((n, r) => n + er[r], 0) - 1) < 1e-9);

// 등급 · 합성
const base = { atk: 40, hp: 300 };
check("등급 배율: 일반 1.00 · 희귀 1.20 · 영웅 1.45 · 전설 1.75", JSON.stringify(statsFor(base, "common", 1)) === '{"atk":40,"hp":300}' && JSON.stringify(statsFor(base, "legendary", 1)) === '{"atk":70,"hp":525}');
check("같은 사상가·같은 레벨이면 등급이 오를수록 능력치 증가 (모든 레벨)", [1, 2, 3, 4, 5].every((lv) => RARITIES.slice(1).every((r, i) => { const lo = statsFor(base, RARITIES[i], lv); const hi = statsFor(base, r, lv); return hi.atk > lo.atk && hi.hp > lo.hp; })));
check("레벨과 등급은 독립 (희귀 Lv.3 = 기본×1.2×1.24)", JSON.stringify(statsFor(base, "rare", 3)) === JSON.stringify(statsAt({ atk: 48, hp: 360 }, 3)));
check("진화 단계: 일반→희귀→영웅→전설, 전설은 끝", nextRarity("common") === "rare" && nextRarity("rare") === "epic" && nextRarity("epic") === "legendary" && nextRarity("legendary") === null);
check("카드 분해 → 강화석: 일반 불가 · 희귀 1 · 영웅 2 · 전설 4", SHARDS_FOR_CARD.common === 0 && SHARDS_FOR_CARD.rare === 1 && SHARDS_FOR_CARD.legendary === 4);
const fp = (b: Parameters<typeof fusionProblem>[0], m: Parameters<typeof fusionProblem>[1], featured: string | null = null) => fusionProblem(b, m, { fusionCount: 2, featuredId: featured, coins: 0, cost: 0 });
const C = (id: string, rarity: "common" | "rare" | "epic" | "legendary", locked = false, philosopherId = "kohlberg") => ({ cardId: id, rarity, locked, philosopherId });
check("합성 가능: 같은 사상가 · 같은 등급 2장 (일반 콜버그 + 일반 콜버그)", fp(C("a", "common"), [C("b", "common")]) === null);
check("합성 불가: 다른 사상가 (일반 콜버그 + 일반 루소)", fp(C("a", "common"), [C("b", "common", false, "rousseau")]) === "같은 사상가 카드끼리만 합성할 수 있습니다");
check("합성 불가: 다른 등급", fp(C("a", "common"), [C("b", "rare")]) === "같은 등급끼리만 합성할 수 있습니다");
check("합성 불가: 전설", fp(C("a", "legendary"), [C("b", "legendary")]) === "전설은 최고 등급입니다");
check("합성 불가: 같은 카드 두 번 · 잠금 · 대표 카드", fp(C("a", "common"), [C("a", "common")]) !== null && fp(C("a", "common"), [C("b", "common", true)]) !== null && fp(C("a", "common"), [C("b", "common")], "b") !== null);
check("합성 불가: 재료 수", fp(C("a", "common"), []) !== null);


// 배틀
const F = (key: string, atk: number, hp: number, effect: Fighter["skillEffect"] = "strike"): Fighter => ({ key, philosopherId: key, name: key, atk, hp, skillName: `${key} 필살기`, skillEffect: effect });
const me = [F("me-0", 50, 400, "stun"), F("me-1", 45, 380, "heal"), F("me-2", 55, 360, "sweep")];
const foe = [F("foe-0", 48, 390, "guard"), F("foe-1", 52, 370, "strike"), F("foe-2", 44, 420, "heal")];
const a = runBattle(me, foe, "seed-1");
const b = runBattle(me, foe, "seed-1");
check("같은 시드 → 같은 결과 (서버 결정, 화면은 재생)", JSON.stringify(a) === JSON.stringify(b));
check("배틀은 한쪽 전멸 또는 제한 횟수로 끝남", a.events[a.events.length - 1].t === "end" && a.actions <= 90);
{
  const lens = Array.from({ length: 100 }, (_, i) => runBattle(me, foe, `len-${i}`).actions).sort((x, y) => x - y);
  check("배틀 길이 적당 (행동 중앙값 20~50회 · 최대 70회)", lens[50] >= 20 && lens[50] <= 50 && lens[99] <= 70, `median ${lens[50]}, max ${lens[99]}`);
}
check("필살기가 실제로 발동 (4종 이상)", new Set(a.events.filter((x) => x.t === "skill").map((x) => (x.t === "skill" ? x.effect : ""))).size >= 4);
{
  const many = Array.from({ length: 30 }, (_, i) => runBattle(me, foe, `fx-${i}`));
  check("기절 → 다음 행동 쉼", many.some((r) => r.events.some((x) => x.t === "stunned")));
  check("수호막 → 피해 절반 표시", many.some((r) => r.events.some((x) => (x.t === "attack" && x.shielded) || (x.t === "skill" && x.hits.some((h) => h.shielded)))));
}
check("쓰러진 카드는 다시 행동하지 않음", (() => {
  const dead = new Set<string>();
  for (const e of a.events) {
    if (e.t === "faint") dead.add(e.target);
    if ((e.t === "attack" || e.t === "skill" || e.t === "stunned") && dead.has(e.actor)) return false;
  }
  return true;
})());
const strong = runBattle(me.map((f) => ({ ...f, atk: f.atk * 3, hp: f.hp * 3 })), foe, "x");
check("훨씬 강한 덱이 이김", strong.winner === "me");
let wins = 0;
for (let i = 0; i < 200; i++) if (runBattle(me, me.map((f) => ({ ...f, key: f.key.replace("me", "foe") })), `mirror-${i}`).winner === "me") wins++;
check("같은 덱끼리는 승률이 한쪽으로 쏠리지 않음 (20~80%)", wins >= 40 && wins <= 160, `${wins}/200`);
check("난수 범위 0~1", (() => { const r = seededRandom("z"); for (let i = 0; i < 1000; i++) { const v = r(); if (v < 0 || v >= 1) return false; } return true; })());
check("상대 레벨: 평균 기준 쉬움 -1 · 어려움 +1 (1~최대)", opponentLevel([2, 3, 3], "easy", 5) === 2 && opponentLevel([5, 5, 5], "hard", 5) === 5 && opponentLevel([1, 1, 1], "easy", 5) === 1);

{
  // 밸런스: 전설 덱 vs 일반 덱 (같은 사상가·레벨) → 전설이 대부분 이김, 일반 덱끼리는 반반
  const deck = (r: "common" | "legendary", side: string) => (["strike", "heal", "sweep"] as const).map((e, i) => { const st = statsFor(base, r, 1, DEFAULT_RARITY_MULT); return F(`${side}-${i}`, st.atk, st.hp, e); });
  let w = 0;
  for (let i = 0; i < 200; i++) if (runBattle(deck("legendary", "me"), deck("common", "foe"), `bal-${i}`).winner === "me") w++;
  check("밸런스: 전설 덱은 일반 덱을 거의 이김 (등급 의미 있음)", w >= 180, `${w}/200`);
}
// 제안
check("이름·별칭으로 제안 찾기", suggestFor("왕양명", ["왕수인"], "동양윤리").skill === "치양지" && suggestFor("칸트", [], "서양윤리").quote === "오늘의 의무는 다했는가?");
check("모르는 사상가는 분류별 기본값 + 재구성 표시", suggestFor("가상인물", [], "사회사상").effect === "guard" && suggestFor("가상인물", [], "사회사상").basis === "reconstruction");
check("생존 인물 프롬프트: 사실적 얼굴 금지", artPrompt({ name: "싱어", originalName: "Peter Singer", era: null, tradition: "서양윤리", look: "x", living: true }).includes("do NOT depict a realistic likeness"));
check("실제 얼굴 반영: 프롬프트에 대표 초상과 얼굴 특징", (() => { const t = artPrompt({ name: "칸트", originalName: null, era: null, tradition: "서양윤리", look: "x" }); return t.includes("FACIAL LIKENESS") && t.includes("Johann Gottlieb Becker") && t.includes("Immanuel Kant (칸트)") && t.includes("Faithfully match the facial features of the real portraits"); })());
check("별칭으로도 얼굴 참고 찾기", faceFor("왕양명", ["왕수인"])?.en === "Wang Yangming");
check("초상 없는 사상가: 재구성 안내", artPrompt({ name: "가상인물", originalName: null, era: null, tradition: "동양윤리", look: "x" }).includes("If no reliable historical likeness is known"));
check("생존 인물: 얼굴 묘사·첨부 사진 무시", (() => { const t = artPrompt({ name: "싱어", originalName: "Peter Singer", era: null, tradition: "서양윤리", look: "x", living: true }); return t.includes("do NOT depict a realistic likeness") && !t.includes("FACIAL LIKENESS"); })());
check("참고 초상 찾기 링크 (영문 이름)", portraitSearchUrl("칸트", null).includes(encodeURIComponent("Immanuel Kant portrait")) && portraitSearchUrl("가상인물", "Someone").includes("Someone"));
check("ChatGPT용: 그리기 전에 실제 초상을 찾아보게 함 + 찾은 위키백과 이미지 포함", (() => { const t = artPrompt({ name: "칸트", originalName: null, era: null, tradition: "서양윤리", look: "x", research: { imageUrl: "https://upload.wikimedia.org/k.jpg", pageUrl: "https://en.wikipedia.org/wiki/Immanuel_Kant" } }); return t.startsWith("STEP 1 — FIND THE REAL FACE FIRST") && t.includes("Search the web for authentic historical portraits") && t.includes("https://upload.wikimedia.org/k.jpg") && t.includes("STEP 2 — DRAW"); })());
check("ChatGPT용: 초상을 못 찾아도 웹 검색 단계는 포함", (() => { const t = artPrompt({ name: "가상인물", originalName: null, era: null, tradition: "동양윤리", look: "x", research: {} }); return t.includes("STEP 1") && !t.includes("Reference image found"); })());
check("생존 인물은 조사 단계 없음", !artPrompt({ name: "싱어", originalName: "Peter Singer", era: null, tradition: "서양윤리", look: "x", living: true, research: {} }).includes("STEP 1"));


// ---------------------------------------------------------------------
// 팀 시너지 · 업적 · 주간 랭킹
// ---------------------------------------------------------------------
{
  const ids = (t: { tradition: string; skillEffect: "strike" | "sweep" | "heal" | "guard" | "stun" }[]) => teamSynergies(t).map((x) => x.id).sort().join(",");
  check("시너지: 같은 분야 3명 · 성향 모두 다름 · 딜러 2명", ids([{ tradition: "동양윤리", skillEffect: "strike" }, { tradition: "동양윤리", skillEffect: "sweep" }, { tradition: "동양윤리", skillEffect: "heal" }]) === "diverse,same3,vanguard");
  check("시너지: 같은 분야 2명 · 지원·수호 2명", ids([{ tradition: "동양윤리", skillEffect: "heal" }, { tradition: "동양윤리", skillEffect: "guard" }, { tradition: "서양윤리", skillEffect: "heal" }]) === "bulwark,same2");
  check("시너지: 조건 없으면 없음", ids([{ tradition: "동양윤리", skillEffect: "strike" }, { tradition: "한국윤리", skillEffect: "heal" }, { tradition: "서양윤리", skillEffect: "strike" }]) === "vanguard" && ids([{ tradition: "a", skillEffect: "strike" }]) === "");
  const w = withSynergy({ atk: 100, hp: 1000 }, teamSynergies([{ tradition: "a", skillEffect: "strike" }, { tradition: "a", skillEffect: "sweep" }, { tradition: "a", skillEffect: "heal" }]));
  check("시너지 반영: 공격 +14% · 체력 +12%", w.atk === 114 && w.hp === 1120, JSON.stringify(w));

  const base = { owned: [], cards: [{ philosopherId: "a", tradition: "동양윤리" }, { philosopherId: "b", tradition: "동양윤리" }, { philosopherId: "c", tradition: "서양윤리" }], maxLevel: 5, stagesCleared: 0, stagesTotal: 3, specialCleared: 0, wins: 0 };
  const none = achievements(base);
  check("업적: 처음엔 하나도 달성 안 됨", none.every((a) => !a.done) && !canUseTitle(none, "견습 철학도"));
  const some = achievements({ ...base, owned: [{ philosopherId: "a", rarity: "legendary", level: 5 }, { philosopherId: "b", rarity: "common", level: 1 }], stagesCleared: 1, specialCleared: 1, wins: 10 });
  const done = new Set(some.filter((a) => a.done).map((a) => a.title));
  check("업적: 첫 카드 · 전설 · 영웅의 벗 · 만렙 · 도전자 · 보스 사냥꾼 · 논객 · 동양 전원", ["견습 철학도", "전설을 부르는 자", "영웅의 벗", "단련된 자", "도전자", "보스 사냥꾼", "논객", "동양의 현자"].every((t) => done.has(t)), [...done].join(","));
  check("업적: 못 채운 것은 미달성 (서양 · 만물박사 · 백전노장)", !done.has("서양의 철인") && !done.has("만물박사") && !done.has("백전노장") && canUseTitle(some, "논객") && !canUseTitle(some, "백전노장"));
  check("업적: 공개 사상가가 적으면 목표도 줄어듦 (5명 → 3명)", some.find((a) => a.id === "collect5")!.count === "2/3");

  // 칭호 효과: 어려운 칭호일수록 큼
  {
    const all = achievements({ ...base, cards: Array.from({ length: 30 }, (_, i) => ({ philosopherId: `p${i}`, tradition: ["동양윤리", "한국윤리", "서양윤리", "사회사상"][i % 4] })), stagesTotal: 20 });
    const power = (a: (typeof all)[number]) => a.bonus.atk + a.bonus.hp;
    const ordered = [...all].sort((a, b) => a.tier - b.tier);
    // 높은 등급의 가장 약한 칭호 ≥ 낮은 등급의 가장 강한 칭호
    const byTier = [1, 2, 3, 4, 5].map((t) => all.filter((a) => a.tier === t).map(power));
    check("칭호 효과: 등급(★)이 높을수록 효과 합이 작아지지 않음", byTier.every((list, t) => t === 0 || !list.length || !byTier[t - 1].length || Math.min(...list) >= Math.max(...byTier[t - 1]) - 1e-9), ordered.map((a) => `${a.title}★${a.tier}:${Math.round(power(a) * 100)}`).join(" "));
    const by = (id: string) => all.find((a) => a.id === id)!;
    check("칭호 효과: 견습 철학도(+2%) < 전설을 부르는 자 < 천하제일(+12%)", power(by("first")) < power(by("legend")) && power(by("legend")) < power(by("stageAll")) && Math.round(power(by("stageAll")) * 100) === 12);
    check("칭호 효과: 모든 칭호에 효과가 있음", all.every((a) => power(a) > 0));
    check("칭호 효과 문구", bonusText({ atk: 0.04, hp: 0.01 }) === "공격 +4% · 체력 +1%");
    const got = achievements({ ...base, owned: [{ philosopherId: "a", rarity: "legendary", level: 5 }] });
    const fx = titleSynergy(got, "전설을 부르는 자");
    check("달고 있는 칭호 → 팀 효과 (얻은 칭호만)", !!fx && fx.atk === 0.04 && titleSynergy(got, "천하제일") === null && titleSynergy(got, null) === null);
    const w2 = withSynergy({ atk: 100, hp: 1000 }, [fx!]);
    check("칭호 효과 반영: 공격 104 · 체력 1010", w2.atk === 104 && w2.hp === 1010, JSON.stringify(w2));
  }
  // 한국 시간 월요일 0시
  check("주 시작: 한국 시간 일요일 밤 → 그 주 월요일 0시", weekStart(new Date("2026-11-15T14:00:00Z")).toISOString() === "2026-11-08T15:00:00.000Z");
  check("주 시작: 한국 시간 월요일 0시 직후 → 그날", weekStart(new Date("2026-11-15T15:00:01Z")).toISOString() === "2026-11-15T15:00:00.000Z");
  const r = rankWeekly([
    { learner: "x", stage: 3, at: "2026-11-10T01:00:00Z" },
    { learner: "x", stage: 3, at: "2026-11-10T02:00:00Z" },
    { learner: "x", stage: 1, at: "2026-11-10T03:00:00Z" },
    { learner: "y", stage: 4, at: "2026-11-10T00:30:00Z" },
    { learner: "z", stage: 2, at: "2026-11-10T00:10:00Z" },
    { learner: "z", stage: 2, at: "2026-11-10T00:20:00Z" },
  ]);
  check("랭킹: 같은 관은 한 번 · 관 번호 합 · 같은 점수는 먼저 달성한 사람", r.map((x) => `${x.learner}${x.score}`).join(" ") === "y4 x4 z2", r.map((x) => `${x.learner}${x.score}`).join(" "));
}


// ---------------------------------------------------------------------
// 배틀 전 논쟁 대사
// ---------------------------------------------------------------------
{
  const sp = (key: string, name: string, tradition = "동양윤리") => ({ key, name, tradition, skillName: "필살기", quote: "" });
  check("조사: 맹자가 · 정약용이 · 롤스가 · 칸트가", josa("맹자", "이", "가") === "맹자가" && josa("정약용", "이", "가") === "정약용이" && josa("롤스", "이", "가") === "롤스가" && josa("칸트", "이", "가") === "칸트가");
  // 맞수가 팀에 있으면 그 사상가가 나서고 전용 대사
  const d1 = buildDialogue(sp("foe-0", "순자"), [sp("me-0", "공자"), sp("me-1", "맹자"), sp("me-2", "칸트", "서양윤리")]);
  check("맞수(순자 ↔ 맹자): 맹자가 반박", d1[2].who === "ally" && d1[2].name === "맹자" && /우물/.test(d1[2].text) && d1[1].who === "boss" && /예로 바로잡아야/.test(d1[1].text), d1.map((l) => l.text).join(" / "));
  // 일반: 보스가 상대의 핵심어를 비판 → 상대가 보스의 핵심어를 반박 → 겨루자
  const d2 = buildDialogue(sp("foe-0", "지눌"), [sp("me-0", "루소", "서양윤리"), sp("me-1", "공자")]);
  check("일반 논쟁: 다른 분야 사상가가 나서고, 서로의 핵심어를 짚음", d2[1].text.includes("루소여") && d2[1].text.includes("「일반의지」라니") && d2[2].text.includes("지눌이여") && d2[2].text.includes("「돈오점수와 정혜쌍수」") && /겨루어/.test(d2[3].text), d2.map((l) => l.text).join(" / "));
  check("부르는 말: 정약용이여 · 맹자여", buildDialogue(sp("foe-0", "정약용"), [sp("me-0", "맹자")])[2].text.startsWith("정약용이여") && buildDialogue(sp("foe-0", "정약용"), [sp("me-0", "맹자")])[1].text.startsWith("맹자여"));
  // 표에 없는 사상가: 카드 정보로 대신
  const d3 = buildDialogue({ key: "foe-0", name: "새사상가", tradition: "x", skillName: "새로운 빛", quote: "나는 새롭다." }, [sp("me-0", "공자")]);
  check("표에 없는 사상가: 필살기 이름 · 대사로 대신", d3[3].text.startsWith("나는 새롭다.") && d3[4].text.includes("「새로운 빛」"));
  check("팀이 없으면 대사 없음", buildDialogue(sp("foe-0", "공자"), []).length === 0);
  check("맞수 우선 선택", pickResponder(sp("foe-0", "노직"), [sp("me-0", "공자"), sp("me-1", "롤스", "사회사상")]).name === "롤스");
  // 도장깨기 순서표(BORN)의 사상가는 모두 사상 요약이 있음
  const born = ["석가모니", "공자", "묵자", "노자", "맹자", "장자", "순자", "주희", "왕수인", "원효", "지눌", "이황", "이이", "정약용", "소크라테스", "플라톤", "아리스토텔레스", "칸트", "벤담", "밀", "롤스", "노직", "샌델", "싱어", "레건", "길리건", "나딩스", "콜버그", "루소", "홉스", "로크", "마르크스", "니체", "사르트르"];
  check("주요 사상가 사상 요약 · 맞수 대사가 모두 채워짐", born.every((n) => THOUGHTS[n]?.k && THOUGHTS[n].c && THOUGHTS[n].r) && RIVALS.every((r) => THOUGHTS[r.a] && THOUGHTS[r.b] && r.aSays && r.bSays), born.filter((n) => !THOUGHTS[n]).join(","));
}


// ---------------------------------------------------------------------
// 도장깨기 생명력
// ---------------------------------------------------------------------
{
  const t0 = new Date("2026-11-12T10:00:00Z");
  const at = (min: number) => new Date(t0.getTime() + min * 60000);
  check("생명력: 최대 5 · 30분", LIFE_MAX === 5 && LIFE_REGEN_SEC === 1800);
  check("기록이 없으면 가득", lifeNow({ lives: null, livesAt: null }, t0).count === 5 && lifeNow({ lives: null, livesAt: null }, t0).nextAt === null);
  const s3 = { lives: 3, livesAt: t0.toISOString() };
  check("3개 → 29분 뒤에도 3개, 다음 충전 30분 뒤", lifeNow(s3, at(29)).count === 3 && lifeNow(s3, at(29)).nextAt === at(30).toISOString());
  check("30분 뒤 4개, 다음 충전 60분 뒤", lifeNow(s3, at(30)).count === 4 && lifeNow(s3, at(30)).nextAt === at(60).toISOString());
  check("60분 뒤 가득(5), 시계 멈춤 · 오래 지나도 5를 넘지 않음", lifeNow(s3, at(60)).count === 5 && lifeNow(s3, at(60)).nextAt === null && lifeNow(s3, at(600)).count === 5);
  const s0 = { lives: 0, livesAt: t0.toISOString() };
  check("0개 → 가득 차는 시각 150분 뒤", lifeNow(s0, at(1)).fullAt === at(150).toISOString());
  check("시계 표시", clock(65_000) === "1:05" && clock(3_725_000) === "1:02:05" && clock(-5) === "0:00");
}


// ---------------------------------------------------------------------
// 윤리 퀴즈 재미 요소: 오늘의 미션 랭킹 · 정복 지도 · 주간 리포트 · 퀴즈 업적
// ---------------------------------------------------------------------
{
  const r = rankDaily([
    { learner: "a", answered: 6, total: 10, correct: 5, completedAt: null, updatedAt: "2026-11-12T01:00:00Z" },
    { learner: "b", answered: 10, total: 10, correct: 8, completedAt: "2026-11-12T03:00:00Z", updatedAt: "2026-11-12T03:00:00Z" },
    { learner: "c", answered: 10, total: 10, correct: 9, completedAt: "2026-11-12T02:00:00Z", updatedAt: "2026-11-12T02:00:00Z" },
    { learner: "d", answered: 6, total: 10, correct: 6, completedAt: null, updatedAt: "2026-11-12T01:30:00Z" },
    { learner: "e", answered: 0, total: 10, correct: 0, completedAt: null, updatedAt: "2026-11-12T00:00:00Z" },
  ]);
  check("미션 랭킹: 완주자 먼저(먼저 완주한 순) → 푼 수 → 정답 수, 안 푼 사람은 제외", r.map((x) => x.learner).join("") === "cbda", r.map((x) => x.learner).join(""));
  const canon = (n: string) => (n === "양명" ? "왕수인" : n);
  const cells = conquestCells(
    [
      { id: "1", names: ["주희"] },
      { id: "2", names: ["주희", "왕수인"] },
      { id: "3", names: ["양명"] },
      { id: "4", names: ["왕수인", "양명"] },
    ],
    new Set(["1", "2", "3", "4"].filter((x) => x !== "4")),
    canon,
  );
  const by = Object.fromEntries(cells.map((c) => [c.name, c]));
  check("정복 지도: 별칭을 합쳐 셈 · 한 문제에 같은 사상가가 두 번 있어도 한 번", by["왕수인"].total === 3 && by["왕수인"].done === 2 && !by["왕수인"].full && by["주희"].full);
  check("이름 변형 합치기: 석가모니(붓다) · 석가모니(불교 일반) · 주희(『대학장구』) · 천태 지의", baseName("석가모니(붓다)") === "석가모니" && baseName("석가모니(불교 일반)") === "석가모니" && baseName("주희(『대학장구』)") === "주희" && baseName("천태 지의") === "천태지의");
  const tr = ["동양윤리", "한국윤리", "서양윤리", "사회사상", "서양윤리(사회사상)", "도덕교육론", "통일 교육", "북한 이해", "", null].map((t) => mainTradition(t));
  check("분야 정리: 4개 분야 + 그 밖", tr.join(",") === ["동양윤리", "한국윤리", "서양윤리", "사회사상", "사회사상", OTHER, OTHER, OTHER, OTHER, OTHER].join(","), tr.join(","));
  check("비슷한 이름 묶기: 토마스 아퀴나스=아퀴나스 · 나바에츠=나바에즈 · 임마누엘 칸트=칸트", sameName("토마스 아퀴나스", "아퀴나스") && sameName("나바에츠", "나바에즈") && sameName("임마누엘 칸트", "칸트") && sameName("메를로퐁티", "메를로뽕티"));
  check("다른 사람은 묶지 않음: 정약용≠정약전 · 정호≠정이 · 순자≠공자 · 이황≠이이 · 왕수인≠왕양명(별칭은 따로)", !sameName("정약용", "정약전") && !sameName("정호", "정이") && !sameName("순자", "공자") && !sameName("이황", "이이") && !sameName("왕수인", "왕양명") && !sameName("장자", "맹자"));
  const cl = clusterNames(["토마스 아퀴나스", "아퀴나스", "나바에츠", "나바에즈", "칸트"]);
  check("묶음: 아퀴나스 둘 · 나바에츠 둘 · 칸트 혼자", cl.get("토마스 아퀴나스") === cl.get("아퀴나스") && cl.get("나바에츠") === cl.get("나바에즈") && new Set(cl.values()).size === 3);
  check(`정복 보상은 문제 ${CONQUEST_MIN}개 이상 사상가만`, CONQUEST_MIN === 10 && conquestCells(Array.from({ length: 9 }, (_, i) => ({ id: `y${i}`, names: ["칸트"] })), new Set(), (n) => n)[0].rewardable === false && conquestCells(Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, names: ["칸트"] })), new Set(), (n) => n)[0].rewardable);
  check("주의 월요일 (한국 날짜)", mondayOf("2026-11-12") === "2026-11-09" && mondayOf("2026-11-09") === "2026-11-09" && mondayOf("2026-11-15") === "2026-11-09");
  const wr = weekReport(
    [
      { day: "2026-11-03", result: "correct", names: ["칸트"], area: "서양" },
      { day: "2026-11-10", result: "wrong", names: ["맹자"], area: "동양" },
      { day: "2026-11-10", result: "partial", names: ["맹자"], area: "동양" },
      { day: "2026-11-11", result: "correct", names: ["칸트"], area: "서양" },
      { day: "2026-11-11", result: "correct", names: ["칸트"], area: "서양" },
      { day: "2026-11-12", result: "correct", names: ["칸트"], area: "서양" },
    ],
    "2026-11-12",
  );
  check("주간 리포트: 이번 주 5문제 · 지난주 1문제 · 공부한 날 화수목", wr.thisWeek.answered === 5 && wr.lastWeek.answered === 1 && wr.thisWeek.days.map((d) => (d ? 1 : 0)).join("") === "0111000" && wr.thisWeek.activeDays === 3);
  check("주간 리포트: 정답률(일부 0.5) · 약한 사상가 맹자(1.5) · 잘한 사상가 칸트", Math.abs((wr.thisWeek.accuracy ?? 0) - 3.5 / 5) < 1e-9 && wr.weakPhilosophers[0].name === "맹자" && wr.weakPhilosophers[0].missed === 1.5 && wr.strongPhilosophers[0].name === "칸트");
  const base2 = { owned: [], cards: [{ philosopherId: "a", tradition: "동양윤리" }], maxLevel: 5, stagesCleared: 0, stagesTotal: 3, specialCleared: 0, wins: 0 };
  const qa = achievements({ ...base2, quiz: { answered: 120, bestStreak: 8, missions: 3, essayCorrect: 31, conquered: 1 } });
  const qd = new Set(qa.filter((a) => a.done).map((a) => a.title));
  check("퀴즈 업적: 첫걸음 · 성실한 학도 · 개근상 · 서술형 장인 · 사상가 정복자 달성, 미션 완주자 · 정복왕은 아직", ["첫걸음", "성실한 학도", "개근상", "서술형 장인", "사상가 정복자"].every((t) => qd.has(t)) && !qd.has("미션 완주자") && !qd.has("정복왕"), [...qd].join(","));
  check("퀴즈 업적도 칭호 효과가 있음 (정복왕 ★5)", qa.find((a) => a.id === "conquer10")!.tier === 5 && qa.filter((a) => a.group === "퀴즈").every((a) => a.bonus.atk + a.bonus.hp > 0));
}

if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
{
  const { fullConquestEntries: conquestEntries, partConquestEntries, fullConquestRarity } = await import("../src/lib/quiz/fun-core.ts");
  const items = [
    { id: "p1", origin: "analysis", question_id: "Q1" }, // 부분 기출 (안 셈)
    { id: "f2", origin: "full", question_id: "Q2" }, // 윤리 퀴즈의 완전 기출
    { id: "f3", origin: "full", question_id: "Q3" },
  ];
  const links = { Q1: ["칸트", "밀"], Q2: ["롤스"], Q3: ["칸트"] };
  // Q1: 기출문제 탭에서 맞힘 · Q2: 퀴즈 완전 기출로 맞힘 · Q3: 부분 기출만 맞힘 → 아님
  const { entries, done } = conquestEntries(items, links, new Set(["p1", "f2"]), new Set(["Q1"]));
  const cells = conquestCells(entries, done, (n) => n);
  const by = Object.fromEntries(cells.map((c) => [c.name, c]));
  check("정복 지도: 완전 기출만 셈 · 연계 문항은 두 사상가 모두", entries.length === 3 && by["칸트"].total === 2 && by["밀"].total === 1 && by["롤스"].total === 1);
  check("정복 지도: 기출문제 탭 기록 · 퀴즈 완전 기출 정답 모두 인정, 부분 기출 정답은 안 셈", by["밀"].full && by["롤스"].full && by["칸트"].done === 1);
  // 부분 기출은 따로: 세부 문제만 · 연계 문항은 두 사상가 모두 · 완전 기출 정답은 안 셈
  const parts = [
    { id: "a1", kind: "exam", origin: "analysis", philosopher_names: ["칸트"], question_id: "Q1" },
    { id: "a2", kind: "exam", origin: "analysis", philosopher_names: ["롤스"], question_id: "Q2" },
    { id: "f2", kind: "exam", origin: "full", philosopher_names: ["롤스"], question_id: "Q2" },
    { id: "pr", kind: "practice", origin: "practice", philosopher_names: ["칸트"], question_id: "Q1" },
  ];
  const pe = partConquestEntries(parts, links, new Set(["a1", "f2"]));
  const pc = Object.fromEntries(conquestCells(pe.entries, pe.done, (n) => n).map((c) => [c.name, c]));
  check("부분 기출 칸: 세부 문제만 · 연계는 모두에게 · 완전 기출 정답은 따로", pe.entries.length === 2 && pc["칸트"].full && pc["밀"].full && pc["롤스"].done === 0);
  check("보상: 부분 10↑ 일반 · 20↑ 희귀 · 30↑ 영웅(전설 없음) · 완전 10↑ 전설", [9, 10, 20, 30, 99].map(conquestRarity).join(",") === ",common,rare,epic,epic" && fullConquestRarity(9) === null && fullConquestRarity(10) === "legendary");
}
{
  const { classifyPhilosopher } = await import("../src/lib/traditions.ts");
  const k = (name: string, tradition: string | null) => classifyPhilosopher({ name, tradition });
  check("한국 사상가는 분야 값이 동양이어도 한국윤리 (이황 · 이이 · 원효 · 정약용(다산))", k("이황", "동양윤리") === "한국윤리" && k("이이", "성리학") === "한국윤리" && k("원효", "불교") === "한국윤리" && k("정약용(다산)", "동양윤리") === "한국윤리" && k("율곡 이이", null) !== "동양윤리");
  check("중국 · 서양 사상가는 그대로 (주희 · 왕수인 · 칸트)", k("주희", "동양윤리") === "동양윤리" && k("왕수인", null) === "동양윤리" && k("칸트", null) === "서양윤리");
}
{
  const { prestigeOf, withPrestige, frequencyOf } = await import("../src/lib/game/prestige.ts");
  const { orderStageCards } = await import("../src/lib/game/campaign.ts");
  const a = prestigeOf(0, 5), b = prestigeOf(0, 12), c = prestigeOf(3, 25), d = prestigeOf(2, 31), e = prestigeOf(10, 0), f = prestigeOf(30, 40);
  check("빈출 보정: 정복 보상 등급이 높을수록 ↑ (없음 0~2.7% · 일반 3% · 희귀 6% · 영웅 10% · 전설 15%~20%)", a.bonus === 0 && prestigeOf(7, 0).bonus === 0.021 && prestigeOf(9, 9).bonus < 0.03 && b.bonus === 0.03 && c.bonus === 0.06 && d.bonus === 0.1 && e.bonus === 0.15 && f.bonus === 0.2 && f.rarity === "legendary");
  check("빈출 보정: 기본 능력치에 적용", withPrestige({ atk: 40, hp: 300 }, e).atk === 46 && withPrestige({ atk: 40, hp: 300 }, e).hp === 345 && withPrestige({ atk: 40, hp: 300 }, a).atk === 40);
  const order = orderStageCards([
    { philosopherId: "1", name: "주희", tradition: "동양윤리", prestige: prestigeOf(17, 13) },
    { philosopherId: "2", name: "칸트", tradition: "서양윤리", prestige: prestigeOf(5, 0) },
    { philosopherId: "3", name: "맹자", tradition: "동양윤리", prestige: prestigeOf(3, 0) },
    { philosopherId: "4", name: "롤스", tradition: "사회사상", prestige: prestigeOf(5, 2) },
  ]).map((x) => x.name);
  check(`도장깨기 관 순서: 적게 나온 사상가 → 많이 나온 사상가 (${order.join(" → ")})`, order.join(",") === "맹자,칸트,롤스,주희" && frequencyOf(undefined) === 0);
}
{
  const { areaOf } = await import("../src/lib/traditions.ts");
  const cases: [string | null, { name: string; role: string }[], string][] = [
    ["동양 윤리", [], "동양윤리"],
    ["서양윤리(근대)", [], "서양윤리"],
    ["한국 윤리 사상", [], "한국윤리"],
    ["유학 · 성리학", [], "동양윤리"],
    ["정치 철학", [], "사회사상"],
    ["도덕과 교육과정", [], "도덕교육론"],
    ["생명 윤리", [], "응용윤리"],
    ["정보 윤리", [], "응용윤리"],
    ["윤리", [{ name: "칸트", role: "main" }], "서양윤리"],
    ["윤리", [{ name: "이황", role: "main" }], "한국윤리"],
    [null, [{ name: "콜버그", role: "main" }], "도덕교육론"],
    ["윤리", [], "미분류"],
  ];
  const bad = cases.filter(([a, p, want]) => areaOf(a, p) !== want).map(([a, p, w]) => `${a}/${p[0]?.name ?? "-"}→${areaOf(a, p)}(기대 ${w})`);
  check("기출 영역 정리: 비슷한 영역은 한 갈래로 · 모호하면 주요 사상가 분야로", bad.length === 0, bad.join(", "));
}
{
  const { battleBgFor } = await import("../src/lib/game/battle-bg.ts");
  const all = { 동양윤리: "e", 한국윤리: "k", 서양윤리: "w", 사회사상: "s" };
  check("전장 배경: 분야 그대로 · 도덕교육론/미분류는 서양 · 없는 갈래는 가까운 갈래 → 아무 배경",
    battleBgFor("한국윤리", all) === "k" && battleBgFor("도덕교육론", all) === "w" && battleBgFor("미분류", all) === "w" &&
    battleBgFor("한국윤리", { 동양윤리: "e" }) === "e" && battleBgFor("사회사상", { 서양윤리: "w" }) === "w" &&
    battleBgFor("도덕교육론", { 동양윤리: "e" }) === "e" && battleBgFor("서양윤리", {}) === undefined && battleBgFor("서양윤리", null) === undefined);
}
{
  const { runBattle } = await import("../src/lib/game/battle.ts");
  // 제압형: 공격 × 남은 체력이 가장 큰 적(보스)을 묶고, 묶인 적은 다음 차례를 쉰다
  const me = [0, 1, 2].map((i) => ({ key: `me-${i}`, philosopherId: `m${i}`, name: `m${i}`, atk: 40, hp: 900, skillName: "제압", skillEffect: "stun" as const }));
  const foes = [
    { key: "foe-0", philosopherId: "b", name: "보스", atk: 30, hp: 3000, skillName: "s", skillEffect: "strike" as const },
    { key: "foe-1", philosopherId: "n", name: "수하", atk: 45, hp: 120, skillName: "s", skillEffect: "strike" as const },
  ];
  const r = runBattle(me, foes, "stun-test");
  const stuns = r.events.filter((e) => e.t === "skill" && e.effect === "stun") as { stunned?: string }[];
  const skipped = r.events.filter((e) => e.t === "stunned").map((e) => (e as { actor: string }).actor);
  check("제압형: 기절은 보스(가장 위협적인 적)에게 · 기절한 적은 다음 차례를 쉼", stuns.length > 0 && stuns.filter((x) => x.stunned).every((x) => x.stunned === "foe-0" || x.stunned === "foe-1") && stuns[0].stunned === "foe-0" && skipped.includes("foe-0"));
}
{
  {
    const { studyGoalsDue, STUDY_GOALS } = await import("../src/lib/game/rules.ts");
    const ns = (c: number) => studyGoalsDue(c).map((g) => g.n).join(",");
    check("오늘의 학습 달성 보너스: 1 · 5 · 10 · 20문제에 코인 (위로 갈수록 많이)", STUDY_GOALS.map((g) => g.n).join(",") === "1,5,10,20" && STUDY_GOALS.every((g, i) => i === 0 || g.coins > STUDY_GOALS[i - 1].coins));
    check("달성 보너스는 닿은 그 문제에서 (건너뛴 한 칸까지) · 그 밖엔 없음", ns(0) === "" && ns(1) === "1" && ns(2) === "1" && ns(3) === "" && ns(5) === "5" && ns(6) === "5" && ns(10) === "10" && ns(20) === "20" && ns(30) === "");
  }
  const { attendCoins, attendTicket, attendanceView } = await import("../src/lib/game/attendance.ts");
  check("출석 코인: 일주일 단위 10→70 반복", [1, 2, 7, 8, 14, 15, 28].map(attendCoins).join(",") === "10,20,70,10,70,10,70");
  check("출석 보상: 7 일반 10장권 · 14 희귀 선택권 · 21 희귀 10장권 · 28 영웅 선택권", attendTicket(7, []) === "normal10" && attendTicket(14, []) === "rare_pick" && attendTicket(21, []) === "rare10" && attendTicket(28, []) === "epic_pick" && attendTicket(8, []) === null);
  check("출석 보상: 이번 판에 이미 받은 보상은 건너뜀", attendTicket(7, [7]) === null && attendTicket(14, [7, 14]) === null && attendTicket(21, [7, 14]) === "rare10");
  const v1 = attendanceView({ lastDay: "2030-01-09", cycleDay: 6, bestDay: 6, claimed: [] }, "2030-01-10");
  const v2 = attendanceView({ lastDay: "2030-01-10", cycleDay: 28, bestDay: 28, claimed: [] }, "2030-01-10");
  const v3 = attendanceView({ lastDay: "2030-01-05", cycleDay: 12, bestDay: 12, claimed: [7] }, "2030-01-10");
  const v4 = attendanceView({ lastDay: "2030-01-09", cycleDay: 13, bestDay: 13, claimed: [7, 14] }, "2030-01-10");
  check("출석 화면: 6일차 → 오늘 7일차 일반 10장권 · 28일차 다음은 1일차 · 받은 보상은 다음 표시에서 빠짐", !v1.checkedToday && v1.next.day === 7 && v1.next.ticket === "normal10" && v2.checkedToday && v2.next.day === 1 && v4.next.day === 14 && v4.next.ticket === null);
  check("출석이 끊기면 1일차가 아니라 그 주 첫날부터 (12일차에서 끊김 → 8일차 · 1~7일차는 지킴)", v3.broken && v3.next.day === 8 && v3.day === 7 && v3.next.coins === 10);
  const { restartDay } = await import("../src/lib/game/attendance.ts");
  check("끊겼을 때 다시 시작: 1~6 → 1 · 7(주 완료) → 8 · 9~13 → 8 · 14 → 15 · 22~27 → 22 · 28(한 바퀴) → 1", [1, 6, 7, 9, 13, 14, 20, 21, 22, 27, 28, 0].map(restartDay).join(",") === "1,1,8,8,8,15,15,22,22,22,1,1");
  const vBroken7 = attendanceView({ lastDay: "2030-01-01", cycleDay: 7, bestDay: 7, claimed: [7] }, "2030-01-10");
  check("주를 채운 뒤 끊기면 다음 주부터 · 이미 받은 7일차 보상은 다시 안 줌", vBroken7.next.day === 8 && vBroken7.day === 7 && attendTicket(7, vBroken7.claimed) === null);
}
{
  const T = await import("../src/lib/game/tower.ts");
  check("탑 구간: 1·10 → 1 · 11 → 2 · 30 → 3 · 31 → 4 · 보스층은 10의 배수", T.tierOf(1) === 1 && T.tierOf(10) === 1 && T.tierOf(11) === 2 && T.tierOf(30) === 3 && T.tierOf(31) === 4 && T.isBossFloor(20) && !T.isBossFloor(21));
  check("탑 적 체력: 일반 3문제 · 보스 5문제 · 31층 위 일반 4 · 보스 6", T.hitsToClear(3) === 3 && T.hitsToClear(10) === 5 && T.hitsToClear(40) === 6 && T.hitsToClear(35) === 4);
  check("탑 적 공격: 위로 갈수록 · 보스가 더 아픔", T.enemyHit(30) > T.enemyHit(5) && T.enemyHit(20) > T.enemyHit(19));
  const s0 = T.startState(900);
  const a = T.applyAnswer(s0, "correct", { teamAtk: 120, quick: false });
  const b = T.applyAnswer(a.state, "correct", { teamAtk: 120, quick: true });
  check("탑 정답: 기본 100 · 콤보 +10% · 빠른 정답 +20%", a.dealt === 100 && b.dealt === Math.round(100 * 1.1 * 1.2) && b.state.combo === 2);
  const w = T.applyAnswer(b.state, "wrong", { teamAtk: 120, quick: true });
  check("탑 오답: 적 공격 · 콤보 끊김", w.taken === T.enemyHit(1) && w.state.hp === s0.maxHp - w.taken && w.state.combo === 0);
  const sh = T.applyAnswer(T.applyBuff(s0, "shield"), "wrong", { teamAtk: 120, quick: false });
  check("탑 강화 '반론 대비': 오답 한 번 막음", sh.shieldUsed && sh.taken === 0 && sh.state.buffs.shield === 0);
  check("탑 부분 정답(서술형)은 피해 절반", T.damageFor("partial", { teamAtk: 120, floor: 1, combo: 0, power: 0, quick: false }) === 50);
  check("탑 카드 보정 범위 0.75~1.4배", T.teamPowerMult(10, 1) === 0.75 && T.teamPowerMult(9999, 1) === 1.4);
  const low = { ...s0, hp: 10 };
  check("탑 강화 후보 3개 · 체력이 낮으면 회복 포함", Array.from({ length: 30 }, (_, i) => T.buffChoices(low, i)).every((c) => c.length === 3 && c.includes("heal") && new Set(c).size === 3));
  check("탑 회복은 최대 체력을 넘지 않음", T.applyBuff({ ...s0, hp: s0.maxHp - 5 }, "heal").hp === s0.maxHp);
  check("탑 보상: 1층 6코인 · 10층 45코인 + 강화석 1 · 30층 강화석 3", T.floorCoins(1) === 6 && T.floorCoins(10) === 45 && T.floorStones(10) === 1 && T.floorStones(30) === 3 && T.floorStones(31) === 0);
  check("탑 하루 도전: 3번 · 출석하면 4번", T.triesFor(false) === 3 && T.triesFor(true) === 4);
  // 문제 고르기
  const it = (id: string, o: Partial<import("../src/lib/game/tower.ts").TowerItem>) => ({ id, kind: "exam" as const, full: false, difficulty: 2 as const, auto: true, philosophers: ["칸트"], rate: null, ...o });
  const pool = [
    it("p1", { kind: "practice", difficulty: 1 }),
    it("e1", { difficulty: 1 }),
    it("e2", { difficulty: 2 }),
    it("e3", { difficulty: 3 }),
    it("e3m", { difficulty: 3, philosophers: ["칸트", "밀"] }),
    it("hard2", { difficulty: 2, rate: 0.3 }),
    it("full", { full: true, auto: false, difficulty: 3 }),
    it("selfgraded", { auto: false, difficulty: 2 }),
    it("other1", { difficulty: 1, philosophers: ["공자"] }),
  ];
  const pick = (floor: number, o: Partial<{ used: string[]; essayOk: boolean; essays: number; names: string[] }> = {}) =>
    T.pickItem(pool, { floor, names: o.names ?? ["칸트"], used: new Set(o.used ?? []), essayOk: o.essayOk ?? true, essaysThisFloor: o.essays ?? 0, seed: 7 })?.id;
  check("탑 1구간: 개념 다지기 · 기출 하만", ["p1", "e1"].includes(pick(3)!) && pick(3, { used: ["p1", "e1"] }) !== "e3");
  check("탑 2구간: 기출 중", ["e2", "hard2"].includes(pick(15)!));
  check("탑 3구간: 기출 상 · 정답률 낮은 중 / 보스층은 비교 문항 우선", ["e3", "e3m", "hard2"].includes(pick(25)!) && pick(30) === "e3m");
  check("탑 4구간: 서술형(완전 기출)도 · 한 층에 하나까지 · AI 채점 안 되면 빼기", Array.from({ length: 1 }, () => true).every(() => pick(35, { used: ["e2", "e3", "e3m", "hard2"] }) === "full") && pick(35, { used: ["e2", "e3", "e3m", "hard2"], essays: 1 }) !== "full" && pick(35, { used: ["e2", "e3", "e3m", "hard2"], essayOk: false }) !== "full");
  check("탑: 자기평가 문제(서술형 부분 기출)는 내지 않음", [3, 15, 25, 35].every((f) => pick(f, { used: pool.filter((x) => x.id !== "selfgraded").map((x) => x.id) }) !== "selfgraded"));
  check("탑: 그 사상가 문제가 없으면 같은 구간 다른 문제", pick(3, { names: ["공자"], used: ["other1"] }) !== undefined);
  // 같은 기출에서 나온 문제 묶음은 겹치지 않게 · 최근 푼 기출은 뒤로
  {
    const grp = [
      it("q1a", { difficulty: 1, group: "Q1" }),
      it("q1b", { difficulty: 1, group: "Q1" }),
      it("q1c", { kind: "practice", difficulty: 1, group: "Q1" }),
      it("q2a", { difficulty: 1, group: "Q2" }),
      it("q3a", { kind: "practice", difficulty: 1, group: "Q3" }),
    ];
    const seq: string[] = [];
    const usedG = new Set<string>();
    for (let k = 0; k < 3; k++) {
      const x = T.pickItem(grp, { floor: 2, names: ["칸트"], used: new Set(seq), usedGroups: usedG, essayOk: false, essaysThisFloor: 0, seed: 11 + k })!;
      seq.push(x.id);
      usedG.add(x.group!);
    }
    check("탑: 한 도전에서 같은 기출 묶음은 다 돌기 전까지 다시 안 나옴", new Set(seq.map((id) => grp.find((g) => g.id === id)!.group)).size === 3, seq.join(","));
    const fourth = T.pickItem(grp, { floor: 2, names: ["칸트"], used: new Set(seq), usedGroups: usedG, essayOk: false, essaysThisFloor: 0, seed: 99 });
    check("탑: 새 기출이 바닥나면 같은 기출의 다른 문제", fourth !== null && !seq.includes(fourth.id));
    const fresh = Array.from({ length: 20 }, (_, k) => T.pickItem(grp, { floor: 2, names: ["칸트"], used: new Set(), usedGroups: new Set(), recent: new Set(["Q1", "Q2"]), essayOk: false, essaysThisFloor: 0, seed: k })!.group);
    check("탑: 최근에 푼 기출보다 안 푼 기출 먼저", fresh.every((g) => g === "Q3"));
  }
  {
    const many = Array.from({ length: 30 }, (_, k) => ({ philosopherId: `p${k}` }));
    const firsts = new Set(Array.from({ length: 40 }, (_, k) => T.enemyForFloor(many, 5, k)!.philosopherId));
    const bosses = new Set(Array.from({ length: 40 }, (_, k) => T.enemyForFloor(many, 10, k)!.philosopherId));
    check("탑 적: 도전마다 같은 층이라도 상대가 바뀜 (빈출 순서 근처) · 보스는 그대로", firsts.size >= 4 && [...firsts].every((id) => Math.abs(Number(id.slice(1)) - 4) <= 3) && bosses.size === 1);
  }
  // 적 순서: 보스층은 빈출 상위
  const ph = ["a", "b", "c", "d", "e"].map((philosopherId) => ({ philosopherId }));
  check("탑 적: 보스층은 가장 자주 나온 사상가부터", T.enemyForFloor(ph, 10)!.philosopherId === "e" && T.enemyForFloor(ph, 20)!.philosopherId === "d" && T.enemyForFloor(ph, 1)!.philosopherId === "a");
  // 난이도 곡선: 구간별 정답률로 몇 층까지 가나 (힌트 · 강화 없이, 평균)
  const climb = (acc: (tier: number) => number, runs = 400) => {
    let sum = 0;
    const rnd = seededRandom("tower-sim");
    for (let r = 0; r < runs; r++) {
      let s = T.startState(900);
      for (let guard = 0; guard < 2000; guard++) {
        const o = T.applyAnswer(s, rnd() < acc(T.tierOf(s.floor)) ? "correct" : "wrong", { teamAtk: 150, quick: false });
        s = o.state;
        if (o.dead) break;
        if (o.floorCleared) s = T.applyBuff(T.nextFloor(s), T.buffChoices(s, guard)[0]);
      }
      sum += s.floor - 1;
    }
    return sum / runs;
  };
  const mid = climb((t) => [0, 0.8, 0.7, 0.6, 0.5][t]);
  const strong = climb((t) => [0, 0.95, 0.9, 0.85, 0.8][t]);
  const weak = climb((t) => [0, 0.6, 0.5, 0.4, 0.3][t]);
  check("탑 난이도 곡선: 약 < 보통 < 강 · 보통 10~30층 · 강해도 60층 아래", weak < mid && mid < strong && mid > 10 && mid < 30 && strong < 60, `약 ${weak.toFixed(1)} · 보통 ${mid.toFixed(1)} · 강 ${strong.toFixed(1)}층`);
}
{
  const { swapMaterials, swapProblem, canSwapCard } = await import("../src/lib/game/rules.ts");
  const c = (cardId: string, philosopherId: string, rarity: "common" | "rare" | "epic" | "legendary" = "common", locked = false) => ({ cardId, philosopherId, rarity, locked, level: 1 });
  const owned = [c("a", "kant"), c("b", "kant"), c("m", "mill"), c("r", "rawls"), c("x", "mill", "rare"), c("l", "rawls", "common", true), c("L1", "kant", "legendary"), c("L2", "mill", "legendary")];
  const opt = { fusionCount: 2, featuredId: "r", coins: 0, cost: 0 };
  check("교환 합성 재료: 같은 등급 · 다른 사상가만 (같은 사상가 · 다른 등급 · 잠금 · 대표 제외)", swapMaterials(owned[0], owned, "r").map((o) => o.cardId).join(",") === "m");
  check("교환 합성: 다른 사상가 OK · 같은 사상가는 진화로 · 다른 등급 불가", swapProblem(owned[0], [owned[2]], opt) === null && /진화/.test(swapProblem(owned[0], [owned[1]], opt) ?? "") && /같은 등급/.test(swapProblem(owned[0], [owned[4]], opt) ?? ""));
  check("교환 합성: 전설끼리도 가능 · 잠긴 기준은 불가", canSwapCard(owned[6], owned, null, 2) && /잠긴/.test(swapProblem(owned[5], [owned[2]], opt) ?? ""));
}
{
  const { stageStones } = await import("../src/lib/game/campaign.ts");
  const T = await import("../src/lib/game/tower.ts");
  const total78 = Array.from({ length: 78 }, (_, i) => stageStones(i + 1)).reduce((a, b) => a + b, 0);
  check("도장깨기 강화석: 5관마다만 (1~4개) · 특수 보스 +1 · 78관 전체 40개 안팎", stageStones(1) === 0 && stageStones(4) === 0 && stageStones(5) === 1 && stageStones(25) === 2 && stageStones(65) === 4 && stageStones(3, true) === 1 && total78 >= 30 && total78 <= 45, `78관 합 ${total78} (특수 보스 별도)`);
  check("탑 강화석: 최고 기록 아래 보스층은 0 (코인만)", T.floorReward(10, false, 12).stones === 0 && T.floorReward(20, false, 12).stones === 2 && T.floorReward(10, false, 12).coins === T.floorCoins(10));
}

// ---------------------------------------------------------------------
// 사상의 탑 2.0 전투 엔진
// ---------------------------------------------------------------------
{
  {
    const T0 = await import("../src/lib/game/tower.ts");
    check("누적 등반: 최고 기록 다음 층부터 이어서 (처음이면 1층)", T0.continueFloor(0) === 1 && T0.continueFloor(17) === 18 && T0.canStartAt(18, 17) && T0.canStartAt(43, 42));
    check("누적 등반: 기록보다 높거나 낮은 임의 층은 불가 · 열린 구간 첫 층은 다시 오르기 가능", !T0.canStartAt(19, 17) && !T0.canStartAt(12, 17) && T0.canStartAt(11, 17) && !T0.canStartAt(21, 17) && T0.canStartAt(21, 20));
  }
  const T = await import("../src/lib/game/tower.ts");
  const B = await import("../src/lib/game/tower-battle.ts");
  const Sim = await import("./tower-sim.ts");
  type Eff = "strike" | "sweep" | "guard" | "heal" | "stun";
  const team = (...e: Eff[]) => e.map((effect, i) => ({ name: `T${i}`, effect }));
  const plain = team("stun", "stun", "stun").map((c) => ({ ...c, effect: "stun" as Eff }));
  const at = (floor: number, kind: "normal" | "boss" | "elite", effect: Eff = "strike", tm = plain) => B.enterFloor({ ...T.startState(1000, floor), b: B.newBattle(floor, kind, { effect }) }, floor, kind, { effect }, tm).state;
  const ctx = { teamAtk: 140, quick: false };

  // 사유력
  {
    let s = at(1, "normal");
    const c = B.resolveAnswer(s, "correct", plain, ctx);
    const p = B.resolveAnswer(s, "partial", plain, ctx);
    const w = B.resolveAnswer(s, "wrong", plain, ctx);
    check("사유력: 정답 +2 · 부분 정답 +1 · 오답 0", c.state.b.focus === 2 && p.state.b.focus === 1 && w.state.b.focus === 0);
    s = { ...s, b: { ...s.b, focus: 5 } };
    check("사유력: 최대 6", B.resolveAnswer(s, "correct", plain, ctx).state.b.focus === 6);
    const t = B.resolveTurn(c.state, plain, null, ctx);
    const next = B.enterFloor(t.state, 2, "normal", {}, plain).state;
    check("사유력: 층을 넘어 이어짐", next.b.focus === 2);
  }
  // 필살기: 비용 · 부족 · 넘기기 · 한 턴 한 번
  {
    const s = at(1, "normal");
    const a = B.resolveAnswer(s, "correct", team("strike", "guard", "heal"), ctx);
    check("필살기: 사유력 2 < 3 이면 선택창 없음 · 수호형(비용 3)도 불가", !a.skillWindow && /사유력이 부족/.test(B.skillProblem(a.state, team("strike", "guard", "heal"), 0) ?? ""));
    let threw = false;
    try {
      B.resolveTurn(a.state, team("strike", "guard", "heal"), 0, ctx);
    } catch {
      threw = true;
    }
    check("필살기: 사유력이 모자라면 서버가 거절", threw);
    const rich = { ...a.state, b: { ...a.state.b, focus: 4 } };
    const u = B.resolveTurn(rich, team("strike", "guard", "heal"), 0, ctx);
    check("필살기: 쓰면 비용만큼 줄고 기술 사건이 남음", u.state.b.focus === 1 && u.events.some((e) => e.t === "skill" && e.dmg > 0));
    let twice = false;
    try {
      B.resolveTurn(u.state, team("strike", "guard", "heal"), 0, ctx);
    } catch {
      twice = true;
    }
    check("필살기: 같은 턴을 두 번 처리할 수 없음 (선택창은 한 번)", twice && u.state.b.pending === null);
    const skip = B.resolveTurn(rich, team("strike", "guard", "heal"), null, ctx);
    check("필살기: 넘기면 사유력 그대로", skip.state.b.focus === 4 && !skip.events.some((e) => e.t === "skill"));
    check("부엉이 유물: 비용 -1 (최소 1)", B.skillCost("strike", { owl: 1 }) === 2 && B.skillCost("guard", {}) === 3);
  }
  // 역할 효과
  {
    const s0 = at(1, "normal");
    const dmg = (tm: ReturnType<typeof team>) => B.resolveAnswer(at(1, "normal", "strike", tm), "correct", tm, ctx).dealt;
    check("공격형: 정답 피해 ↑", dmg(team("strike", "strike", "strike")) > dmg(team("stun", "stun", "stun")));
    const sw = B.resolveAnswer(at(1, "normal", "strike", team("sweep", "sweep", "stun")), "correct", team("sweep", "sweep", "stun"), ctx);
    check("광역형: 카드마다 추가타", sw.events.filter((e) => e.t === "extra").length === 2);
    const hurtS0 = { ...s0, hp: 50 };
    const gd = B.resolveAnswer(hurtS0, "correct", team("guard", "stun", "stun"), ctx);
    const hl = B.resolveAnswer(hurtS0, "correct", team("heal", "stun", "stun"), ctx);
    check("수호형: 정답이면 보호막 · 지원형: 정답이면 회복", gd.state.b.shield > 0 && hl.state.hp > 50);
    const b = at(10, "boss");
    check("제압형: 적 공격 -8%씩 (최대 -24%)", B.enemyDamage(b, team("stun", "stun", "stun"), 1) < B.enemyDamage(b, team("strike", "strike", "strike"), 1));
    const sk = (e: Eff) => {
      const tm = team(e, "strike", "strike");
      const s = { ...at(10, "boss", "strike", tm), hp: 40 };
      const a = B.resolveAnswer({ ...s, b: { ...s.b, focus: 6 } }, "correct", tm, ctx);
      return B.resolveTurn(a.state, tm, 0, ctx);
    };
    const g = sk("guard");
    check("수호형 필살기: 보호막 + 다음 공격 절반", g.state.b.shield >= Math.round(g.state.maxHp * 0.2) && g.state.b.boss.halfNext);
    check("지원형 필살기: 체력 회복 (25%)", sk("heal").state.hp >= 40 + Math.round(sk("heal").state.maxHp * 0.25));
    const st = sk("stun");
    check("제압형 필살기: 보스 행동 늦춤 + 약화", st.state.b.boss.gauge >= 3 && st.state.b.boss.weaken > 0);
    check("광역형 필살기: 3연타", sk("sweep").events.some((e) => e.t === "skill" && e.hits === 3));
  }
  // 보스 행동 게이지 · 예고 · 시점
  {
    let s = at(10, "boss", "strike");
    check("보스: 행동 게이지 3턴 · 다음 행동 예고", s.b.boss.pattern === "attack" && s.b.boss.gauge === 3 && s.b.boss.intent === "smash" && B.intentText(s.b.boss) === "3턴 뒤 강타");
    check("1~10층 일반 층은 게이지 없음 · 11층부터 가벼운 공격", at(3, "normal").b.boss.pattern === "none" && at(13, "normal").b.boss.pattern === "normal");
    const hpLog: number[] = [];
    for (let i = 0; i < 3; i++) {
      const a = B.resolveAnswer(s, "partial", plain, ctx);
      const t = B.resolveTurn(a.state, plain, null, ctx);
      hpLog.push(t.events.filter((e) => e.t === "enemy").length);
      s = t.state;
    }
    check("보스: 3턴째에 패턴 공격 (정답이어도)", hpLog.join(",") === "0,0,1" && s.b.boss.gauge === 3);
    // 오답 + 패턴 같은 턴 → 한 번만
    let w = at(10, "boss", "strike");
    w = { ...w, b: { ...w.b, boss: { ...w.b.boss, gauge: 1 } } };
    const a = B.resolveAnswer(w, "wrong", plain, ctx);
    const t = B.resolveTurn(a.state, plain, null, ctx);
    const hits = [...a.events, ...t.events].filter((e) => e.t === "enemy");
    check("오답 공격과 패턴 공격은 한 턴에 같이 들어오지 않음", a.events.every((e) => e.t !== "enemy") && hits.length === 1 && hits[0].t === "enemy" && hits[0].pattern);
    // 제압형 필살기로 미루면 오답 공격만
    const stunT = team("stun", "strike", "strike");
    const a2 = B.resolveAnswer({ ...w, b: { ...w.b, focus: 3 } }, "wrong", stunT, ctx);
    const t2 = B.resolveTurn(a2.state, stunT, 0, ctx);
    const h2 = t2.events.filter((e) => e.t === "enemy");
    check("패턴이 미뤄지면 미뤄 둔 오답 공격만 들어옴", h2.length === 1 && h2[0].t === "enemy" && !h2[0].pattern && t2.state.b.boss.gauge > 0);
  }
  // 단계
  {
    let s = at(10, "boss", "strike");
    const r = B.resolveAnswer({ ...s, enemyHp: Math.round(s.enemyMax * 0.62) }, "partial", plain, ctx);
    check("보스: 체력 60% 아래 → 2단계", r.state.b.boss.phase === 2 && r.events.some((e) => e.t === "phase" && e.phase === 2));
    s = at(10, "boss", "sweep");
    const r3 = B.resolveAnswer({ ...s, enemyHp: Math.round(s.enemyMax * 0.3) }, "partial", plain, ctx);
    check("폭주형: 25% 아래 → 3단계 폭주 (공격 +30% · 더 자주)", r3.state.b.boss.phase === 3 && r3.state.b.boss.enraged && r3.state.b.boss.interval === 2);
    s = at(20, "boss", "guard");
    const g = B.resolveAnswer({ ...s, enemyHp: Math.round(s.enemyMax * 0.62) }, "partial", plain, ctx);
    check("수호형 보스: 2단계에 방벽", g.state.b.boss.shield > 0 && g.events.some((e) => e.t === "barrier"));
    const shield = g.state.b.boss.shield;
    const sw = team("sweep", "sweep", "sweep");
    const normal = B.resolveAnswer(g.state, "correct", plain, ctx);
    const multi = B.resolveAnswer(g.state, "correct", sw, ctx);
    check("방벽: 먼저 깎이고 광역 추가타는 2배로 깎음", normal.state.b.boss.shield < shield && multi.state.b.boss.shield < normal.state.b.boss.shield);
    // 회복형
    let h = at(10, "boss", "heal");
    h = { ...h, enemyHp: 300, b: { ...h.b, boss: { ...h.b.boss, gauge: 1 } } };
    const hm = B.resolveTurn(B.resolveAnswer(h, "wrong", plain, ctx).state, plain, null, ctx);
    check("회복형 보스: 주기적으로 회복", hm.events.some((e) => e.t === "mend" && e.amount > 0) && hm.state.enemyHp > 300);
    // 제압형
    let z = at(10, "boss", "stun");
    z = { ...z, b: { ...z.b, focus: 5, boss: { ...z.b.boss, gauge: 1 } } };
    const zd = B.resolveTurn(B.resolveAnswer(z, "wrong", plain, ctx).state, plain, null, ctx);
    check("제압형 보스: 사유력 흡수", zd.events.some((e) => e.t === "drain") && zd.state.b.focus === 3);
    const sealed = { ...zd.state, b: { ...zd.state.b, boss: { ...zd.state.b.boss, sealed: 2 }, focus: 6 } };
    const sa = B.resolveAnswer(sealed, "correct", plain, ctx);
    check("필살기 봉인 중엔 선택창 없음", !sa.skillWindow && /봉인/.test(B.skillProblem(sa.state, plain, 0) ?? ""));
  }
  // 보호막 · 완전 방어 · 반격 · 불굴
  {
    let s = at(10, "boss");
    s = { ...s, buffs: { ...s.buffs, shield: 1 } };
    const a = B.resolveAnswer(s, "wrong", plain, ctx);
    check("반론 대비: 다음 공격 한 번 완전 방어", a.state.hp === s.hp && a.shieldUsed && a.state.buffs.shield === 0);
    s = at(10, "boss");
    s = { ...s, b: { ...s.b, shield: 1000, relics: { counter: 1 } } };
    const c = B.resolveAnswer(s, "wrong", plain, ctx);
    check("보호막이 먼저 막고 반격의 방패가 되돌림", c.state.hp === s.hp && c.events.some((e) => e.t === "reflect") && c.state.enemyHp < s.enemyHp);
    s = at(30, "boss");
    s = { ...s, hp: 5, b: { ...s.b, relics: { undying: 1 } } };
    const u = B.resolveAnswer(s, "wrong", plain, ctx);
    check("불굴의 의지: 쓰러질 공격을 한 번 버팀 (30%)", !u.dead && u.state.hp === Math.round(u.state.maxHp * 0.3) && u.state.b.undyingUsed);
    const u2 = B.resolveAnswer({ ...u.state, hp: 5, b: { ...u.state.b, pending: null } }, "wrong", plain, ctx);
    check("불굴의 의지: 도전에 한 번만", u2.dead);
  }
  // 유물 · 층 사이 선택
  {
    let s = at(10, "boss");
    for (let i = 0; i < 5; i++) s = B.applyChoice(s, "relic:blade");
    check("유물 겹침 한도: 칼날 최대 3", s.b.relics.blade === 3);
    for (let i = 0; i < 5; i++) s = B.applyChoice(s, "power");
    check("공격 강화 합 한도 +60%", B.powerBonus(s.buffs, s.b.relics) === 0.6);
    const ch = B.choicesAfterClear(s, "normal", 7);
    const all = Array.from({ length: 60 }, (_, k) => B.choicesAfterClear(s, "normal", k)).flat();
    check("한도에 닿으면 논증 단련 · 칼날은 후보에서 빠짐", !all.includes("power") && !all.includes("relic:blade") && ch.length === 3);
    const boss = B.choicesAfterClear(at(10, "boss"), "boss", 3);
    check("보스층을 깨면 유물 3개 후보", boss.length === 3 && boss.every((c) => c.startsWith("relic:")) && new Set(boss).size === 3);
    const norm = Array.from({ length: 100 }, (_, k) => B.choicesAfterClear(at(5, "normal"), "normal", k));
    const withRelic = norm.filter((c) => c.some((x) => x.startsWith("relic:"))).length;
    check("일반 층: 가끔 유물 하나가 섞임 (100번 중 25~55번)", withRelic >= 25 && withRelic <= 55, `${withRelic}번`);
    check("후보는 같은 씨앗이면 같음", JSON.stringify(B.choicesAfterClear(at(5, "normal"), "normal", 42)) === JSON.stringify(B.choicesAfterClear(at(5, "normal"), "normal", 42)));
    const low = { ...at(5, "normal"), hp: 30 };
    check("체력이 절반 아래면 회복이 꼭 후보에", Array.from({ length: 30 }, (_, k) => B.choicesAfterClear(low, "normal", k)).every((c) => c.includes("heal")));
    check("유물 종류 12개 이상 · 이름 · 설명 · 한도", B.RELIC_IDS.length >= 12 && B.RELIC_IDS.every((r) => B.RELICS[r].name && B.RELICS[r].desc && B.RELICS[r].max >= 1));
    const lamp = B.applyChoice(at(5, "normal"), "relic:lamp");
    check("등불: 얻을 때 힌트 +2 · 모래시계: 빠른 정답 +10초", lamp.buffs.hints === 2 && B.quickWindow(B.applyChoice(at(5, "normal"), "relic:hourglass").b) === T.QUICK_SEC + 10);
    const sc = B.enterFloor(B.applyChoice(at(5, "normal"), "relic:scroll"), 6, "normal", {}, plain).state;
    check("두루마리: 층 시작 사유력 +1", sc.b.focus === 1);
    let bad = false;
    try {
      B.applyChoice(at(5, "normal"), "relic:nothing");
    } catch {
      bad = true;
    }
    check("없는 선택은 거절", bad && B.choiceInfo("heal")?.kind === "buff" && B.choiceInfo("relic:mirror")?.kind === "relic");
  }
  // 이벤트 층
  {
    check("이벤트 층: 5 · 15 · 25 · 35층 (보스 · 시작 층 아님)", B.isEventFloor(5) && B.isEventFloor(15) && !B.isEventFloor(10) && !B.isEventFloor(11) && !B.isEventFloor(1) && !B.isEventFloor(21));
    const s = at(5, "normal");
    const kinds = new Set(Array.from({ length: 200 }, (_, k) => B.eventFor(s, 5, k, { merchant: true }).kind));
    check("이벤트 5종이 모두 나옴", kinds.size === 5, [...kinds].join(","));
    const noShop = new Set(Array.from({ length: 200 }, (_, k) => B.eventFor(s, 5, k, { merchant: false }).kind));
    check("상점 SQL 전이면 상인은 안 나옴", !noShop.has("merchant"));
    const rest = { ...s, hp: 30, b: { ...s.b, event: { kind: "rest" as const, floor: 5, relics: [] } } };
    check("휴식: 체력 40% 회복", B.applyEvent(rest, "heal").state.hp === 30 + Math.round(s.maxHp * 0.4) && B.applyEvent(rest, "heal").state.b.event === null);
    const altar = { ...s, hp: 20, b: { ...s.b, event: { kind: "altar" as const, floor: 5, relics: ["mirror" as const] } } };
    let refused = false;
    try {
      B.applyEvent(altar, "offer");
    } catch {
      refused = true;
    }
    check("제단: 체력이 모자라면 바칠 수 없음", refused);
    const ok = B.applyEvent({ ...altar, hp: 100 }, "offer");
    check("제단: 체력 25%를 바치고 유물", ok.state.hp === 100 - Math.round(s.maxHp * 0.25) && ok.state.b.relics.mirror === 1);
    const shop = { ...s, b: { ...s.b, event: { kind: "merchant" as const, floor: 5, relics: ["owl" as const], prices: { relic: 70, heal: 30 } } } };
    const buy = B.applyEvent(shop, "buy:relic:owl");
    check("상인: 값만큼 코인을 내고 유물", buy.spend === 70 && buy.state.b.relics.owl === 1);
    const elite = { ...s, b: { ...s.b, event: { kind: "elite" as const, floor: 5, relics: [] } } };
    check("특수 전투: 싸우면 전투 · 피하면 통과", B.applyEvent(elite, "fight").outcome === "fight" && B.applyEvent(elite, "leave").outcome === "pass");
    const el = B.enterFloor(s, 5, "elite", { effect: "guard" }, plain).state;
    check("특수 전투: 보스처럼 패턴 · 체력 더 많음", el.b.boss.pattern === "guard" && el.enemyMax > at(5, "normal").enemyMax);
  }
  // 예전 도전 상태
  {
    const old = { ...T.startState(900, 7), enemyId: "x", used: [], essays: 0, seed: 1 } as ReturnType<typeof T.startState> & { b?: undefined };
    const up = B.upgradeRun(old, { effect: "strike" });
    check("예전(1.0) 도전 → 2.0: 체력 · 층 그대로, 사유력 0 · 유물 없음", up.floor === 7 && up.hp === old.hp && up.enemyHp === old.enemyHp && up.b.focus === 0 && Object.keys(up.b.relics).length === 0 && up.b.v === 2);
    const again = B.upgradeRun(up, { effect: "strike" });
    check("이미 2.0 이면 그대로", JSON.stringify(again.b) === JSON.stringify(up.b));
    const a = B.resolveAnswer(up, "correct", plain, ctx);
    check("바꾼 상태로 바로 진행 가능", a.state.b.focus === 2 && a.state.enemyHp < up.enemyHp);
  }
  // 고유 패시브 (역할과 별개)
  {
    check("고유 패시브: 이름으로 찾고 없으면 없음", B.uniqueOf("칸트")?.skillBoost === 0.15 && B.uniqueOf("없는사람") === null);
  }
  // 밸런스 시뮬레이션: 팀 구성 × 정답률
  {
    const r = Sim.simulate(120);
    const comps = Object.keys(r);
    const avg = (k: string) => comps.reduce((a, c) => a + r[c][k], 0) / comps.length;
    const weak = avg("약"), mid = avg("보통"), strong = avg("강");
    const mids = comps.map((c) => r[c]["보통"]);
    const spread = Math.max(...mids) / Math.min(...mids);
    check("탑 2.0 난이도: 약 < 보통 < 강 · 보통 15~35층 · 강해도 60층 아래", weak < mid && mid < strong && mid > 15 && mid < 35 && strong < 60, `약 ${weak.toFixed(1)} · 보통 ${mid.toFixed(1)} · 강 ${strong.toFixed(1)}`);
    check("탑 2.0 팀 구성: 어떤 구성도 압도적이지 않음 (보통 실력 최고/최저 < 1.5배)", spread < 1.5, comps.map((c) => `${c} ${r[c]["보통"]}`).join(" · "));
    const qs = comps.map((c) => r[c]["보통 문제/층"]);
    check("탑 2.0 층마다 푸는 문제 수: 평균 2문제 이상 (공부량 유지)", Math.min(...qs) >= 2, qs.join(","));
    let none = 0, use = 0;
    for (let i = 0; i < 120; i++) {
      none += Sim.climb(team("strike", "guard", "heal"), Sim.ACC["보통"], 50 + i, { useSkills: false }).floors;
      use += Sim.climb(team("strike", "guard", "heal"), Sim.ACC["보통"], 50 + i).floors;
    }
    check("필살기를 잘 쓰면 더 높이 (전략 선택이 의미 있음)", use > none * 1.3, `안 씀 ${(none / 120).toFixed(1)} · 씀 ${(use / 120).toFixed(1)}`);
  }
}
if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n모두 통과");
