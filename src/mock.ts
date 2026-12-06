import { sanitizeWorldConfig, type WhatIfWorldConfig } from "./types";

export interface PresetItem {
  label: string;
  tag: string;
  prompt: string;
  config: WhatIfWorldConfig;
}

export const PRESETS: readonly PresetItem[] = [
  {
    label: "巨大怪獣ガジラが街に上陸したら",
    tag: "怪獣襲来",
    prompt: "巨大怪獣ガジラが街に上陸したら",
    config: {
      world_title: "怪獣ガジラ上陸戦線",
      news_headline:
        "【緊急速報】体長120m級の巨大怪獣ガジラが都心に上陸！熱線放射の兆候あり、直ちに避難してください！",
      physics: {
        friction: 0.86,
        bounciness: 0.35,
        speed_multiplier: 1.15,
      },
      npc_behavior: {
        ai_state: "panic_flee",
        speed_multiplier: 1.5,
        scale_multiplier: 1.0,
        visual: "citizen",
        count: 25,
        color_hex: "#fde047",
      },
      giant_entity: {
        spawn: true,
        archetype: "kaiju",
        color_hex: "#22c55e",
        attack_type: "heat_beam",
        scale: 2.8,
        count: 1,
      },
      environment: {
        weather: "fire_ash",
        camera_shake: true,
        bg_tint_hex: "#3b1714",
      },
      objective: {
        type: "survive_time",
        target_value: 20,
        description: "ガジラの熱線を避けて20秒間生き延びろ！",
      },
    },
  },
  {
    label: "街全体が無重力＆つるつるの氷になったら",
    tag: "超物理",
    prompt: "街全体が無重力＆つるつるの氷になったら",
    config: {
      world_title: "無重力アイススケート都市",
      news_headline:
        "【特報】市内全域で重力が消失し路面が全面凍結！市民がピンボールのように跳ね回っています！",
      physics: {
        friction: 0.985,
        bounciness: 0.95,
        speed_multiplier: 1.35,
      },
      npc_behavior: {
        ai_state: "chaos_bounce",
        speed_multiplier: 1.8,
        scale_multiplier: 1.1,
        visual: "citizen",
        count: 25,
        color_hex: "#fde047",
      },
      giant_entity: {
        spawn: false,
        archetype: "none",
        color_hex: "#38bdf8",
        attack_type: "none",
        scale: 1.0,
        count: 0,
      },
      environment: {
        weather: "zero_g",
        camera_shake: false,
        bg_tint_hex: "#0c2d48",
      },
      objective: {
        type: "collect_items",
        target_value: 8,
        description: "氷の無重力空間でエネルギーコアを8個回収せよ！",
      },
    },
  },
  {
    label: "街の全員がプレイヤーを熱狂的に崇拝したら",
    tag: "カオス",
    prompt: "街の全員がプレイヤーを熱狂的に崇拝したら",
    config: {
      world_title: "全市民・熱狂崇拝フェスティバル",
      news_headline:
        "【号外】全市民が突如ひとりの人物を神と認定！熱狂的な人波をかき分け脱出ポイントへ急げ！",
      physics: {
        friction: 0.84,
        bounciness: 0.55,
        speed_multiplier: 1.25,
      },
      npc_behavior: {
        ai_state: "worship",
        speed_multiplier: 1.65,
        scale_multiplier: 1.25,
        visual: "citizen",
        count: 35,
        color_hex: "#f472b6",
      },
      giant_entity: {
        spawn: true,
        archetype: "ufo",
        color_hex: "#a855f7",
        attack_type: "abduction",
        scale: 2.2,
        count: 1,
      },
      environment: {
        weather: "alien_sky",
        camera_shake: false,
        bg_tint_hex: "#25143f",
      },
      objective: {
        type: "reach_goal",
        target_value: 20,
        description: "20秒以内に光る脱出ビーコンへ駆け込め！",
      },
    },
  },
];

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function generateMockWorld(prompt: string): WhatIfWorldConfig {
  const normalized = prompt.normalize("NFKC").trim();
  const lower = normalized.toLowerCase();
  const isSwarm = /(大量|大群|無数|群れ|うじゃ|いっぱい|埋め尽く|何十|何百)/.test(lower);

  for (const preset of PRESETS) {
    if (normalized === preset.prompt) {
      return sanitizeWorldConfig(preset.config);
    }
  }

  if (/(ブラックホール|特異点|重力崩壊|吸い込|竜巻|渦|ホワイトホール)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `事象の地平面：${normalized.slice(0, 12)}`,
      news_headline: `【緊急警報】都心にブラックホールが発生！建物も市民もすべてが中心へ吸い込まれています！`,
      physics: { friction: 0.92, bounciness: 0.35, speed_multiplier: 1.3 },
      npc_behavior: {
        ai_state: "panic_flee",
        speed_multiplier: 1.4,
        scale_multiplier: 1.0,
        visual: "citizen",
        count: 35,
        color_hex: "#fde047",
      },
      giant_entity: {
        spawn: true,
        archetype: "black_hole",
        color_hex: "#a855f7",
        attack_type: "abduction",
        scale: 2.4,
        count: isSwarm ? 2 : 1,
      },
      environment: { weather: "alien_sky", camera_shake: true, bg_tint_hex: "#130b24" },
      objective: {
        type: "survive_time",
        target_value: 20,
        description: "すべてを飲み込む重力に抗い20秒間生き延びろ！",
      },
    });
  }

  if (/(アリ|蟻|虫|昆虫|蜘蛛|クモ|ハチ|蜂|カブト|ゴキ|バッタ)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `巨大虫襲来：${normalized.slice(0, 12)}`,
      news_headline: `【緊急警報】都心に巨大生物の大群が出現！地球守り隊が出動要請中、包囲網を突破せよ！`,
      physics: { friction: 0.85, bounciness: 0.3, speed_multiplier: 1.3 },
      npc_behavior: {
        ai_state: "chase_player",
        speed_multiplier: 1.15,
        scale_multiplier: 1.65,
        visual: "insect",
        count: isSwarm ? 55 : 42,
        color_hex: "#27272a",
      },
      giant_entity: {
        spawn: true,
        archetype: "insect",
        color_hex: "#991b1b",
        attack_type: "projectile_rain",
        scale: 1.9,
        count: isSwarm ? 3 : 2,
      },
      environment: { weather: "fire_ash", camera_shake: true, bg_tint_hex: "#2b1914" },
      objective: {
        type: "survive_time",
        target_value: 20,
        description: "押し寄せる巨大虫の大群から20秒間生き延びろ！",
      },
    });
  }

  if (/(怪獣|ゴジラ|ガジラ|恐竜|ドラゴン|カイジュウ|火|炎)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `怪獣パニック：${normalized.slice(0, 14)}`,
      news_headline: `【緊急速報】「${normalized}」が発生！巨大怪獣の進撃により都心が大混乱に陥っています！`,
      physics: { friction: 0.85, bounciness: 0.35, speed_multiplier: 1.15 },
      npc_behavior: {
        ai_state: "panic_flee",
        speed_multiplier: 1.55,
        scale_multiplier: 1.0,
        visual: "citizen",
        count: 25,
        color_hex: "#fde047",
      },
      giant_entity: {
        spawn: true,
        archetype: "kaiju",
        color_hex: "#16a34a",
        attack_type: "heat_beam",
        scale: isSwarm ? 2.1 : 2.9,
        count: isSwarm ? 3 : 1,
      },
      environment: { weather: "fire_ash", camera_shake: true, bg_tint_hex: "#3b1714" },
      objective: {
        type: "survive_time",
        target_value: 20,
        description: "巨大怪獣の猛攻を20秒間しのぎ切れ！",
      },
    });
  }

  if (/(ロボ|メカ|機械|ai|ガンダム|兵器|ドローン)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `超機動メカ都市：${normalized.slice(0, 12)}`,
      news_headline: `【速報】「${normalized}」に伴い謎のメカ軍団が起動！広域衝撃波に警戒してください！`,
      physics: { friction: 0.84, bounciness: 0.45, speed_multiplier: 1.2 },
      npc_behavior: {
        ai_state: isSwarm ? "chase_player" : "panic_flee",
        speed_multiplier: isSwarm ? 1.15 : 1.4,
        scale_multiplier: isSwarm ? 1.3 : 0.95,
        visual: isSwarm ? "robot" : "citizen",
        count: isSwarm ? 48 : 25,
        color_hex: "#94a3b8",
      },
      giant_entity: {
        spawn: true,
        archetype: "mecha",
        color_hex: "#3b82f6",
        attack_type: "shockwave",
        scale: isSwarm ? 2.0 : 2.7,
        count: isSwarm ? 2 : 1,
      },
      environment: { weather: "heavy_rain", camera_shake: true, bg_tint_hex: "#172554" },
      objective: {
        type: "survive_time",
        target_value: 22,
        description: "巨大メカの衝撃波をかわして22秒間生き残れ！",
      },
    });
  }

  if (/(ufo|宇宙人|エイリアン|侵略|異星|円盤)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `未知との遭遇：${normalized.slice(0, 12)}`,
      news_headline: `【号外】「${normalized}」が現実化！上空にUFO艦隊が飛来し吸い込みビームを展開中！`,
      physics: { friction: 0.92, bounciness: 0.5, speed_multiplier: 1.2 },
      npc_behavior: {
        ai_state: isSwarm ? "chase_player" : "panic_flee",
        speed_multiplier: isSwarm ? 1.2 : 1.5,
        scale_multiplier: isSwarm ? 1.35 : 0.9,
        visual: isSwarm ? "ufo_mini" : "citizen",
        count: isSwarm ? 45 : 25,
        color_hex: "#c084fc",
      },
      giant_entity: {
        spawn: true,
        archetype: "ufo",
        color_hex: "#c084fc",
        attack_type: "abduction",
        scale: isSwarm ? 1.9 : 2.6,
        count: isSwarm ? 3 : 1,
      },
      environment: { weather: "alien_sky", camera_shake: false, bg_tint_hex: "#2e1065" },
      objective: {
        type: "collect_items",
        target_value: 7,
        description: "吸い込みを避けながらコアを7個回収せよ！",
      },
    });
  }

  if (/(隕石|メテオ|滅亡|爆弾|流星|小惑星)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `メテオフォール：${normalized.slice(0, 12)}`,
      news_headline: `【警報】「${normalized}」により空から灼熱の隕石群が降り注いでいます！`,
      physics: { friction: 0.86, bounciness: 0.4, speed_multiplier: 1.3 },
      npc_behavior: {
        ai_state: "panic_flee",
        speed_multiplier: 1.8,
        scale_multiplier: 1.0,
        visual: "citizen",
        count: 25,
        color_hex: "#fde047",
      },
      giant_entity: {
        spawn: true,
        archetype: "meteor",
        color_hex: "#f97316",
        attack_type: "projectile_rain",
        scale: 2.2,
        count: isSwarm ? 3 : 1,
      },
      environment: { weather: "fire_ash", camera_shake: true, bg_tint_hex: "#431407" },
      objective: {
        type: "survive_time",
        target_value: 18,
        description: "降り注ぐ隕石雨を18秒間避け続けろ！",
      },
    });
  }

  if (/(プリン|スライム|ゼリー|もち|餅)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `ぷるぷる大暴走：${normalized.slice(0, 12)}`,
      news_headline: `【特報】「${normalized}」で街中がぷるぷるに！弾力あふれる大群が跳ね回っています！`,
      physics: { friction: 0.94, bounciness: 0.9, speed_multiplier: 1.15 },
      npc_behavior: {
        ai_state: "chaos_bounce",
        speed_multiplier: 1.4,
        scale_multiplier: 1.5,
        visual: "slime",
        count: isSwarm ? 50 : 32,
        color_hex: "#facc15",
      },
      giant_entity: {
        spawn: false,
        archetype: "none",
        color_hex: "#facc15",
        attack_type: "none",
        scale: 1.0,
        count: 0,
      },
      environment: { weather: "clear", camera_shake: false, bg_tint_hex: "#422006" },
      objective: {
        type: "collect_items",
        target_value: 8,
        description: "弾む大群をかき分けコアを8個回収せよ！",
      },
    });
  }

  if (/(無重力|氷|ツルツル|つるつる|スケート|滑|宇宙|ふわふわ|バウンド|スーパーボール)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `超物理世界：${normalized.slice(0, 14)}`,
      news_headline: `【特報】「${normalized}」の影響で街の摩擦と重力が異常値を記録！衝突に注意！`,
      physics: { friction: 0.985, bounciness: 0.96, speed_multiplier: 1.35 },
      npc_behavior: {
        ai_state: "chaos_bounce",
        speed_multiplier: 1.9,
        scale_multiplier: 1.1,
        visual: "citizen",
        count: isSwarm ? 45 : 25,
        color_hex: "#38bdf8",
      },
      giant_entity: {
        spawn: false,
        archetype: "none",
        color_hex: "#38bdf8",
        attack_type: "none",
        scale: 1.0,
        count: 0,
      },
      environment: { weather: "zero_g", camera_shake: false, bg_tint_hex: "#082f49" },
      objective: {
        type: "collect_items",
        target_value: 8,
        description: "予測不能な跳ね返りを制してコアを8個集めろ！",
      },
    });
  }

  if (/(崇拝|神|アイドル|モテ|ファン|人気|大スター)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `熱狂シティ：${normalized.slice(0, 14)}`,
      news_headline: `【速報】「${normalized}」により全市民が熱狂状態！歓声の渦が街を埋め尽くしています！`,
      physics: { friction: 0.85, bounciness: 0.5, speed_multiplier: 1.2 },
      npc_behavior: {
        ai_state: "worship",
        speed_multiplier: 1.6,
        scale_multiplier: 1.2,
        visual: "citizen",
        count: isSwarm ? 50 : 32,
        color_hex: "#f472b6",
      },
      giant_entity: {
        spawn: false,
        archetype: "none",
        color_hex: "#ec4899",
        attack_type: "none",
        scale: 1.0,
        count: 0,
      },
      environment: { weather: "clear", camera_shake: false, bg_tint_hex: "#3b0764" },
      objective: {
        type: "reach_goal",
        target_value: 18,
        description: "熱狂的なファンを振り切り18秒以内にゴールへ！",
      },
    });
  }

  if (/(ゾンビ|鬼ごっこ|追いかけ|追跡|感染|ホラー|逃げ)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `追跡サバイバル：${normalized.slice(0, 12)}`,
      news_headline: `【緊急】「${normalized}」が発生！ゾンビ化した大群が一斉にあなたを追跡中！`,
      physics: { friction: 0.84, bounciness: 0.3, speed_multiplier: 1.25 },
      npc_behavior: {
        ai_state: "chase_player",
        speed_multiplier: 1.15,
        scale_multiplier: 1.2,
        visual: "zombie",
        count: isSwarm ? 55 : 38,
        color_hex: "#84cc16",
      },
      giant_entity: {
        spawn: false,
        archetype: "none",
        color_hex: "#84cc16",
        attack_type: "none",
        scale: 1.0,
        count: 0,
      },
      environment: { weather: "heavy_rain", camera_shake: false, bg_tint_hex: "#14261c" },
      objective: {
        type: "survive_time",
        target_value: 20,
        description: "迫り来る大群から20秒間逃げ切れ！",
      },
    });
  }

  if (/(巨人|巨大|進撃|ビッグ|でかい)/.test(lower)) {
    return sanitizeWorldConfig({
      world_title: `巨人襲来：${normalized.slice(0, 14)}`,
      news_headline: `【速報】「${normalized}」により超大型の巨人が街を闊歩！地響きが止まりません！`,
      physics: { friction: 0.85, bounciness: 0.4, speed_multiplier: 1.2 },
      npc_behavior: {
        ai_state: "panic_flee",
        speed_multiplier: 1.4,
        scale_multiplier: 1.5,
        visual: "citizen",
        count: 25,
        color_hex: "#fde047",
      },
      giant_entity: {
        spawn: true,
        archetype: "giant_human",
        color_hex: "#fb7185",
        attack_type: "shockwave",
        scale: isSwarm ? 2.2 : 3.1,
        count: isSwarm ? 3 : 1,
      },
      environment: { weather: "fire_ash", camera_shake: true, bg_tint_hex: "#331c24" },
      objective: {
        type: "reach_goal",
        target_value: 22,
        description: "巨人の足音と衝撃波を避けて脱出地点へ！",
      },
    });
  }

  const h = hashString(normalized || "moshimo");
  const aiStates = ["panic_flee", "worship", "chaos_bounce", "chase_player", "normal"] as const;
  const archetypes = ["kaiju", "mecha", "ufo", "meteor", "giant_human", "insect"] as const;
  const attacks = ["heat_beam", "shockwave", "projectile_rain", "abduction"] as const;
  const weathers = ["clear", "fire_ash", "heavy_rain", "alien_sky", "zero_g"] as const;
  const objectives = ["survive_time", "collect_items", "reach_goal"] as const;
  const tints = ["#1e293b", "#2e1065", "#164e63", "#3f1d2e", "#1e3a2f"];
  const giantColors = ["#f43f5e", "#22c55e", "#38bdf8", "#f59e0b", "#a855f7"];

  const objType = objectives[h % objectives.length];
  const spawnGiant = h % 3 !== 0;
  const targetVal = objType === "collect_items" ? 6 + (h % 5) : 18 + (h % 8);
  const shortLabel = normalized.slice(0, 18) || "謎の世界";

  const formattedWhatIf = /^(もしも|もし)/.test(normalized)
    ? normalized
    : `もしも${normalized}`;

  return sanitizeWorldConfig({
    world_title: `もしも「${shortLabel}」の世界`,
    news_headline: `【緊急速報】突如「${formattedWhatIf}」が現実化！市内全域で前代未聞の事態が進行中！`,
    physics: {
      friction: 0.8 + ((h >> 3) % 18) * 0.01,
      bounciness: 0.25 + ((h >> 6) % 7) * 0.1,
      speed_multiplier: 0.95 + ((h >> 9) % 8) * 0.1,
    },
    npc_behavior: {
      ai_state: aiStates[(h >> 2) % aiStates.length],
      speed_multiplier: 0.9 + ((h >> 5) % 10) * 0.12,
      scale_multiplier: 0.8 + ((h >> 7) % 10) * 0.12,
      visual: "citizen",
      count: isSwarm ? 48 : 25,
      color_hex: "#fde047",
    },
    giant_entity: {
      spawn: spawnGiant,
      archetype: spawnGiant ? archetypes[(h >> 4) % archetypes.length] : "none",
      color_hex: giantColors[h % giantColors.length],
      attack_type: spawnGiant ? attacks[(h >> 8) % attacks.length] : "none",
      scale: 2.0 + ((h >> 10) % 12) * 0.12,
      count: spawnGiant ? (isSwarm ? 3 : 1) : 0,
    },
    environment: {
      weather: weathers[(h >> 1) % weathers.length],
      camera_shake: spawnGiant && h % 2 === 0,
      bg_tint_hex: tints[h % tints.length],
    },
    objective: {
      type: objType,
      target_value: targetVal,
      description:
        objType === "survive_time"
          ? `${targetVal}秒間この異変を生き延びろ！`
          : objType === "collect_items"
            ? `エネルギーコアを${targetVal}個回収せよ！`
            : `${targetVal}秒以内に脱出ビーコンへ到達せよ！`,
    },
  });
}
