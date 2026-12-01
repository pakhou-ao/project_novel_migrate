/**
 * Deterministic Zero-Token Chinese Narrative Forensics Engine
 * Combines:
 * - Renwei / Sepia structural slop diagnostics (antithesis, Euro-Chinese, summary moralizing)
 * - Poppet / CCv3 measure & cliché guards (zero cm/%/ID leaks, zero bodily template tropes)
 * - SloppySeconds + slop-forensics intra-doc burstiness & cross-doc rolling window N-gram dedup
 */

const COMMON_FUNC_CHARS = new Set([
  "的", "了", "在", "是", "有", "和", "與", "跟", "把", "被", "將", "從", "對", "向", "於",
  "而", "但", "也", "都", "很", "會", "能", "要", "就", "才", "只", "還", "又", "再", "更",
  "不", "沒", "無", "這", "那", "他", "她", "它", "你", "我", "們", "人", "裡", "中", "上",
  "下", "前", "後", "旁", "邊", "時", "候", "個", "著", "過", "得", "地", "得", "到", "去",
  "來", "做", "說", "看", "聽", "走", "站", "坐", "讓", "給", "為", "因", "所", "以", "若",
  "如", "果", "雖", "然", "或", "比", "較", "一", "兩", "幾", "多", "少", "點", "些", "每",
]);

const FUNCTION_PHRASES = new Set([
  "的時候", "在一起", "看起來", "聽起來", "說起來", "比起來", "站起來", "坐下來",
  "不是很", "沒有很", "差不多", "比較多", "比較少", "只要一", "一旦被", "不怎麼",
  "這方面", "那方面", "平常時候", "一般來說", "大多時候", "時間久了", "久而久之",
  "兩個人", "這個人", "那個人", "什麼時候", "怎麼樣", "之所以", "因此而",
  "而且還", "甚至連", "就算", "如果", "只要", "因為", "所以", "雖然", "不過",
  "但是", "然而", "目前", "現在", "平時", "時候", "地方", "部位", "反應",
  "習慣", "對方", "彼此", "兩人", "自己", "他們", "沒有", "不是", "可以",
  "應該", "容易", "有點", "一點", "稍微", "比較", "非常", "特別", "相當",
  "已經", "還是", "或者", "以及", "另外", "至於", "關於", "加上", "除了",
  "外型", "說話", "語氣", "界線", "身體", "接觸", "對話", "關係", "狀態",
  "律面前", "在律", "對律", "跟律", "比律", "讓律", "被律",
  "肩頸", "後頸", "下背", "腰側", "前胸", "胸口", "大腿內側", "臀腿", "臀腿交界",
  "耳後", "耳後頸側", "頸側", "鎖骨", "斜方肌", "豎脊肌", "肩背",
]);

const STATIC_RULES = [
  {
    code: "MEASURE_OR_CODE_LEAK",
    severity: "error",
    message: "外洩精確數字單位（cm/%/歲）或內部系統英文代碼",
    patterns: [
      /\d+\s*(?:cm|公分|厘米|kg|公斤|%|％|歲|岁)/gi,
      /\b[ABCD]_(?:0[1-9]|10)\b/g,
      /\bS(?:0[1-9]|10)\b/g,
      /\b(?:vers_top|vers_bottom|tsundere|hidden_m|abstinent|closeted|elitist|trustExposure|bondNature|exteriorStyle|powerLead|touchIntensity|teaseTension|verbalTone|possessiveness|bodyId|skinId|somaticTags|deep_relief_before_tease|edge_without_release|avoid_early_release|oil_glide|acupressure|deep_knead|feather_touch)\b/g,
    ],
  },
  {
    code: "RENWEI_ANTITHESIS_SLOP",
    severity: "error",
    message: "使用 AI 典型「表面／看似…實則／卻…」或「不是…而是…」對仗公式",
    patterns: [
      /表面[^。！？\n]{0,24}(?:實則|卻|其實|內裡|骨子裡)/g,
      /看似[^。！？\n]{0,24}(?:實則|卻|其實)/g,
      /嘴(?:上|裡)[^。！？\n]{0,20}身體/g,
      /不是[^。！？\n]{1,16}而是/g,
      /(?:外熱內防|外冷內熱|死鴨子嘴硬|口嫌體正直|口是心非)/g,
    ],
  },
  {
    code: "RENWEI_EURO_AND_SUMMARY_SLOP",
    severity: "error",
    message: "使用歐化翻譯腔虛詞或 AI 段末心理總結套話",
    patterns: [
      /(?:帶著一絲|不易察覺|某種(?:意義|程度)上|進行了一個|空氣(?:彷彿|中瀰漫)|心防|距離感|生人勿近|籠罩感|壓迫感|氣場冷峻|遊刃有餘|悄然(?:改變|拉近|鬆動)|微妙的?張力|無形的?壓迫|情緒價值|情場老手)/g,
    ],
  },
  {
    code: "META_ROLE_LEAK",
    severity: "error",
    message: "使用後設字詞（如「主角／玩家／人設」），應改用實際人名「律」",
    patterns: [
      /(?:主角|玩家|攻略對象|角色卡|人設|好感度|劇本)/g,
    ],
  },
  {
    code: "SEPIA_REFLECTION_TAIL_AND_CLEFT",
    severity: "error",
    message: "使用 AI 裂句或段末總結句（Reflection Tail），應直接寫可見動作或刪除收尾總結子句",
    patterns: [
      /(?:他|她|對方)?(?:真正|心裡|內心)?(?:在意|看重|需要|害怕|擔心|渴望|講究|追求|介意)(?:的是|別讓|不要|場面)/g,
      /對[^，。！？\n]{1,12}這件事/g,
      /這種[^，。！？\n]{1,12}的?(?:習慣|性格|態度|作風|方式)(?:和|與|跟)/g,
      /(?:留|劃|守)著?(?:一條|一道|一點)?(?:界線|底線|分寸)|保持(?:著)?(?:界線|分寸)|自己的(?:節奏|步調|原則|規矩)|屬於他的(?:節奏|步調)|草率收尾|場面亂掉/g,
      /所以(?:再熟|就算|即便|平時|再[^，。！？\n]{1,8})?也/g,
      /(?:有|維持|保持)(?:著)?(?:他)?自己的(?:節奏|步調|原則|規矩)/g,
      /(?:決斷都留在|總之是個|說到底|歸根結底|骨子裡|本質上)/g,
    ],
  },
  {
    code: "POPPET_UNFILMABLE_PSYCH_AND_GAN_SUFFIX",
    severity: "error",
    message: "使用「○○感」抽象包裝或鏡頭拍不到的心理讀心術（Observable Reality Only）",
    patterns: [
      /(?:距離|壓迫|籠罩|邊界|分寸|安全|掌控|鬆弛|違和|存在|親密|曖昧|神祕|宿命)感/g,
      /(?:心防|內心深處|骨子裡|潛意識|心理防線|情感關注|微妙的?張力|無形的?張力|臨界點的?張力|私下戒心)/g,
    ],
  },
  {
    code: "RENWEI_F2_TELL_EMOTION",
    severity: "error",
    message: "使用 Renwei F2/F4 情緒直述或陳腐身體套話，應改為可觀察的具體動作",
    patterns: [
      /(?:感到|覺得|心中充滿|內心充滿|心里充满|心裡一緊|心中一緊|瞳孔一縮|打了个寒顫|打了個寒顫|呼吸(?:一滯|頓挫|急促碎裂)|眼神失焦|耳根(?:通紅|發燙)|喉結(?:上下)?滾動|身體(?:卻)?誠實|攥緊了?拳頭|咬緊牙關|眉頭緊鎖|不經意(?:擦碰|流露)|下意識繃緊|心裡其實)/g,
    ],
  },
  {
    code: "R17_EXPLICIT_BAN",
    severity: "error",
    message: "違反 SFW/R17 邊界（禁止性器官直稱與露骨插入式描寫）",
    patterns: [
      /(?:陰莖|肉棒|龜頭|陰囊|肛交|抽插|內射|高潮噴射|射精)/g,
    ],
  },
];

export function splitSentencesWithIndex(text) {
  const normalized = String(text || "").replace(/\r\n/g, "\n");
  const out = [];
  let start = 0;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === "。" || ch === "！" || ch === "？" || ch === "\n") {
      const raw = normalized.slice(start, i + 1);
      const trimmed = raw.trim();
      if (trimmed.length > 0) {
        out.push({
          idx: out.length,
          text: trimmed,
          raw,
          start,
          end: i + 1,
        });
      }
      start = i + 1;
    }
  }
  if (start < normalized.length) {
    const raw = normalized.slice(start);
    const trimmed = raw.trim();
    if (trimmed.length > 0) {
      out.push({
        idx: out.length,
        text: trimmed,
        raw,
        start,
        end: normalized.length,
      });
    }
  }
  return out;
}

function isStopNgram(gram, allowSet) {
  if (!gram || gram.length < 2) return true;
  if (allowSet.has(gram) || FUNCTION_PHRASES.has(gram)) return true;
  for (const allowed of allowSet) {
    if (allowed.length >= 1 && (gram.includes(allowed) || allowed.includes(gram))) {
      // Allow character names / venues inside n-grams unless the gram itself is non-name
      if (gram.startsWith(allowed) || gram.endsWith(allowed)) {
        const stripped = gram.replace(allowed, "");
        if (stripped.length <= 1 || FUNCTION_PHRASES.has(stripped)) return true;
      }
    }
  }
  const chars = Array.from(gram);
  const nonFuncCount = chars.filter((c) => !COMMON_FUNC_CHARS.has(c)).length;
  if (nonFuncCount === 0) return true;
  if (gram.length === 2 && nonFuncCount < 2) return true;
  if (gram.length >= 3 && nonFuncCount < 2) return true;
  // Skip grams that start or end with pure structural particles like 的/了/著/和/與/在
  const edgeStop = new Set(["的", "了", "著", "在", "是", "和", "與", "跟", "把", "被", "將", "對", "比", "讓", "會", "都", "也", "就", "很"]);
  if (edgeStop.has(chars[0]) || edgeStop.has(chars[chars.length - 1])) return true;
  return false;
}

export function extractChineseNgrams(text, allowTokens = [], minN = 2, maxN = 5) {
  const allowSet = new Set(allowTokens.filter(Boolean));
  const cleaned = String(text || "").replace(/^\s*[-*•]\s*\*\*[^*]+\*\*[：:]\s*/gm, "");
  const runs = cleaned.match(/[\u4e00-\u9fff]{2,}/g) || [];
  const counts = new Map();

  for (const run of runs) {
    const chars = Array.from(run);
    for (let n = minN; n <= maxN; n++) {
      if (chars.length < n) continue;
      for (let i = 0; i <= chars.length - n; i++) {
        const gram = chars.slice(i, i + n).join("");
        if (isStopNgram(gram, allowSet)) continue;
        counts.set(gram, (counts.get(gram) || 0) + 1);
      }
    }
  }
  return counts;
}

function collapseOverlappingNgrams(hits) {
  // Keep maximal spans per sentence so a 4-gram doesn't emit duplicate 2-gram/3-gram hits
  const sorted = [...hits].sort((a, b) => b.gram.length - a.gram.length);
  const kept = [];
  for (const item of sorted) {
    const covered = kept.some(
      (k) => k.sentenceIdx === item.sentenceIdx && k.gram.includes(item.gram)
    );
    if (!covered) kept.push(item);
  }
  return kept;
}

export function runSlopForensics(text, opts = {}) {
  const {
    allowTokens = [],
    rollingCorpus = [],
    intraThreshold3Plus = 2,
    intraThreshold2 = 3,
    rollingDocThreshold = 1,
  } = opts;

  const sentences = splitSentencesWithIndex(text);
  const issues = [];

  // 1. Structural & static rules per sentence
  for (const sent of sentences) {
    for (const rule of STATIC_RULES) {
      for (const rx of rule.patterns) {
        const re = new RegExp(rx.source, rx.flags);
        let m;
        while ((m = re.exec(sent.text)) !== null) {
          issues.push({
            code: rule.code,
            severity: rule.severity,
            sentenceIdx: sent.idx,
            sentence: sent.text,
            matchedSpan: m[0],
            message: rule.message,
          });
          if (!re.global) break;
        }
      }
    }
  }

  // 2. Intra-document burstiness + cross-document rolling window N-gram detection
  const docCounts = extractChineseNgrams(text, allowTokens, 2, 5);
  const rollingDocFreq = new Map();
  for (const prevText of rollingCorpus) {
    const prevMap = extractChineseNgrams(prevText, allowTokens, 2, 5);
    for (const gram of prevMap.keys()) {
      rollingDocFreq.set(gram, (rollingDocFreq.get(gram) || 0) + 1);
    }
  }

  const rawNgramHits = [];
  for (const [gram, count] of docCounts.entries()) {
    const len = Array.from(gram).length;
    const isIntraBurst =
      (len >= 3 && count >= intraThreshold3Plus) ||
      (len === 2 && count >= intraThreshold2);
    const prevDocs = rollingDocFreq.get(gram) || 0;
    const isRollingRepeat =
      (len >= 3 && prevDocs >= rollingDocThreshold) ||
      (len === 2 && prevDocs >= Math.max(2, rollingDocThreshold));

    if (!isIntraBurst && !isRollingRepeat) continue;

    for (const sent of sentences) {
      if (!sent.text.includes(gram)) continue;
      rawNgramHits.push({
        gram,
        code: isRollingRepeat ? "SLOPPY_ROLLING_WINDOW" : "SLOPPY_INTRA_BURST",
        severity: "error",
        sentenceIdx: sent.idx,
        sentence: sent.text,
        matchedSpan: gram,
        message: isRollingRepeat
          ? `滾動視窗跨篇重複詞「${gram}」（已在前文 ${prevDocs} 篇出現），請改寫為貼合本角色的具體事實`
          : `單篇高頻重複片語「${gram}」（出現 ${count} 次），請改用不同角度的事實描述`,
      });
    }
  }

  const collapsedNgrams = collapseOverlappingNgrams(rawNgramHits);
  for (const hit of collapsedNgrams) {
    issues.push({
      code: hit.code,
      severity: hit.severity,
      sentenceIdx: hit.sentenceIdx,
      sentence: hit.sentence,
      matchedSpan: hit.matchedSpan,
      message: hit.message,
    });
  }

  // 3. Discourse & Rhythm checks (Sepia zh.md §1/§1c/§2 + SloppySeconds Cat 4)
  const contentSentences = sentences.filter((s) => !/^\[S[13]\]$/.test(s.text));
  for (let i = 2; i < contentSentences.length; i++) {
    const s0 = contentSentences[i - 2].text;
    const s1 = contentSentences[i - 1].text;
    const s2 = contentSentences[i].text;
    const startsWithHe = s0.startsWith("他") && s1.startsWith("他") && s2.startsWith("他");
    const matchedName = allowTokens.find(
      (nm) => nm && nm.length >= 1 && s0.startsWith(nm) && s1.startsWith(nm) && s2.startsWith(nm)
    );
    if (startsWithHe || matchedName) {
      const target = contentSentences[i];
      const prefix = startsWithHe ? "他" : matchedName;
      issues.push({
        code: "SLOPPY_PRONOUN_RUN",
        severity: "error",
        sentenceIdx: target.idx,
        sentence: target.text,
        matchedSpan: prefix,
        message: `連續 3 句皆以「${prefix}」開頭，應使用中文主語省略或改用具體部位／物件作主語`,
      });
    }
  }

  if (contentSentences.length >= 5) {
    const lens = contentSentences.map((s) => s.text.replace(/\s+/g, "").length);
    for (let i = 0; i <= lens.length - 4; i++) {
      const win = lens.slice(i, i + 4);
      const maxL = Math.max(...win);
      const minL = Math.min(...win);
      if (maxL - minL <= 5 && minL >= 22) {
        const target = contentSentences[i + 3];
        issues.push({
          code: "SEPIA_UNIFORM_CADENCE",
          severity: "error",
          sentenceIdx: target.idx,
          sentence: target.text,
          matchedSpan: target.text.slice(0, 10),
          message: `連續 4 句字數過於平均（${minL}–${maxL} 字），缺少短句斷奏或長短錯落`,
        });
        break;
      }
    }
  }

  // Deduplicate identical (code + sentenceIdx + matchedSpan)
  const uniq = [];
  const seen = new Set();
  for (const iss of issues) {
    const k = `${iss.code}:${iss.sentenceIdx}:${iss.matchedSpan}`;
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push(iss);
  }
  uniq.sort((a, b) => a.sentenceIdx - b.sentenceIdx);

  const topNgrams = [...docCounts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 12)
    .map(([gram, count]) => ({ gram, count }));

  return {
    passed: uniq.length === 0,
    issueCount: uniq.length,
    sentenceCount: sentences.length,
    sentences,
    issues: uniq,
    topNgrams,
  };
}
