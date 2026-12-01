import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { WORKSPACE_ROOT, parseEnvFile } from "./config.mjs";
import { runSlopForensics, splitSentencesWithIndex } from "./vn_forensics.mjs";

const DEEPSEEK_CHAT_URL = "https://api.deepseek.com/chat/completions";

const FORBIDDEN_INPUT_METHODS = [
  "oil_glide",
  "acupressure",
  "deep_knead",
  "feather_touch",
  "warm_soak",
  "油推",
  "指壓",
  "深揉",
  "羽觸",
];

const FORBIDDEN_INPUT_CHOREOGRAPHY = [
  /找水喝/,
  /乾咳/,
  /閉嘴照辦/,
  /抓著?手腕/,
  /討饒/,
  /耳根(?:紅|燙)/,
  /腿軟/,
  /喊[「『]/,
  /晾著/,
];

const BODY_ZONE_ZH = {
  neck_shoulder: "肩頸與後頸",
  back_waist: "下背與腰側",
  chest_point: "前胸",
  glute_leg: "臀腿交界",
  inner_thigh: "大腿內側",
  ear_nape: "耳後頸側",
};

const PACING_ZH = {
  deep_relief_before_tease: "背肌與頸側沒揉開前，手指一碰到前側或腿根整塊肌肉就會硬頂回來",
  edge_without_release: "耐受時間長，按到呼吸變重時停手等幾秒，再接續按壓時肌肉反而更軟",
  avoid_early_release: "耐受時間短，連續按壓同一處幾下就會整個人彈開或伸手擋住",
};

const BODY_GROUP_DESC = {
  A_low: "骨架細窄、體脂薄、身板偏單薄",
  A_mid: "骨架修長、體脂低、線條利落精瘦",
  A_high: "低脂精幹、肌肉線條分明",
  B_low: "中等勻稱體格、線條偏輕",
  B_mid: "有運動習慣的標準勻稱體格、肩背結實",
  B_high: "寬肩厚骨、肌肉量明顯偏大、手臂與胸背份量足",
  C_low: "骨架中等但帶點肉感、輪廓偏圓潤",
  C_mid: "肩背厚實、肌肉外層帶紮實肉感的壯實身板",
  C_high: "高大厚重、骨架與肌肉肉量都極具份量",
  D_low: "偏軟圓潤、無明顯肌肉稜角",
  D_mid: "厚軟寬大的安穩身形",
  D_high: "極具厚度的壯碩寬大身形",
};

const SKIN_DESC = {
  fair: "膚色白皙偏冷調",
  natural: "自然淺米膚色",
  tan: "常日曬的小麥膚色",
  bronze: "深古銅膚色",
};

function redactSecrets(msg, secrets) {
  let out = String(msg || "");
  for (const s of secrets) {
    if (s && s.length > 6) out = out.split(s).join("[REDACTED]");
  }
  return out;
}

export function validateNeutralInput(charEntry) {
  const profileStr = JSON.stringify(charEntry.profile || {});
  for (const kw of FORBIDDEN_INPUT_METHODS) {
    if (profileStr.includes(kw)) {
      throw new Error(
        `Input neutrality violation on '${charEntry.id}': profile contains coupled massage-method token '${kw}'. Keep profile cross-career neutral.`
      );
    }
  }
  for (const rx of FORBIDDEN_INPUT_CHOREOGRAPHY) {
    if (rx.test(profileStr)) {
      throw new Error(
        `Input neutrality violation on '${charEntry.id}': profile contains pre-baked action/choreography matching ${rx}. Describe objective social register or physical cause only.`
      );
    }
  }
}

function describeHeightRelative(npcCm, bossCm) {
  const diff = (npcCm || 176) - (bossCm || 176);
  if (diff >= 15) return "站著對談時對方比律高出大半個頭，律得仰臉看人";
  if (diff >= 7) return "站著比律高出約半個頭，律平視對方的鎖骨到下巴一帶";
  if (diff >= -4) return "兩人站著高度相近，視線接近平齊";
  return "比律矮一點，對談時常微仰起視線看律";
}

function describeBodyFrame(bodyId, appearanceReg) {
  const item = appearanceReg?.bodyTypes?.items?.[bodyId];
  if (!item) return "中等身材";
  const band = item.rank <= 3 ? "low" : item.rank <= 6 ? "mid" : "high";
  return BODY_GROUP_DESC[`${item.group}_${band}`] || "中等身材";
}

function describeSkin(skinId, appearanceReg) {
  const item = appearanceReg?.skinTones?.items?.[skinId];
  return SKIN_DESC[item?.skinTag] || "自然膚色";
}

function describeAgeRelation(npcAge, bossAge) {
  const diff = (npcAge || 25) - (bossAge || 22);
  if (diff >= 12) return "外觀與聲線比律長一輩（三十後半的資深職場人士）";
  if (diff >= 5) return "比律年長幾歲（社會經驗較久）";
  if (diff >= -1) return "與律年紀相近";
  return "比律年輕幾歲（剛進這行沒幾年）";
}

function describeSliderStates(notableSliders = {}) {
  const notes = [];
  if ((notableSliders.exteriorStyle ?? 0) >= 40) notes.push("見面時會主動開口寒暄或丟話題");
  else if ((notableSliders.exteriorStyle ?? 0) <= -30) notes.push("進門只簡短報時間或部位，平時不聊私事");

  if ((notableSliders.trustExposure ?? 30) >= 65) notes.push("常主動約深夜或關門時段單獨碰面，不避開肢體接觸");
  else if ((notableSliders.trustExposure ?? 30) <= 25) notes.push("對話與姿勢一超出公事範圍就會停下來拉開距離");

  if ((notableSliders.openness ?? 0) <= -35) notes.push("聊到同性親密話題時會轉回一般訓練或工作內容");
  if ((notableSliders.powerLead ?? 0) <= -35) notes.push("躺上台面或進包廂後不自己指定項目，律說翻身或換姿勢才動");
  else if ((notableSliders.powerLead ?? 0) >= 40) notes.push("習慣先開口要求動作順序與力道");

  if ((notableSliders.teaseTension ?? 0) >= 65) notes.push("停手空檔拉長時反而靜靜等著，不催律繼續");
  if ((notableSliders.possessiveness ?? 0) >= 55) notes.push("聽到律提起其他預約客人時會多問一兩句是誰");
  if ((notableSliders.bondNature ?? 0) >= 45) notes.push("私下常問律這幾天的作息和吃飯狀況");
  return notes;
}

export function buildNeutralAttributeDigest(charEntry, runtimeContext, appearanceReg) {
  validateNeutralInput(charEntry);

  const bossHeight = runtimeContext?.protagonistHeightCm ?? 176;
  const bossAge = runtimeContext?.protagonistAge ?? 22;
  const bossBodyDesc = describeBodyFrame(runtimeContext?.protagonistBodyId || "B_05", appearanceReg);
  const npcBodyDesc = describeBodyFrame(charEntry.appearance?.bodyId || "B_05", appearanceReg);
  const npcSkinDesc = describeSkin(charEntry.appearance?.skinId || "S02", appearanceReg);

  const sr = charEntry.profile?.socialRegister || {};
  const bt = charEntry.profile?.bodyTruth || {};

  const tensionZones = (bt.chronicTensionZones || []).map((z) => BODY_ZONE_ZH[z] || z);
  const sensitiveZones = (bt.highReactivityZones || []).map((z) => BODY_ZONE_ZH[z] || z);
  const sliderNotes = describeSliderStates(runtimeContext?.notableSliders);

  return {
    characterName: charEntry.displayName,
    ageRelation: describeAgeRelation(charEntry.age, bossAge),
    heightRelation: describeHeightRelative(charEntry.heightCm, bossHeight),
    npcPhysique: `${npcBodyDesc}，${npcSkinDesc}`,
    protagonistPhysique: bossBodyDesc,
    visualLook: charEntry.appearance?.visualDesc || "",
    everydayOutfit: charEntry.appearance?.everydayDesc || "",
    socialRegister: {
      relationToBoss: sr.relationToBoss || "一般認識對象",
      speechLength: sr.speechLength || "日常口語長度",
      formality: sr.formality || "普通禮貌距離",
      occupationalHabit: sr.occupationalHabit || "",
    },
    bodyTruth: {
      chronicTensionZones: tensionZones,
      highReactivityZones: sensitiveZones,
      staminaPacing: PACING_ZH[bt.staminaPacing] || bt.staminaPacing || "一般正常步調",
      physicalCauseNote: bt.physicalCauseNote || "",
    },
    sceneContext: runtimeContext?.venue || "日常見面場所",
    affinityStage: runtimeContext?.affinityStage ?? 0,
    sliderNotes,
  };
}

async function callDeepSeekChat(messages, opts = {}) {
  const envMap = parseEnvFile(path.join(WORKSPACE_ROOT, ".env"));
  const apiKey = (envMap.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("MISSING_DEEPSEEK_API_KEY in local .env or environment");
  }

  const resp = await fetch(DEEPSEEK_CHAT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: opts.model || "deepseek-chat",
      messages,
      max_tokens: opts.maxTokens || 1600,
      temperature: typeof opts.temperature === "number" ? opts.temperature : 0.75,
    }),
    signal: AbortSignal.timeout(60000),
  });

  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(
      redactSecrets(`deepseek-chat HTTP ${resp.status}: ${JSON.stringify(json).slice(0, 260)}`, [apiKey])
    );
  }
  const content = String(json?.choices?.[0]?.message?.content || "").trim();
  if (!content) throw new Error("deepseek-chat returned empty content");
  return { content, usage: json?.usage || null };
}

function parseVerbalizedCandidates(rawText) {
  const blocks = rawText.split(/===\s*CANDIDATE\s*\d+\s*===/i).map((b) => b.trim()).filter(Boolean);
  const candidates = [];
  for (const block of blocks) {
    const probMatch = block.match(/PROB\s*[:：]\s*([0-9]*\.?[0-9]+)/i);
    const angleMatch = block.match(/ANGLE\s*[:：]\s*(.+)/i);
    const s1Match = block.match(/S1\s*[:：]\s*([\s\S]*?)(?=\n\s*S3\s*[:：]|$)/i);
    const s3Match = block.match(/S3\s*[:：]\s*([\s\S]*)$/i);
    if (!s1Match || !s3Match) continue;
    const prob = probMatch ? Number(probMatch[1]) : 0.25;
    const angle = angleMatch ? angleMatch[1].trim() : "observational";
    const s1 = s1Match[1].trim();
    const s3 = s3Match[1].trim();
    if (s1 && s3) {
      candidates.push({ prob, angle, s1, s3 });
    }
  }
  return candidates;
}

function parseSurgicalFixes(rawText) {
  const fixes = new Map();
  const rx = /===\s*FIX\s*(\d+)\s*===\s*([\s\S]*?)(?====\s*FIX\s*\d+\s*===|$)/gi;
  let m;
  while ((m = rx.exec(rawText)) !== null) {
    const idx = Number(m[1]);
    const replacement = m[2].trim().replace(/\r\n/g, " ").replace(/\n+/g, " ");
    if (Number.isInteger(idx) && replacement.length >= 6) {
      fixes.set(idx, replacement);
    }
  }
  return fixes;
}

function checkDossierCompleteness(s1, s3) {
  const cleanS1 = String(s1 || "").replace(/\s+/g, "");
  const cleanS3 = String(s3 || "").replace(/\s+/g, "");
  const s3Sentences = splitSentencesWithIndex(s3);
  return cleanS1.length >= 25 && cleanS3.length >= 95 && s3Sentences.length >= 3;
}

const NEUTRAL_SYSTEM_PROMPT = [
  "你是《凪》沙龍店主「律」的實務觀察整理員，負責把對象的客觀資料轉寫成給後續編劇看的「人物與現場實務備忘（Dossier）」。",
  "嚴格遵守以下寫作規格：",
  "1. 這是背景備忘，不是已經開演的互動劇情片段——嚴禁自己編造還沒發生的按摩動作（例如不要寫『指腹壓上耳後』『律點了點頭』）。",
  "2. 只寫律親眼看到的站位衣著、聽到的說話習慣、以及過往實際交手/共事時親手確認過的身體與動作反應。",
  "3. 禁止寫任何心理歸因或段末總結句（Reflection Tail）——寫完具體反應事實就停筆，絕不加『他在意的是…』『所以再熟也留著界線』『有自己的節奏』『不喜歡草率收尾』『這種習慣和…有關』。",
  "4. 對象對手一律稱「律」，禁止出現「主角」「玩家」「人設」等後設詞。",
  "5. 禁止精確數字單位（cm、kg、%、歲）與英文代碼，禁止「○○感」抽象包裝（距離感、界線感、壓迫感）與「表面…實則…」「不是…而是…」對仗句。",
  "6. 句長要長短錯落（穿插 8–14 字短句與較長多子句），多用中文主語省略或身體部位當主語，不要連續三句都用「他」開頭。",
].join("\n");

export async function naturalizeCharacterS0(charEntry, runtimeContext, appearanceReg, opts = {}) {
  const outDir = opts.outDir ? path.resolve(opts.outDir) : null;
  const rollingCorpus = Array.isArray(opts.rollingCorpus) ? opts.rollingCorpus : [];
  const force = Boolean(opts.force);

  const digest = buildNeutralAttributeDigest(charEntry, runtimeContext, appearanceReg);
  const inputHash = crypto
    .createHash("sha256")
    .update(JSON.stringify({ digest, rollingCorpusCount: rollingCorpus.length }))
    .digest("hex");

  const jsonPath = outDir ? path.join(outDir, `${charEntry.id}.s0.json`) : null;
  const mdPath = outDir ? path.join(outDir, `${charEntry.id}.s0.md`) : null;

  if (!force && jsonPath && fs.existsSync(jsonPath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
      if (cached.inputHash === inputHash && cached.forensicsReport?.passed) {
        return { ...cached, cached: true, jsonPath, mdPath };
      }
    } catch {
      // ignore corrupted cache and regenerate
    }
  }

  const allowTokens = [
    "律",
    "浅倉",
    "浅倉律",
    charEntry.displayName,
    charEntry.fullName,
    ...(charEntry.speakerAliases || []),
  ].filter(Boolean);

  const rollingHint =
    rollingCorpus.length > 0
      ? `\n注意：本批次前面已有 ${rollingCorpus.length} 位角色寫過觀察側寫，請用貼合這位對象自身職業與體態的全新觀察細節來寫，避免撞詞。`
      : "";

  // Pass 1: Authentic CHATS-lab Tail Verbalized Sampling (5 tail candidates, each PROB < 0.10)
  const vsPrompt = `請根據以下觀察資料，運用「Tail Verbalized Sampling（尾部分布採樣）」直接從機率分布尾部抽樣出 5 個不同切入順序與句式節奏的「實務觀察備忘」（每一個自評機率 PROB 都必須小於 0.10，例如 0.03 到 0.09）。
- 切記：這是寫給編劇看的「背景與體質備忘」，不是正在演戲的單場互動片段。
- 寫完最後一個具體身體反應就立刻停筆，絕對不要加心理歸因或總結句。

【客觀觀察輸入】
${JSON.stringify(digest, null, 2)}
${rollingHint}

請嚴格按照以下純文字格式輸出 5 組（不要輸出 JSON、不要加解釋前言）：
===CANDIDATE 1===
PROB: 0.07
ANGLE: 切入順序簡述（例如：先寫講話習慣再寫體型與反應）
S1: （2-3句，約45-85字：目前場地環境、兩人往來關係、此刻各自在場內的站位或剛收尾的日常動作）
S3: （4-6句，約120-230字，必須同時包含：①外貌衣著與站在律旁邊的相對高低/厚薄對比；②平時講話長短與稱呼；③長期緊繃處、敏感部位與過往碰觸/外場幹擾時的實際身體或動作反應。最後一句停在具體事實上）
===CANDIDATE 2===
...（依此類推直到 CANDIDATE 5）`;

  const pass1 = await callDeepSeekChat(
    [
      { role: "system", content: NEUTRAL_SYSTEM_PROMPT },
      { role: "user", content: vsPrompt },
    ],
    { temperature: 0.9, maxTokens: 2600 }
  );

  const candidates = parseVerbalizedCandidates(pass1.content);
  if (candidates.length < 2) {
    throw new Error(`Verbalized Sampling failed to yield >=2 parseable candidates for '${charEntry.id}'`);
  }

  // CHATS-lab Tail Sampling: drop highest-probability mode, keep complete dossiers in tail band (prob <= 0.12)
  const sortedByProb = [...candidates].sort((a, b) => b.prob - a.prob);
  const droppedStereotype = sortedByProb[0];
  const completeTail = candidates.filter(
    (c) => c.prob <= 0.12 && checkDossierCompleteness(c.s1, c.s3)
  );
  const completeNonMode = sortedByProb
    .slice(1)
    .filter((c) => checkDossierCompleteness(c.s1, c.s3));
  const nonStereotypePool =
    completeTail.length >= 1
      ? completeTail
      : completeNonMode.length >= 1
        ? completeNonMode
        : sortedByProb.slice(1);

  // Score candidates via deterministic forensics
  const scoredPool = nonStereotypePool.map((cand) => {
    const combined = `[S1]\n${cand.s1}\n[S3]\n${cand.s3}`;
    const report = runSlopForensics(combined, { allowTokens, rollingCorpus });
    return { cand, report, combined };
  });
  scoredPool.sort((a, b) => a.report.issueCount - b.report.issueCount || a.cand.prob - b.cand.prob);

  let chosen = scoredPool[0];
  let currentS1 = chosen.cand.s1;
  let currentS3 = chosen.cand.s3;
  let currentCombined = `[S1]\n${currentS1}\n[S3]\n${currentS3}`;
  let currentReport = chosen.report;

  // Pass 2..4: Sepia Deterministic Surgical Span Rewrite Loop
  const surgicalPasses = [];
  const maxSurgicalPasses = 3;

  for (
    let passIdx = 1;
    passIdx <= maxSurgicalPasses && !currentReport.passed;
    passIdx++
  ) {
    const sentences = splitSentencesWithIndex(currentCombined);
    const flaggedIndices = [...new Set(currentReport.issues.map((iss) => iss.sentenceIdx))].sort(
      (a, b) => a - b
    );

    const ticketLines = flaggedIndices.map((sIdx) => {
      const sentObj = sentences.find((s) => s.idx === sIdx);
      const sentIssues = currentReport.issues
        .filter((i) => i.sentenceIdx === sIdx)
        .map((i) => `- [${i.code}] 違規片段「${i.matchedSpan}」：${i.message}`)
        .join("\n");
      const prevCtx = sentences.find((s) => s.idx === sIdx - 1)?.text || "(無)";
      const nextCtx = sentences.find((s) => s.idx === sIdx + 1)?.text || "(無)";
      return `【待手術句 #${sIdx}】\n前句脈絡：${prevCtx}\n原句：${sentObj?.text || ""}\n後句脈絡：${nextCtx}\n診斷問題：\n${sentIssues}`;
    });

    const surgicalPrompt = `以下幾句在確定性審查中命中 AI 套話、段末總結句（Reflection Tail）、後設字詞或跨篇重複詞。請執行「局部手術重寫」：
- 只改寫下方列出的句號，未列出的句子我們會原封不動保留。
- 如果原句後半段只是「他在意的是…／所以再熟也留著界線／有自己的節奏」這類總結子句，**直接砍掉那半截總結子句**，只保留並順好前面的具體身體或行為事實！
- 保留原句結束標點（例如「。」），一律稱「律」，不得縮減到丟失身體／習慣事實。

${ticketLines.join("\n\n")}

請嚴格按照下列格式僅回傳被修改的句子：
===FIX ${flaggedIndices[0]}===
修改後的句子。`;

    const fixResp = await callDeepSeekChat(
      [
        { role: "system", content: NEUTRAL_SYSTEM_PROMPT },
        { role: "user", content: surgicalPrompt },
      ],
      { temperature: 0.4, maxTokens: 900 }
    );

    const fixMap = parseSurgicalFixes(fixResp.content);
    const beforeSnapshot = flaggedIndices.map((idx) => ({
      sentenceIdx: idx,
      before: sentences.find((s) => s.idx === idx)?.text || "",
      after: fixMap.get(idx) || null,
    }));

    // Splice surgical replacements back into sentences without touching clean lines
    const rebuiltTokens = [];
    for (const sent of sentences) {
      if (fixMap.has(sent.idx) && sent.text !== "[S1]" && sent.text !== "[S3]") {
        let rep = fixMap.get(sent.idx);
        if (!/[。！？]$/.test(rep)) rep += "。";
        rebuiltTokens.push(rep);
      } else {
        rebuiltTokens.push(sent.text);
      }
    }

    const s1TagIdx = rebuiltTokens.indexOf("[S1]");
    const s3TagIdx = rebuiltTokens.indexOf("[S3]");
    if (s1TagIdx !== -1 && s3TagIdx !== -1 && s3TagIdx > s1TagIdx) {
      currentS1 = rebuiltTokens.slice(s1TagIdx + 1, s3TagIdx).join("");
      currentS3 = rebuiltTokens.slice(s3TagIdx + 1).join("");
      currentCombined = `[S1]\n${currentS1}\n[S3]\n${currentS3}`;
    } else {
      currentCombined = rebuiltTokens.join("");
    }

    const nextReport = runSlopForensics(currentCombined, { allowTokens, rollingCorpus });
    surgicalPasses.push({
      pass: passIdx,
      flaggedCountBefore: currentReport.issueCount,
      flaggedCountAfter: nextReport.issueCount,
      edits: beforeSnapshot,
    });
    currentReport = nextReport;
  }

  const completenessOk = checkDossierCompleteness(currentS1, currentS3);
  const finalIssues = [...currentReport.issues];
  if (!completenessOk) {
    finalIssues.push({
      code: "DOSSIER_INCOMPLETE",
      severity: "error",
      sentenceIdx: 0,
      sentence: currentS3,
      matchedSpan: "",
      message: "備忘內容過短或缺少完整身體／說話事實",
    });
  }
  const finalPassed = currentReport.passed && completenessOk;

  const result = {
    id: charEntry.id,
    displayName: charEntry.displayName,
    cached: false,
    inputHash,
    digest,
    verbalizedSampling: {
      candidateCount: candidates.length,
      droppedStereotype: {
        prob: droppedStereotype.prob,
        angle: droppedStereotype.angle,
      },
      selected: {
        prob: chosen.cand.prob,
        angle: chosen.cand.angle,
        initialIssueCount: chosen.report.issueCount,
      },
    },
    surgicalPasses,
    final: {
      s1: currentS1,
      s3: currentS3,
    },
    forensicsReport: {
      passed: finalPassed,
      issueCount: finalIssues.length,
      issues: finalIssues,
    },
  };

  if (outDir && jsonPath && mdPath) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2) + "\n", "utf8");
    const mdLines = [
      `# S0 閉環轉譯結果｜${charEntry.displayName} (\`${charEntry.id}\`)`,
      "",
      `- **Verbalized Sampling**：產生 ${candidates.length} 組 ➔ 剔除最高機率刻板項（\`prob=${droppedStereotype.prob}\`）➔ 選用 \`prob=${chosen.cand.prob}\`（${chosen.cand.angle}）`,
      `- **局部手術輪次**：${surgicalPasses.length} 輪（最終診斷：\`${currentReport.passed ? "PASS (0 病灶)" : `FAIL (${currentReport.issueCount} 病灶)`}\`）`,
      "",
      "## S1（方向提案用・極簡事實）",
      "",
      currentS1,
      "",
      "## S3（正文寫作用・現場觀察側寫）",
      "",
      currentS3,
      "",
    ];
    fs.writeFileSync(mdPath, mdLines.join("\n"), "utf8");
  }

  return { ...result, jsonPath, mdPath };
}
