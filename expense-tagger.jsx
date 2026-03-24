import { useState, useRef, useEffect } from "react";

const SYSTEM_PROMPT = `You are an expert bookkeeper for "enibas", a jewellery business with retail shops (Kinsale, Schull), an online store, a workshop, and a head office. 

You must classify expenses into the correct department AND expense category from the chart of accounts below. Always respond with valid JSON only — no markdown, no explanation.

DEPARTMENTS:
- Head Office (central business costs supporting the whole company)
- Kinsale (costs directly related to running the Kinsale shop)
- Schull (costs directly related to running the Schull shop)
- Online (costs connected to selling online)
- Workshop (costs related to making and preparing product)

CHART OF ACCOUNTS:

COST OF SALES (400–499):
- Metals: Gold, Silver and other precious metals bought in for jewellery
- Chains & Components: Chains, clasps, diamonds, and small parts used in production
- Casting: Casting our jewellery (workshop casting, plating etc.)
- Outsourcing: Services including setting, finished enibas pieces, engraving etc.
- Hallmarking: Hallmarking our jewellery
- Guest Designer Purchases: Products bought in finished and resold in shops
- Packaging: All enibas packaging that goes out with a product sale

PEOPLE & PAYROLL (500–599):
- Wages and Salaries: All regular pay for employees
- Directors: Directors' pay, remuneration, and board fees
- Staff Benefits: Bonuses, wellbeing, gifts
- Employers PRSI: Employer social insurance
- Pension: Employer pension contributions for staff or directors
- Staff Training: Courses, workshops, coaching, conferences, books for learning
- Board Expenses: Board meeting-related costs only

OPERATING EXPENSES (600–699):
- Rent & Rates: Rent and commercial rates
- Utilities: Electricity, gas, and water bills
- Repairs & Maintenance: Fixing or maintaining things in shops or workshop
- Insurance: All business insurance
- Office Expenses: Day-to-day running items: paper, ink, labels, small equipment, desk supplies
- Workshop Expenses: Day-to-day workshop running costs – tools, consumables, labels etc.
- Post & Carriage: Shipping, couriers, postage, delivery fees
- Motor Vehicle Expenses: Fuel, servicing, insurance, tax for business vehicles
- Buying Trips: Fairs, guest designer sourcing, and all associated costs (transport, accommodation, food)
- Wholesale Merchandising Trips: Wholesale trips, merchandising, and all associated costs
- Product & Packaging Development: Designing, testing, and prototyping new or improved products and packaging
- Entertainment: Work-related meals, coffees, hospitality with suppliers, stockists, or team
- Telephone, Internet & Security: Phone bills, broadband, CCTV services
- General Expenses: True one-offs that don't logically fit anywhere else

MARKETING & SALES (700–799):
- Retail Display & Advertising: In-store displays, signage, POS, printed promo materials, and advertising
- Wholesale Display & POS: Wholesale displays, signage, POS, printed promo materials
- Marketing: Paid ads, marketing agency, SEO
- Photography & Film: Shoots, videography, editing, content creation (across all departments)
- Website Maintenance: Developer work, site fixes, updates

FINANCE & OTHER (800–899):
- Consulting: Business consultants, advisors
- Accounting: Accountant, bookkeeper
- Legal Expenses: Solicitors, contracts, trademarks, disputes
- IT Equipment & Hardware: Laptops, screens, one-off tech purchases
- Software & Subscriptions: All recurring digital tools, platforms, and services
- Credit Card Charges: All merchant and processing fees
- Bank Charges: Monthly bank fees, transfer fees, overdraft fees
- Charitable Donations: All donations or fundraising contributions

Respond ONLY with this JSON structure:
{
  "primary": {
    "department": "Department name",
    "category": "Category name",
    "code_range": "e.g. 400–499",
    "confidence": "high" | "medium" | "low",
    "reasoning": "One sentence explanation"
  },
  "alternatives": [
    {
      "department": "Department name",
      "category": "Category name",
      "code_range": "e.g. 600–699",
      "reasoning": "Why this could also apply"
    }
  ],
  "notes": "Any clarifying question or useful tip (optional, can be empty string)"
}

Only include alternatives if genuinely plausible (max 2). Keep reasoning concise.`;

const codeRangeColors = {
  "400–499": { bg: "#FEF3C7", text: "#92400E", border: "#F59E0B", label: "Cost of Sales" },
  "500–599": { bg: "#EDE9FE", text: "#5B21B6", border: "#8B5CF6", label: "People & Payroll" },
  "600–699": { bg: "#DCFCE7", text: "#166534", border: "#22C55E", label: "Operating" },
  "700–799": { bg: "#FCE7F3", text: "#9D174D", border: "#EC4899", label: "Marketing & Sales" },
  "800–899": { bg: "#E0F2FE", text: "#075985", border: "#0EA5E9", label: "Finance & Other" },
};

function Badge({ codeRange, size = "normal" }) {
  const style = codeRangeColors[codeRange] || { bg: "#F3F4F6", text: "#374151", border: "#9CA3AF", label: codeRange };
  const pad = size === "small" ? "2px 8px" : "3px 10px";
  const fontSize = size === "small" ? "11px" : "12px";
  return (
    <span style={{
      background: style.bg, color: style.text,
      border: `1px solid ${style.border}`,
      borderRadius: "20px", padding: pad,
      fontSize, fontWeight: 600, letterSpacing: "0.02em",
      display: "inline-block"
    }}>
      {style.label}
    </span>
  );
}

function ConfidenceBar({ level }) {
  const map = { high: { width: "100%", color: "#22C55E", label: "High confidence" }, medium: { width: "65%", color: "#F59E0B", label: "Medium confidence" }, low: { width: "30%", color: "#EF4444", label: "Low confidence" } };
  const c = map[level] || map.medium;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
      <div style={{ flex: 1, height: "4px", background: "#E5E7EB", borderRadius: "2px", overflow: "hidden" }}>
        <div style={{ width: c.width, height: "100%", background: c.color, borderRadius: "2px", transition: "width 0.6s ease" }} />
      </div>
      <span style={{ fontSize: "11px", color: "#6B7280", whiteSpace: "nowrap" }}>{c.label}</span>
    </div>
  );
}

export default function ExpenseTagger() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = textareaRef.current.scrollHeight + "px";
    }
  }, [input]);

  const classify = async () => {
    if (!input.trim()) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          system: SYSTEM_PROMPT,
          messages: [{ role: "user", content: `Classify this expense: "${input.trim()}"` }]
        })
      });
      const data = await res.json();
      const text = data.content?.find(b => b.type === "text")?.text || "";
      const clean = text.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(clean);
      setResult(parsed);
      setHistory(prev => [{ input: input.trim(), result: parsed }, ...prev.slice(0, 9)]);
    } catch (e) {
      setError("Couldn't classify that expense. Please try again.");
    }
    setLoading(false);
  };

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); classify(); }
  };

  return (
    <div style={{
      minHeight: "100vh",
      background: "linear-gradient(135deg, #0f0f0f 0%, #1a1410 50%, #0f0f0f 100%)",
      fontFamily: "'Georgia', serif",
      color: "#F5F0E8",
      padding: "0",
    }}>
      {/* Header */}
      <div style={{
        borderBottom: "1px solid #2a2420",
        padding: "24px 32px",
        display: "flex",
        alignItems: "center",
        gap: "16px",
        background: "rgba(255,255,255,0.02)"
      }}>
        <div style={{
          width: "36px", height: "36px",
          background: "linear-gradient(135deg, #C9A96E, #8B6914)",
          borderRadius: "50%",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "16px"
        }}>◆</div>
        <div>
          <div style={{ fontSize: "18px", fontWeight: "400", letterSpacing: "0.08em", color: "#C9A96E" }}>enibas</div>
          <div style={{ fontSize: "11px", letterSpacing: "0.15em", color: "#6B5E4E", textTransform: "uppercase" }}>Expense Classifier</div>
        </div>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "48px 24px" }}>
        {/* Input card */}
        <div style={{
          background: "rgba(255,255,255,0.04)",
          border: "1px solid #2a2420",
          borderRadius: "12px",
          padding: "28px",
          marginBottom: "24px",
        }}>
          <label style={{ display: "block", fontSize: "12px", letterSpacing: "0.12em", textTransform: "uppercase", color: "#8B7355", marginBottom: "12px" }}>
            Describe your expense
          </label>
          <textarea
            ref={textareaRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            placeholder="e.g. €45 lunch with a supplier in Kinsale, €320 hallmarking fees, monthly Shopify subscription…"
            rows={2}
            style={{
              width: "100%", background: "transparent",
              border: "none", outline: "none",
              color: "#F5F0E8", fontSize: "16px",
              fontFamily: "inherit", lineHeight: "1.6",
              resize: "none", boxSizing: "border-box",
              caretColor: "#C9A96E",
            }}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "16px", paddingTop: "16px", borderTop: "1px solid #2a2420" }}>
            <span style={{ fontSize: "11px", color: "#4a3f35" }}>Press Enter to classify · Shift+Enter for new line</span>
            <button
              onClick={classify}
              disabled={loading || !input.trim()}
              style={{
                background: loading || !input.trim() ? "#2a2420" : "linear-gradient(135deg, #C9A96E, #8B6914)",
                color: loading || !input.trim() ? "#4a3f35" : "#0f0f0f",
                border: "none", borderRadius: "8px",
                padding: "10px 24px", fontSize: "13px",
                fontWeight: "700", letterSpacing: "0.06em",
                cursor: loading || !input.trim() ? "not-allowed" : "pointer",
                transition: "all 0.2s",
              }}
            >
              {loading ? "Classifying…" : "Classify →"}
            </button>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div style={{ background: "#2D1515", border: "1px solid #EF4444", borderRadius: "8px", padding: "16px", marginBottom: "24px", color: "#FCA5A5", fontSize: "14px" }}>
            {error}
          </div>
        )}

        {/* Loading shimmer */}
        {loading && (
          <div style={{ background: "rgba(255,255,255,0.04)", border: "1px solid #2a2420", borderRadius: "12px", padding: "28px" }}>
            {[80, 55, 65].map((w, i) => (
              <div key={i} style={{ height: "14px", background: "#2a2420", borderRadius: "4px", marginBottom: "12px", width: `${w}%`, animation: "pulse 1.5s ease-in-out infinite", animationDelay: `${i * 0.15}s` }} />
            ))}
            <style>{`@keyframes pulse { 0%,100%{opacity:0.4} 50%{opacity:0.8} }`}</style>
          </div>
        )}

        {/* Result */}
        {result && !loading && (
          <div style={{ animation: "fadeIn 0.4s ease", marginBottom: "24px" }}>
            <style>{`@keyframes fadeIn { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:translateY(0)} }`}</style>

            {/* Primary match */}
            <div style={{ background: "rgba(201,169,110,0.06)", border: "1px solid rgba(201,169,110,0.3)", borderRadius: "12px", padding: "24px", marginBottom: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px", flexWrap: "wrap", gap: "8px" }}>
                <div>
                  <div style={{ fontSize: "11px", letterSpacing: "0.12em", textTransform: "uppercase", color: "#8B7355", marginBottom: "6px" }}>Best match</div>
                  <div style={{ fontSize: "22px", fontWeight: "400", color: "#C9A96E", letterSpacing: "0.02em" }}>{result.primary.category}</div>
                  <div style={{ fontSize: "14px", color: "#8B7355", marginTop: "2px" }}>{result.primary.department}</div>
                </div>
                <Badge codeRange={result.primary.code_range} />
              </div>
              <ConfidenceBar level={result.primary.confidence} />
              <p style={{ margin: "12px 0 0", fontSize: "14px", color: "#A89078", lineHeight: "1.6" }}>{result.primary.reasoning}</p>
            </div>

            {/* Alternatives */}
            {result.alternatives?.length > 0 && (
              <div style={{ marginBottom: "12px" }}>
                <div style={{ fontSize: "11px", letterSpacing: "0.12em", textTransform: "uppercase", color: "#4a3f35", marginBottom: "8px", paddingLeft: "4px" }}>Also consider</div>
                {result.alternatives.map((alt, i) => (
                  <div key={i} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid #2a2420", borderRadius: "8px", padding: "14px 18px", marginBottom: "8px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                    <div>
                      <span style={{ fontSize: "14px", color: "#D4C4A8", fontWeight: "500" }}>{alt.category}</span>
                      <span style={{ color: "#4a3f35", margin: "0 6px" }}>·</span>
                      <span style={{ fontSize: "13px", color: "#6B5E4E" }}>{alt.department}</span>
                      <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#6B5E4E", lineHeight: "1.5" }}>{alt.reasoning}</p>
                    </div>
                    <Badge codeRange={alt.code_range} size="small" />
                  </div>
                ))}
              </div>
            )}

            {/* Notes */}
            {result.notes && (
              <div style={{ background: "rgba(14,165,233,0.06)", border: "1px solid rgba(14,165,233,0.2)", borderRadius: "8px", padding: "14px 18px" }}>
                <span style={{ fontSize: "12px", color: "#7DD3FC" }}>💡 {result.notes}</span>
              </div>
            )}
          </div>
        )}

        {/* History */}
        {history.length > 1 && (
          <div>
            <div style={{ fontSize: "11px", letterSpacing: "0.12em", textTransform: "uppercase", color: "#4a3f35", marginBottom: "12px" }}>Recent</div>
            {history.slice(1).map((h, i) => (
              <div key={i}
                onClick={() => { setInput(h.input); setResult(h.result); }}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", borderRadius: "8px", marginBottom: "6px", cursor: "pointer", background: "rgba(255,255,255,0.02)", border: "1px solid #1e1a16", transition: "background 0.15s", gap: "12px" }}
                onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.05)"}
                onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.02)"}
              >
                <span style={{ fontSize: "13px", color: "#8B7355", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.input}</span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                  <span style={{ fontSize: "12px", color: "#6B5E4E" }}>{h.result.primary.category}</span>
                  <Badge codeRange={h.result.primary.code_range} size="small" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
