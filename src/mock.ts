import { sanitizeWorldSpec, type WorldSpec } from "./types";

export interface PresetSpecItem {
  prompt: string;
  spec: WorldSpec;
}

export const PRESETS: readonly PresetSpecItem[] = [
  {
    prompt: "怪獣ガジラが街に上陸したら",
    spec: sanitizeWorldSpec({
      world_title: "怪獣ガジラ都心上陸",
      news_headline:
        "都心に怪獣ガジラ出現。熱線と衝撃波をかわし、ビルを砕いて38秒耐え抜け。",
      mutators: ["panic", "fragile_city"],
      threat: {
        archetype: "kaiju",
        attack_type: "heat_beam",
        name: "怪獣ガジラ",
      },
      objective: {
        type: "survive_time",
        target_value: 38,
        description: "38秒生き延びろ",
      },
      palette_variant: "standard",
    }),
  },
  {
    prompt: "街が無重力と氷になったら",
    spec: sanitizeWorldSpec({
      world_title: "無重力・全面凍結都市",
      news_headline:
        "重力が激減し路面が凍結。止まらない氷上を滑り抜き、スクープを8個集めよ。",
      mutators: ["ice_floor", "low_gravity", "rain_of_stuff"],
      threat: {
        archetype: "ufo",
        attack_type: "vortex",
        name: "観測円盤",
      },
      objective: {
        type: "collect_items",
        target_value: 8,
        description: "スクープ8個回収",
      },
      palette_variant: "teal_ink",
    }),
  },
  {
    prompt: "全員が自分を崇拝したら",
    spec: sanitizeWorldSpec({
      world_title: "全市民・熱狂崇拝パニック",
      news_headline:
        "全市民があなたへ殺到。人波を突進で蹴散らし、自らの体当たりで14棟砕け。",
      mutators: ["worship", "magnet", "fragile_city"],
      threat: {
        archetype: "mecha",
        attack_type: "shockwave",
        name: "報道ロボ",
      },
      objective: {
        type: "destroy_blocks",
        target_value: 14,
        description: "自力で14棟砕け",
      },
      palette_variant: "ochre_extra",
    }),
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

export function generateMockSpec(prompt: string): WorldSpec {
  const normalized = prompt.normalize("NFKC").trim();
  const lower = normalized.toLowerCase();

  for (const p of PRESETS) {
    if (normalized === p.prompt) {
      return sanitizeWorldSpec(p.spec);
    }
  }

  if (/(ブラックホール|特異点|重力崩壊|吸い込|竜巻|渦)/.test(lower)) {
    return sanitizeWorldSpec({
      world_title: "都心ブラックホール発生",
      news_headline:
        "街の中心に超重力の渦が出現。強烈な引力と落下物に抗い生き延びよ。",
      mutators: ["low_gravity", "magnet", "rain_of_stuff"],
      threat: { archetype: "black_hole", attack_type: "vortex", name: "重力特異点" },
      objective: {
        type: "survive_time",
        target_value: 36,
        description: "36秒生き延びろ",
      },
      palette_variant: "teal_ink",
    });
  }

  if (/(アリ|蟻|虫|昆虫|蜘蛛|クモ|ハチ|バッタ)/.test(lower)) {
    return sanitizeWorldSpec({
      world_title: "巨大虫大発生・緊急防衛",
      news_headline:
        "地下から巨大虫が大量発生。迫り来る群れを突進で弾き飛ばし生き抜け。",
      mutators: ["chase", "speed_up", "rain_of_stuff"],
      threat: {
        archetype: "insect_queen",
        attack_type: "falling_debris",
        name: "女王大虫",
      },
      objective: {
        type: "survive_time",
        target_value: 36,
        description: "36秒生き延びろ",
      },
      palette_variant: "crimson_paper",
    });
  }

  if (/(ゾンビ|追跡|鬼ごっこ|感染|大群|警察|逃走)/.test(lower)) {
    return sanitizeWorldSpec({
      world_title: "群衆一斉追跡パニック",
      news_headline:
        "街中の群衆が一斉に追跡開始。囲まれる前に突進で突破し避難先へ走れ。",
      mutators: ["chase", "speed_up", "fragile_city"],
      threat: { archetype: "none", attack_type: "none", name: "" },
      objective: {
        type: "reach_goal",
        target_value: 34,
        description: "避難先へ駆け込め",
      },
      palette_variant: "crimson_paper",
    });
  }

  if (/(停電|暗闇|夜|真っ暗|ホラー|闇|霧)/.test(lower)) {
    return sanitizeWorldSpec({
      world_title: "大停電・暗闇の街",
      news_headline:
        "市内全域で大停電。狭い視界で追跡者を退けながら避難地点を目指せ。",
      mutators: ["dark", "chase"],
      threat: { archetype: "mecha", attack_type: "shockwave", name: "警備ロボ" },
      objective: {
        type: "reach_goal",
        target_value: 36,
        description: "暗闇を抜け避難へ",
      },
      palette_variant: "standard",
    });
  }

  if (/(あべこべ|逆|反転|酔|めまい|混乱|パニック)/.test(lower)) {
    return sanitizeWorldSpec({
      world_title: "方向感覚あべこべ騒動",
      news_headline:
        "謎のめまい波で時おり左右が反転。混乱を乗り越えて建物を砕き進め。",
      mutators: ["reverse_controls", "fragile_city", "panic"],
      threat: { archetype: "ufo", attack_type: "falling_debris", name: "怪円盤" },
      objective: {
        type: "destroy_blocks",
        target_value: 12,
        description: "自力で12棟砕け",
      },
      palette_variant: "ochre_extra",
    });
  }

  if (/(巨人|巨大化|でかく|ビッグ|大きく|怪力)/.test(lower)) {
    return sanitizeWorldSpec({
      world_title: "突如・自機巨大化事件",
      news_headline:
        "体が突如巨大化。圧倒的な体当たりで街の建物を次々と連鎖崩壊させよ。",
      mutators: ["giant_player", "fragile_city", "panic"],
      threat: { archetype: "mecha", attack_type: "heat_beam", name: "迎撃メカ" },
      objective: {
        type: "destroy_blocks",
        target_value: 16,
        description: "巨大突進で16棟砕け",
      },
      palette_variant: "crimson_paper",
    });
  }

  if (/(氷|無重力|ツルツル|つるつる|スケート|滑|宇宙|ふわふわ)/.test(lower)) {
    return sanitizeWorldSpec(PRESETS[1].spec);
  }

  if (/(崇拝|アイドル|モテ|神|ファン|人気)/.test(lower)) {
    return sanitizeWorldSpec(PRESETS[2].spec);
  }

  if (/(隕石|メテオ|雨|嵐|台風|爆弾|火の雨|空から)/.test(lower)) {
    return sanitizeWorldSpec({
      world_title: "空から大降下・緊急避難",
      news_headline:
        "空から無数の落下物が降り注ぐ異常気象。予兆を見極めスクープを集めよ。",
      mutators: ["rain_of_stuff", "speed_up", "panic"],
      threat: { archetype: "ufo", attack_type: "falling_debris", name: "落下源" },
      objective: {
        type: "collect_items",
        target_value: 8,
        description: "スクープ8個回収",
      },
      palette_variant: "crimson_paper",
    });
  }

  if (/(磁石|くっつ|引き寄|マグネット|密集)/.test(lower)) {
    return sanitizeWorldSpec({
      world_title: "超磁力・全市民吸着",
      news_headline:
        "謎の磁力で周囲の市民が次々吸着。突進で一気に吹き飛ばして突破せよ。",
      mutators: ["magnet", "worship", "low_gravity"],
      threat: { archetype: "mecha", attack_type: "vortex", name: "磁力ロボ" },
      objective: {
        type: "collect_items",
        target_value: 8,
        description: "スクープ8個回収",
      },
      palette_variant: "teal_ink",
    });
  }

  if (/(倍速|高速|スピード|急|ジェット|ターボ)/.test(lower)) {
    return sanitizeWorldSpec({
      world_title: "全市倍速・超特急パニック",
      news_headline:
        "街全体の時間が加速。高速の衝撃波をかわしつつ避難地点へ駆け込め。",
      mutators: ["speed_up", "ice_floor", "panic"],
      threat: { archetype: "mecha", attack_type: "shockwave", name: "高速ロボ" },
      objective: {
        type: "reach_goal",
        target_value: 32,
        description: "高速街で避難へ",
      },
      palette_variant: "ochre_extra",
    });
  }

  if (/(怪獣|ゴジラ|ガジラ|恐竜|ドラゴン|ロボ|メカ)/.test(lower)) {
    const isMecha = /(ロボ|メカ)/.test(lower);
    return sanitizeWorldSpec({
      world_title: isMecha ? "巨大ロボ暴走事案" : "怪獣ガジラ都心上陸",
      news_headline: `「${normalized.slice(0, 22)}」が発生。予兆を見極めて突進で突破せよ。`,
      mutators: isMecha ? ["fragile_city", "speed_up"] : ["panic", "fragile_city"],
      threat: {
        archetype: isMecha ? "mecha" : "kaiju",
        attack_type: isMecha ? "shockwave" : "heat_beam",
        name: isMecha ? "暴走メカ" : "怪獣ガジラ",
      },
      objective: {
        type: "survive_time",
        target_value: 38,
        description: "38秒生き延びろ",
      },
      palette_variant: "crimson_paper",
    });
  }

  // Diverse deterministic fallback pool (10 distinct rule combinations)
  const h = hashString(normalized || "moshimo");
  const pool: Omit<WorldSpec, "world_title" | "news_headline">[] = [
    {
      mutators: ["giant_player", "fragile_city"],
      threat: { archetype: "mecha", attack_type: "shockwave", name: "警備メカ" },
      objective: { type: "destroy_blocks", target_value: 14, description: "自力で14棟砕け" },
      palette_variant: "crimson_paper",
    },
    {
      mutators: ["ice_floor", "reverse_controls"],
      threat: { archetype: "ufo", attack_type: "falling_debris", name: "観測円盤" },
      objective: { type: "collect_items", target_value: 7, description: "スクープ7個回収" },
      palette_variant: "teal_ink",
    },
    {
      mutators: ["dark", "chase", "speed_up"],
      threat: { archetype: "insect_queen", attack_type: "shockwave", name: "闇の主" },
      objective: { type: "reach_goal", target_value: 35, description: "暗闇を抜け避難へ" },
      palette_variant: "standard",
    },
    {
      mutators: ["low_gravity", "magnet", "worship"],
      threat: { archetype: "black_hole", attack_type: "vortex", name: "重力渦" },
      objective: { type: "survive_time", target_value: 36, description: "36秒生き延びろ" },
      palette_variant: "ochre_extra",
    },
    {
      mutators: ["rain_of_stuff", "fragile_city", "speed_up"],
      threat: { archetype: "kaiju", attack_type: "heat_beam", name: "異変怪獣" },
      objective: { type: "destroy_blocks", target_value: 12, description: "自力で12棟砕け" },
      palette_variant: "crimson_paper",
    },
    {
      mutators: ["chase", "low_gravity"],
      threat: { archetype: "none", attack_type: "none", name: "" },
      objective: { type: "collect_items", target_value: 8, description: "スクープ8個回収" },
      palette_variant: "teal_ink",
    },
    {
      mutators: ["giant_player", "worship", "speed_up"],
      threat: { archetype: "ufo", attack_type: "heat_beam", name: "追跡円盤" },
      objective: { type: "destroy_blocks", target_value: 16, description: "自力で16棟砕け" },
      palette_variant: "ochre_extra",
    },
    {
      mutators: ["ice_floor", "magnet", "rain_of_stuff"],
      threat: { archetype: "black_hole", attack_type: "vortex", name: "異常重力" },
      objective: { type: "reach_goal", target_value: 36, description: "避難先へ駆け込め" },
      palette_variant: "teal_ink",
    },
    {
      mutators: ["dark", "reverse_controls", "panic"],
      threat: { archetype: "mecha", attack_type: "heat_beam", name: "巡回ロボ" },
      objective: { type: "survive_time", target_value: 34, description: "34秒生き延びろ" },
      palette_variant: "standard",
    },
    {
      mutators: ["fragile_city", "chase", "rain_of_stuff"],
      threat: { archetype: "insect_queen", attack_type: "falling_debris", name: "大群の王" },
      objective: { type: "survive_time", target_value: 38, description: "38秒生き延びろ" },
      palette_variant: "crimson_paper",
    },
  ];

  const picked = pool[h % pool.length];
  const short = normalized.slice(0, 14) || "不思議な街";
  return sanitizeWorldSpec({
    ...picked,
    world_title: `号外・${short}`,
    news_headline: `市内全域で「${normalized.slice(0, 26)}」が発生。突進で突破せよ。`,
  });
}
