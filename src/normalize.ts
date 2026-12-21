import type { NormalizedJob, RemoteScope, RoleCategory } from "./types.js";

const CURRENCY_TO_EUR: Record<string, number> = {
  EUR: 1.0,
  USD: 0.92,
  GBP: 1.17,
  CHF: 1.06,
  CAD: 0.67,
  AUD: 0.60,
  PLN: 0.23,
  SEK: 0.088,
};

const EU_COUNTRIES = [
  "portugal", "spain", "france", "germany", "deutschland", "netherlands", "holland",
  "belgium", "italy", "ireland", "austria", "switzerland", "poland", "czech",
  "czechia", "sweden", "denmark", "finland", "norway", "estonia", "latvia",
  "lithuania", "romania", "bulgaria", "hungary", "greece", "croatia", "slovenia",
  "slovakia", "luxembourg", "malta", "cyprus", "uk", "united kingdom", "britain",
  "england", "scotland", "berlin", "munich", "amsterdam", "paris", "madrid",
  "barcelona", "lisbon", "porto", "dublin", "london", "warsaw", "krakow", "prague",
  "stockholm", "zurich", "vienna", "milan", "brussels", "helsinki", "copenhagen",
];

const EU_WIDE_PATTERNS = [
  /\beu\b/i,
  /\beurope\b/i,
  /\beuropean\b/i,
  /\beea\b/i,
  /\bcet\b/i,
  /\bcest\b/i,
  /\butc\s*[+-]?\s*[012]\b/i,
];

const EMEA_PATTERNS = [
  /\bemea\b/i,
  /\beurope\s*[,/&-]\s*uk\b/i,
  /\buk\s*[,/&-]\s*eu/i,
];

const WORLDWIDE_PATTERNS = [
  /\bworldwide\b/i,
  /\banywhere\b/i,
  /\bglobal\b/i,
  /\bremote\s*-\s*global\b/i,
  /\ball\s+locations\b/i,
];

const US_ONLY_PATTERNS = [
  /\busa?\s+only\b/i,
  /\bunited\s+states\s+only\b/i,
  /\bus\s+remote\b/i,
  /\bremote\s*[-,(]?\s*(us|usa|united\s+states)\b/i,
  /\bnorth\s+america\s+only\b/i,
  /\bamericas\s+only\b/i,
  /\bcanada\s+only\b/i,
  /\blatam\s+only\b/i,
  /\bapac\s+only\b/i,
  /\b(san\s+francisco|new\s+york|seattle|austin|boston|chicago|los\s+angeles|denver|atlanta|miami|dallas|washington,?\s*d\.?c\.?)\b/i,
];

const SKILL_PATTERNS: [string, RegExp][] = [
  ["TypeScript", /\btypescript\b/i],
  ["JavaScript", /\bjavascript\b|\bjs\b/i],
  ["Python", /\bpython\b/i],
  ["Go", /\bgolang\b|\bgo\s+(developer|engineer|backend|lang)\b/i],
  ["Rust", /\brust\b/i],
  ["Java", /\bjava\b(?!script)/i],
  ["Kotlin", /\bkotlin\b/i],
  ["C#", /\bc#|\.net\b|\bdotnet\b/i],
  ["C++", /\bc\+\+/i],
  ["Ruby", /\bruby\b|\brails\b/i],
  ["PHP", /\bphp\b|\blaravel\b|\bsymfony\b/i],
  ["React", /\breact(?:\.js|js)?\b/i],
  ["Next.js", /\bnext\.?js\b/i],
  ["Vue", /\bvue(?:\.js|js)?\b/i],
  ["Angular", /\bangular\b/i],
  ["Node.js", /\bnode\.?js\b/i],
  ["GraphQL", /\bgraphql\b/i],
  ["PostgreSQL", /\bpostgres(?:ql)?\b/i],
  ["MySQL", /\bmysql\b/i],
  ["MongoDB", /\bmongodb\b/i],
  ["Redis", /\bredis\b/i],
  ["Kubernetes", /\bkubernetes\b|\bk8s\b/i],
  ["Docker", /\bdocker\b/i],
  ["Terraform", /\bterraform\b/i],
  ["AWS", /\baws\b|amazon\s+web\s+services/i],
  ["GCP", /\bgcp\b|google\s+cloud/i],
  ["Azure", /\bazure\b/i],
  ["AI/ML", /\b(machine\s+learning|artificial\s+intelligence|ai\s+engineer|ml\s+engineer|deep\s+learning)\b/i],
  ["LLM", /\b(llm|llms|generative\s+ai|genai|rag|mcp|langchain|openai|anthropic)\b/i],
  ["PyTorch", /\bpytorch\b/i],
  ["Kafka", /\bkafka\b/i],
  ["Spark", /\bspark\b|\bdatabricks\b/i],
  ["dbt", /\bdbt\b/i],
  ["SQL", /\bsql\b/i],
  ["Linux", /\blinux\b/i],
  ["iOS", /\bios\b|\bswift\b/i],
  ["Android", /\bandroid\b/i],
  ["Flutter", /\bflutter\b/i],
  ["React Native", /\breact\s+native\b/i],
  ["Security", /\b(appsec|infosec|cybersecurity|devsecops|penetration\s+testing)\b/i],
];

export function stripHtmlToSnippet(htmlOrText: string | null | undefined, maxLen = 360): string {
  if (!htmlOrText) return "";
  const stripped = htmlOrText
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();

  if (stripped.length <= maxLen) return stripped;
  return stripped.slice(0, maxLen - 1).trimEnd() + "…";
}

export function classifyEuRemote(
  locationRaw: string,
  extraText = "",
  explicitRemoteFlag?: boolean
): { isEuEligible: boolean; remoteScope: RemoteScope } {
  const loc = (locationRaw || "").trim();
  const locLower = loc.toLowerCase();
  const combined = `${loc} ${extraText}`.toLowerCase();

  const mentionsEuWide = EU_WIDE_PATTERNS.some((p) => p.test(loc));
  const mentionsEmea = EMEA_PATTERNS.some((p) => p.test(loc));
  const mentionsWorldwide = WORLDWIDE_PATTERNS.some((p) => p.test(loc));
  const mentionsEuCountry = EU_COUNTRIES.some((c) => new RegExp(`\\b${c}\\b`, "i").test(locLower));
  const mentionsUsOnly = US_ONLY_PATTERNS.some((p) => p.test(loc));

  const looksRemote =
    explicitRemoteFlag === true ||
    /\bremote\b/i.test(loc) ||
    mentionsWorldwide ||
    /\bremote\b/i.test(extraText.slice(0, 300));

  // Explicit EU/EMEA/Worldwide overrides generic US city mention if both appear (e.g. "Remote - US, EU")
  if (mentionsEuWide) {
    return { isEuEligible: looksRemote || true, remoteScope: "eu" };
  }
  if (mentionsEmea) {
    return { isEuEligible: looksRemote || true, remoteScope: "emea" };
  }
  if (mentionsWorldwide && !mentionsUsOnly) {
    return { isEuEligible: true, remoteScope: "worldwide" };
  }
  if (mentionsEuCountry && looksRemote) {
    return { isEuEligible: true, remoteScope: "country_eu" };
  }
  if (mentionsUsOnly) {
    return { isEuEligible: false, remoteScope: "other" };
  }
  if (explicitRemoteFlag === true && (!loc || /^remote$/i.test(loc))) {
    return { isEuEligible: true, remoteScope: "worldwide" };
  }
  if (mentionsEuCountry && /\bhybrid\b/i.test(combined) === false && explicitRemoteFlag) {
    return { isEuEligible: true, remoteScope: "country_eu" };
  }

  return { isEuEligible: false, remoteScope: "other" };
}

export function parseSalaryEur(raw: string | null | undefined): {
  salaryRaw: string | null;
  salaryCurrency: string | null;
  minSalaryEur: number | null;
  maxSalaryEur: number | null;
} {
  if (!raw || !raw.trim()) {
    return { salaryRaw: null, salaryCurrency: null, minSalaryEur: null, maxSalaryEur: null };
  }
  const text = raw.trim();

  let currency: string | null = null;
  if (/€|\bEUR\b/i.test(text)) currency = "EUR";
  else if (/£|\bGBP\b/i.test(text)) currency = "GBP";
  else if (/\bCHF\b/i.test(text)) currency = "CHF";
  else if (/\$|\bUSD\b/i.test(text)) currency = "USD";
  else if (/\bCAD\b/i.test(text)) currency = "CAD";
  else if (/\bAUD\b/i.test(text)) currency = "AUD";
  else if (/\bPLN\b/i.test(text)) currency = "PLN";
  else if (/\bSEK\b/i.test(text)) currency = "SEK";

  const isHourly = /\/(?:hr|hour)|\bper\s+hour\b|\bhourly\b/i.test(text);
  const isMonthly = /\/(?:mo|month)|\bper\s+month\b|\bmonthly\b/i.test(text);

  // Extract numbers like 80,000 or 80k or 120.000
  const matches = [...text.matchAll(/(\d{1,3}(?:[.,]\d{3})+|\d+(?:\.\d+)?)\s*([kK])?/g)];
  const values: number[] = [];

  for (const m of matches) {
    let numStr = m[1];
    const hasK = Boolean(m[2]);
    // Normalize thousand separators vs decimals
    if (/^\d{1,3}(?:\.\d{3})+$/.test(numStr)) {
      numStr = numStr.replace(/\./g, "");
    } else {
      numStr = numStr.replace(/,/g, "");
    }
    let val = Number.parseFloat(numStr);
    if (!Number.isFinite(val)) continue;
    if (hasK) val *= 1000;
    if (isHourly && val > 10 && val < 500) val *= 2000;
    else if (isMonthly && val >= 1000 && val < 30000) val *= 12;

    // Filter out implausible annual salary numbers (e.g. "2026" year or "40" hours)
    if (val >= 15000 && val <= 900000) {
      values.push(val);
    }
  }

  if (values.length === 0) {
    return { salaryRaw: text, salaryCurrency: currency, minSalaryEur: null, maxSalaryEur: null };
  }

  const rate = CURRENCY_TO_EUR[currency ?? "EUR"] ?? 1.0;
  const sorted = values.sort((a, b) => a - b);
  const minSalaryEur = Math.round((sorted[0] * rate) / 100) * 100;
  const maxSalaryEur = Math.round((sorted[sorted.length - 1] * rate) / 100) * 100;

  return {
    salaryRaw: text,
    salaryCurrency: currency ?? "EUR",
    minSalaryEur,
    maxSalaryEur,
  };
}

export function extractSkills(text: string, existingTags: string[] = []): string[] {
  const found = new Set<string>();
  const combined = `${text} ${existingTags.join(" ")}`;

  for (const [label, regex] of SKILL_PATTERNS) {
    if (regex.test(combined)) {
      found.add(label);
    }
  }

  // Also preserve concise technical tags that look like skills
  for (const tag of existingTags) {
    const clean = tag.trim();
    if (clean.length >= 2 && clean.length <= 24 && !/remote|full[- ]?time|europe|eu|senior|junior|mid/i.test(clean)) {
      // Only add if not already covered case-insensitively
      const exists = [...found].some((f) => f.toLowerCase() === clean.toLowerCase());
      if (!exists && found.size < 12) {
        found.add(clean);
      }
    }
  }

  return [...found].slice(0, 12);
}

export function classifyRoleCategory(title: string, extra = ""): RoleCategory {
  const t = title.toLowerCase();
  const combined = `${t} ${extra.toLowerCase().slice(0, 200)}`;

  if (/\b(engineering\s+manager|vp\s+of\s+engineering|head\s+of\s+engineering|cto|director\s+of\s+engineering|tech\s+lead\s+manager)\b/.test(t)) {
    return "engineering-management";
  }
  if (/\b(security|appsec|infosec|devsecops|soc\s+analyst|penetration|cryptography)\b/.test(t)) {
    return "security";
  }
  if (/\b(data\s+scientist|data\s+engineer|machine\s+learning|ml\s+engineer|ai\s+engineer|llm|analytics\s+engineer|research\s+scientist|deep\s+learning|nlp)\b/.test(t)) {
    return "data-ai";
  }
  if (/\b(devops|sre|site\s+reliability|platform\s+engineer|infrastructure|cloud\s+engineer|kubernetes|systems\s+engineer)\b/.test(t)) {
    return "devops-infra";
  }
  if (/\b(ios|android|mobile\s+engineer|mobile\s+developer|flutter|react\s+native|swift)\b/.test(t)) {
    return "mobile";
  }
  if (/\b(qa\b|quality\s+assurance|sdet|test\s+automation|test\s+engineer)\b/.test(t)) {
    return "qa-testing";
  }
  if (/\b(product\s+manager|product\s+designer|ux\s+designer|ui\s+designer|design\s+engineer|product\s+owner)\b/.test(t)) {
    return "product-design";
  }
  if (/\b(full[-\s]?stack)\b/.test(t)) {
    return "fullstack";
  }
  if (/\b(front[-\s]?end|react\s+engineer|react\s+developer|vue\s+developer|angular\s+developer|web\s+developer|ui\s+engineer)\b/.test(t)) {
    return "frontend";
  }
  if (/\b(back[-\s]?end|software\s+engineer|software\s+developer|distributed\s+systems|api\s+engineer|golang|python\s+engineer|rust\s+engineer|java\s+developer|staff\s+engineer|principal\s+engineer)\b/.test(t)) {
    return "backend";
  }
  if (/\b(engineer|developer|programmer)\b/.test(combined)) {
    return "fullstack";
  }
  return "other";
}

export function detectVisaSponsorship(text: string): "yes" | "no" | "unknown" {
  if (!text) return "unknown";
  if (/\b(no\s+visa\s+sponsorship|cannot\s+sponsor|unable\s+to\s+sponsor|without\s+sponsorship|not\s+offer(?:ing)?\s+visa)\b/i.test(text)) {
    return "no";
  }
  if (/\b(visa\s+sponsorship|relocation\s+and\s+visa|sponsor\s+work\s+visa|blue\s+card\s+sponsorship|we\s+sponsor\s+visas)\b/i.test(text)) {
    return "yes";
  }
  return "unknown";
}

export function isTechRole(title: string, roleCategory: RoleCategory, skills: string[]): boolean {
  if (roleCategory !== "other") return true;
  if (/\b(engineer|developer|architect|devops|sre|data|scientist|security|programmer|coder|tech\s+lead|cto|qa|sdet|product\s+manager|product\s+designer)\b/i.test(title)) {
    return true;
  }
  return skills.length >= 2;
}

export function deduplicateJobs(jobs: NormalizedJob[]): NormalizedJob[] {
  const byKey = new Map<string, NormalizedJob>();

  for (const job of jobs) {
    const normCompany = job.company.toLowerCase().replace(/[^a-z0-9]/g, "");
    const normTitle = job.title.toLowerCase().replace(/[^a-z0-9]/g, "");
    const key = `${normCompany}::${normTitle}`;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, job);
      continue;
    }

    // Prefer entry with salary data or direct ATS link, while merging skills
    const existingScore =
      (existing.minSalaryEur ? 2 : 0) +
      (existing.source === "greenhouse" || existing.source === "ashby" || existing.source === "lever" ? 1 : 0) +
      (existing.postedAt ? 1 : 0);
    const candidateScore =
      (job.minSalaryEur ? 2 : 0) +
      (job.source === "greenhouse" || job.source === "ashby" || job.source === "lever" ? 1 : 0) +
      (job.postedAt ? 1 : 0);

    const mergedSkills = [...new Set([...existing.skills, ...job.skills])].slice(0, 12);
    if (candidateScore > existingScore) {
      byKey.set(key, { ...job, skills: mergedSkills });
    } else {
      byKey.set(key, { ...existing, skills: mergedSkills });
    }
  }

  return [...byKey.values()];
}
