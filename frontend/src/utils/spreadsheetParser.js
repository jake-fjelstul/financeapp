import * as XLSX from "xlsx";

const COLUMN_ALIASES = {
  date: ["date", "transaction date", "trans date", "posting date", "posted date", "post date", "value date", "dt"],
  title: ["title", "description", "desc", "merchant", "merchant name", "payee", "name", "original description", "details", "narrative"],
  amount: ["amount", "amt", "transaction amount", "value", "net amount", "net"],
  debit: ["debit", "withdrawal", "withdrawals", "outflow", "charge", "charges", "spent", "paid out"],
  credit: ["credit", "deposit", "deposits", "inflow", "paid in"],
  type: ["type", "transaction type", "tx type", "dr/cr", "debit/credit"],
  category: ["category", "cat", "spending category", "group", "tag"],
  account: ["account", "account name", "card", "source account"],
  notes: ["notes", "note", "memo", "comments", "comment"],
};

const MERCHANT_CATEGORY_RULES = [
  { pattern: /whole foods|trader joe|kroger|safeway|aldi|wegmans|publix|sprouts|grocery|groceries|market/i, category: "Groceries" },
  { pattern: /starbucks|blue bottle|coffee|cafe|chipotle|sweetgreen|mcdonald|doordash|uber eats|grubhub|restaurant|bakery|pizza|sushi|dining|panera/i, category: "Food" },
  { pattern: /uber|lyft|shell|chevron|exxon|bp |gas station|metro|subway|transit|parking|toll|amtrak/i, category: "Transport" },
  { pattern: /delta|united|american air|southwest|jetblue|airbnb|hotel|marriott|hilton|flight|expedia|airline/i, category: "Travel" },
  { pattern: /netflix|spotify|hulu|disney|apple\.com\/bill|steam|playstation|xbox|cinema|movie|concert/i, category: "Entertainment" },
  { pattern: /con edison|electric|water bill|gas bill|pg&e|comcast|xfinity|verizon|at&t|t-mobile|internet|utility|utilities/i, category: "Utilities" },
  { pattern: /rent|apartment|lease|mortgage|property mgmt/i, category: "Rent" },
  { pattern: /payroll|direct deposit|salary|paycheck|wage|dividend|interest payment|gusto|adp/i, category: "Salary" },
  { pattern: /amazon|target|walmart|costco|best buy|apple store|ikea|home depot/i, category: "Shopping" },
  { pattern: /cvs|walgreens|pharmacy|dental|medical|clinic|hospital|gym|fitness|equinox/i, category: "Health" },
];

export function inferCategoryFromTitle(title, type) {
  if (type === "transfer") return "Transfer";
  const text = String(title || "");
  for (const rule of MERCHANT_CATEGORY_RULES) {
    if (rule.pattern.test(text)) {
      return rule.category;
    }
  }
  return type === "income" ? "Income" : "Uncategorized";
}

function parseDelimitedLine(line, delimiter) {
  const fields = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === delimiter && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += c;
    }
  }
  fields.push(current);
  return fields;
}

function detectDelimiter(lines) {
  const sample = lines.slice(0, 10).join("\n");
  const counts = {
    ",": (sample.match(/,/g) || []).length,
    "\t": (sample.match(/\t/g) || []).length,
    ";": (sample.match(/;/g) || []).length,
  };
  return Object.entries(counts).sort(([, a], [, b]) => b - a)[0][0] || ",";
}

export function normalizeDateValue(raw) {
  if (raw === null || raw === undefined || raw === "") return "";

  // Excel serial number
  if (typeof raw === "number" && raw > 20000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
  }

  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, "0")}-${String(raw.getDate()).padStart(2, "0")}`;
  }

  const str = String(raw).trim();
  if (!str) return "";

  // ISO YYYY-MM-DD or YYYY-MM-DDTHH...
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(str);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }

  // US M/D/YYYY or M-D-YYYY
  const usMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(str);
  if (usMatch) {
    const month = usMatch[1].padStart(2, "0");
    const day = usMatch[2].padStart(2, "0");
    let year = usMatch[3];
    if (year.length === 2) year = (Number(year) > 50 ? "19" : "20") + year;
    return `${year}-${month}-${day}`;
  }

  // Fallback JS Date parser (e.g. "Dec 1, 2025" or "01-Dec-2025")
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
  }

  return "";
}

function parseNumericAmount(raw) {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : NaN;
  if (raw === null || raw === undefined) return NaN;
  let str = String(raw).trim();
  if (!str) return NaN;

  // Accounting negative "(42.50)"
  let negative = false;
  if (str.startsWith("(") && str.endsWith(")")) {
    negative = true;
    str = str.slice(1, -1);
  }
  const cleaned = str.replace(/[^0-9.-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return NaN;
  const num = parseFloat(cleaned);
  if (!Number.isFinite(num)) return NaN;
  return negative ? -Math.abs(num) : num;
}

function detectHeaderRowIndex(matrix) {
  let bestIdx = 0;
  let bestScore = -1;
  const maxCheck = Math.min(matrix.length, 15);
  const allAliases = Object.values(COLUMN_ALIASES).flat();

  for (let i = 0; i < maxCheck; i++) {
    const row = matrix[i] || [];
    const nonEmpty = row.filter((c) => String(c ?? "").trim() !== "");
    if (nonEmpty.length < 2) continue;

    let score = 0;
    for (const cell of nonEmpty) {
      const normalized = String(cell).trim().toLowerCase().replace(/[_-]+/g, " ");
      if (allAliases.includes(normalized)) {
        score += 3;
      } else if (allAliases.some((a) => normalized.includes(a))) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function autoMapColumns(headers) {
  const mapping = {
    date: "",
    title: "",
    amount: "",
    debit: "",
    credit: "",
    type: "",
    category: "",
    account: "",
    notes: "",
  };

  const usedHeaders = new Set();
  const normalizedHeaders = headers.map((h) => ({
    raw: h,
    norm: String(h).trim().toLowerCase().replace(/[_-]+/g, " "),
  }));

  // Exact alias pass first
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    for (const alias of aliases) {
      const match = normalizedHeaders.find((h) => !usedHeaders.has(h.raw) && h.norm === alias);
      if (match) {
        mapping[field] = match.raw;
        usedHeaders.add(match.raw);
        break;
      }
    }
  }

  // Substring fuzzy pass for any unmapped fields
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    if (mapping[field]) continue;
    for (const alias of aliases) {
      if (alias.length < 3) continue;
      const match = normalizedHeaders.find((h) => !usedHeaders.has(h.raw) && h.norm.includes(alias));
      if (match) {
        mapping[field] = match.raw;
        usedHeaders.add(match.raw);
        break;
      }
    }
  }

  return mapping;
}

export async function parseSpreadsheetFile(file) {
  const lower = file.name.toLowerCase();

  if (lower.endsWith(".json")) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const arr = Array.isArray(parsed) ? parsed : [];
    const headers = arr.length > 0 ? Object.keys(arr[0]) : [];
    const rows = arr.map((obj) => ({ ...obj }));
    return {
      format: "JSON",
      headers,
      rows,
      headerRowIndex: 0,
      mapping: autoMapColumns(headers),
    };
  }

  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
    const firstSheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    return matrixToParsedSheet("Excel", matrix);
  }

  // CSV / TSV
  const text = await file.text();
  const cleanText = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) {
    return { format: "CSV", headers: [], rows: [], headerRowIndex: 0, mapping: autoMapColumns([]) };
  }

  const delimiter = lower.endsWith(".tsv") ? "\t" : detectDelimiter(lines);
  const matrix = lines.map((line) => parseDelimitedLine(line, delimiter));
  return matrixToParsedSheet(lower.endsWith(".tsv") ? "TSV" : "CSV", matrix);
}

function matrixToParsedSheet(format, matrix) {
  if (!matrix || matrix.length === 0) {
    return { format, headers: [], rows: [], headerRowIndex: 0, mapping: autoMapColumns([]) };
  }

  const headerIdx = detectHeaderRowIndex(matrix);
  const rawHeaderRow = matrix[headerIdx] || [];
  const headers = rawHeaderRow.map((h, i) => {
    const trimmed = String(h ?? "").trim();
    return trimmed || `Column ${i + 1}`;
  });

  const rows = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] || [];
    const hasAnyValue = rowArr.some((cell) => String(cell ?? "").trim() !== "");
    if (!hasAnyValue) continue;

    const rowObj = {};
    headers.forEach((h, idx) => {
      rowObj[h] = rowArr[idx] !== undefined ? rowArr[idx] : "";
    });
    rows.push(rowObj);
  }

  return {
    format,
    headers,
    rows,
    headerRowIndex: headerIdx,
    mapping: autoMapColumns(headers),
  };
}

export function normalizeMappedRows({
  rows,
  mapping,
  defaultAccount = "Checking",
  autoCategorize = true,
  existingTransactions = [],
}) {
  const existingFingerprints = new Set();
  existingTransactions.forEach((t) => {
    const datePart = t.date || "";
    const cents = Math.round((parseFloat(t.amount) || 0) * 100);
    const titlePart = (t.title || "").trim().toLowerCase();
    const typePart = (t.type || "").trim().toLowerCase();
    existingFingerprints.add(`${datePart}|${cents}|${typePart}|${titlePart}`);
  });

  const todayIso = normalizeDateValue(new Date());

  return rows.map((rawRow, idx) => {
    const getVal = (field) => {
      const col = mapping[field];
      return col ? rawRow[col] : undefined;
    };

    const rawTitle = getVal("title");
    const title = rawTitle !== undefined && String(rawTitle).trim() !== ""
      ? String(rawTitle).trim()
      : "Untitled";

    const rawDate = getVal("date");
    const normalizedDate = normalizeDateValue(rawDate) || todayIso;

    let amount = NaN;
    let inferredType = "";

    const rawDebit = getVal("debit");
    const rawCredit = getVal("credit");
    const rawAmount = getVal("amount");

    if (mapping.debit || mapping.credit) {
      const debitNum = parseNumericAmount(rawDebit);
      const creditNum = parseNumericAmount(rawCredit);
      if (Number.isFinite(debitNum) && Math.abs(debitNum) > 0) {
        amount = Math.abs(debitNum);
        inferredType = "expense";
      } else if (Number.isFinite(creditNum) && Math.abs(creditNum) > 0) {
        amount = Math.abs(creditNum);
        inferredType = "income";
      }
    }

    if (!Number.isFinite(amount) && mapping.amount) {
      const num = parseNumericAmount(rawAmount);
      if (Number.isFinite(num)) {
        inferredType = num < 0 ? "expense" : "income";
        amount = Math.abs(num);
      }
    }

    const rawType = getVal("type");
    let finalType = inferredType || "expense";
    if (rawType !== undefined && String(rawType).trim() !== "") {
      const lowerType = String(rawType).trim().toLowerCase();
      if (["income", "credit", "cr", "deposit", "inflow"].includes(lowerType)) {
        finalType = "income";
      } else if (["expense", "debit", "dr", "withdrawal", "outflow", "purchase", "sale"].includes(lowerType)) {
        finalType = "expense";
      } else if (lowerType === "transfer") {
        finalType = "transfer";
      }
    }

    const rawCategory = getVal("category");
    let category = rawCategory !== undefined && String(rawCategory).trim() !== ""
      ? String(rawCategory).trim()
      : "";
    if (!category && autoCategorize) {
      category = inferCategoryFromTitle(title, finalType);
    }
    if (!category) {
      category = finalType === "transfer" ? "Transfer" : "Uncategorized";
    }

    const rawAccount = getVal("account");
    const account = rawAccount !== undefined && String(rawAccount).trim() !== ""
      ? String(rawAccount).trim()
      : defaultAccount || "Checking";

    const rawNotes = getVal("notes");
    const notes = rawNotes !== undefined ? String(rawNotes).trim() : "";

    const valid = Number.isFinite(amount) && amount > 0 && Boolean(account);
    const cents = Number.isFinite(amount) ? Math.round(amount * 100) : 0;
    const fp = `${normalizedDate}|${cents}|${finalType}|${title.toLowerCase()}`;
    const isDuplicate = valid && existingFingerprints.has(fp);

    return {
      rowIndex: idx + 1,
      valid,
      isDuplicate,
      transaction: {
        title,
        amount: Number.isFinite(amount) ? parseFloat(amount.toFixed(2)) : 0,
        type: finalType,
        category,
        account,
        date: normalizedDate,
        notes,
      },
    };
  });
}
