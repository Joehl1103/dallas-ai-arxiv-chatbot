#!/usr/bin/env python3
"""Build docs/demo/demo-ab-unified.html — ArXivRAG Core demo deck (agentic paper QA + A/B eval)."""
from __future__ import annotations

import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LABEL_A = "Naive RAG"
LABEL_B = "Sentence-retrieval window"
MODELS = {
    "embed": "nomic-embed-text",
    "answer": "qwen2.5:7b",
    "judge": "llama3.1:8b",
}

LEGEND = {
    "D1": {
        "code": "D1",
        "title": "Broad · Cross-paper compare",
        "plain": "How do DPR and RAG differ on problem, retrieval, and results?",
    },
    "D2": {
        "code": "D2",
        "title": "Broad · Cross-paper overview",
        "plain": "What problems do DPR and RAG address, and how do their approaches differ?",
    },
    "D3": {
        "code": "D3",
        "title": "Boundary · DPR synonym example",
        "plain": "What Lord-of-the-Rings example shows dense matching without shared tokens?",
    },
    "D4": {
        "code": "D4",
        "title": "Boundary · DPR training detail",
        "plain": "How does batch size and one BM25 hard-negative affect in-batch training?",
    },
    "E1": {
        "code": "E1",
        "title": "Equation · DPR training loss",
        "plain": "What does the DPR training loss L(·) equal, and how does it use sim(q, p)?",
    },
    "E3": {
        "code": "E3",
        "title": "Equation · RAG NLL training",
        "plain": "How does RAG train by minimizing negative log-likelihood of answers?",
    },
}

D_JUDGE = {
    "D1": {
        "a": {"g": 0.8, "c": 1.0, "r": 1.0, "sum": 2.8},
        "b": {"g": 0.8, "c": 0.7, "r": 1.0, "sum": 2.5},
        "win": "A",
    },
    "D2": {
        "a": {"g": 0.8, "c": 0.0, "r": 1.0, "sum": 1.8},
        "b": {"g": 0.5, "c": 0.0, "r": 0.8, "sum": 1.3},
        "win": "A",
    },
    "D3": {
        "a": {"g": 1.0, "c": 1.0, "r": 1.0, "sum": 3.0},
        "b": {"g": 1.0, "c": 1.0, "r": 1.0, "sum": 3.0},
        "win": "A",
    },
    "D4": {
        "a": {"g": 0.8, "c": 1.0, "r": 0.8, "sum": 2.6},
        "b": {"g": 1.0, "c": 0.8, "r": 1.0, "sum": 2.8},
        "win": "B",
    },
}


def esc(t: str | None) -> str:
    return html.escape(t or "")


def win_name(w: str) -> str:
    return LABEL_B if w == "B" else LABEL_A


def papers_html(papers: list) -> str:
    if not papers:
        return "<em>No sources</em>"
    return ", ".join(
        f"<b>{esc(p['short'])}</b> <span class='aid'>({esc(p['arxiv_id'])})</span>"
        for p in papers
    )


def sources_list_html(sources: list) -> str:
    if not sources:
        return "<p class='aid'>No retrieved chunks</p>"
    lines = ["<ol class='src-list'>"]
    for s in sources:
        lines.append(
            f"<li><b>{esc(s['short'])}</b> · {esc(s['section'][:50])} · {s['score']}"
            f"<br/><span class='aid'>{esc(s['title'][:60])}</span></li>"
        )
    lines.append("</ol>")
    return "".join(lines)


def ans_html(text: str) -> str:
    blocks = []
    for para in text.split("\n\n"):
        para = para.strip()
        if not para:
            continue
        lines = para.split("\n")
        if len(lines) > 1:
            blocks.append(f"<p><b>{esc(lines[0])}</b></p>")
            for ln in lines[1:]:
                if ln.strip():
                    blocks.append(f"<p>{esc(ln)}</p>")
        else:
            blocks.append(f"<p>{esc(lines[0])}</p>")
    return "\n".join(blocks)


def grouped_bars(title, series_a, series_b, cats, ymax, ylabel) -> str:
    W, H = 1180, 280
    pad_l, pad_r, pad_t, pad_b = 56, 24, 36, 48
    plot_w = W - pad_l - pad_r
    plot_h = H - pad_t - pad_b
    n = len(cats)
    group_w = plot_w / n
    bar_w = group_w * 0.32
    gap = group_w * 0.12

    def yv(v: float) -> float:
        return pad_t + plot_h * (1 - (v / ymax if ymax else 0))

    lines: list[str] = []
    bars: list[str] = []
    for i in range(5):
        val = ymax * i / 4
        y = yv(val)
        lines.append(
            f'<line x1="{pad_l}" y1="{y:.1f}" x2="{W - pad_r}" y2="{y:.1f}" stroke="#2a3340"/>'
        )
        lines.append(
            f'<text x="{pad_l - 8}" y="{y + 4:.1f}" text-anchor="end" fill="#7a8796" '
            f'font-size="11" font-family="Segoe UI,sans-serif">{val:g}</text>'
        )
    for i, cat in enumerate(cats):
        x0 = pad_l + i * group_w + gap
        va, vb = series_a[i], series_b[i]
        ya, yb = yv(va), yv(vb)
        ha, hb = pad_t + plot_h - ya, pad_t + plot_h - yb
        bars.append(
            f'<rect x="{x0:.1f}" y="{ya:.1f}" width="{bar_w:.1f}" height="{ha:.1f}" fill="#4c8dff" rx="2"/>'
        )
        bars.append(
            f'<text x="{x0 + bar_w / 2:.1f}" y="{ya - 4:.1f}" text-anchor="middle" fill="#dce6f0" '
            f'font-size="11" font-family="Segoe UI,sans-serif">{va:g}</text>'
        )
        bars.append(
            f'<rect x="{x0 + bar_w + 6:.1f}" y="{yb:.1f}" width="{bar_w:.1f}" height="{hb:.1f}" fill="#3ecf8e" rx="2"/>'
        )
        bars.append(
            f'<text x="{x0 + bar_w + 6 + bar_w / 2:.1f}" y="{yb - 4:.1f}" text-anchor="middle" fill="#dce6f0" '
            f'font-size="11" font-family="Segoe UI,sans-serif">{vb:g}</text>'
        )
        bars.append(
            f'<text x="{x0 + bar_w + 3:.1f}" y="{H - 16}" text-anchor="middle" fill="#7a8796" '
            f'font-size="12" font-family="Segoe UI,sans-serif">{esc(cat)}</text>'
        )
    legend = (
        f'<rect x="{W - 400}" y="10" width="10" height="10" fill="#4c8dff" rx="1"/>'
        f'<text x="{W - 384}" y="19" fill="#dce6f0" font-size="12" font-family="Segoe UI,sans-serif">'
        f"{esc(LABEL_A)}</text>"
        f'<rect x="{W - 240}" y="10" width="10" height="10" fill="#3ecf8e" rx="1"/>'
        f'<text x="{W - 224}" y="19" fill="#dce6f0" font-size="12" font-family="Segoe UI,sans-serif">'
        f"{esc(LABEL_B)}</text>"
    )
    return (
        f'<div class="chart-wrap"><div class="chart-title">{esc(title)}</div>'
        f'<div class="chart-sub">{esc(ylabel)}</div>'
        f'<svg viewBox="0 0 {W} {H}" width="1180" height="{H}" xmlns="http://www.w3.org/2000/svg" '
        f'style="background:#141b24;border:1px solid #2a3340;border-radius:6px;">'
        f'{"".join(lines)}{"".join(bars)}{legend}</svg></div>'
    )


ARCH_HL = r'''
<svg viewBox="0 0 1180 620" width="1180" height="620" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="gAgent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1a2a44"/><stop offset="100%" stop-color="#121a28"/>
    </linearGradient>
    <marker id="arrBlue" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
      <path d="M0,0 L6,3 L0,6 Z" fill="#4c8dff"/>
    </marker>
    <marker id="arrGold" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
      <path d="M0,0 L6,3 L0,6 Z" fill="#d4a017"/>
    </marker>
  </defs>
  <rect width="1180" height="620" fill="#141b24" rx="8"/>
  <text x="40" y="34" fill="#6b7a8c" font-size="11" letter-spacing="2" font-family="Segoe UI,sans-serif">HIGH-LEVEL · AGENTIC RAG (BUILT)</text>

  <!-- Left: product entry -->
  <rect x="40" y="60" width="160" height="70" rx="10" fill="#1c2530" stroke="#4c8dff" stroke-width="1.5"/>
  <text x="120" y="90" text-anchor="middle" fill="#e8eef4" font-size="14" font-weight="600" font-family="Segoe UI,sans-serif">Chat UI</text>
  <text x="120" y="110" text-anchor="middle" fill="#8b9aab" font-size="11" font-family="Segoe UI,sans-serif">→ POST /ask</text>
  <line x1="200" y1="95" x2="250" y2="95" stroke="#4c8dff" stroke-width="2" marker-end="url(#arrBlue)"/>

  <!-- CENTER: Deep Agent (hero) -->
  <rect x="250" y="50" width="420" height="360" rx="14" fill="url(#gAgent)" stroke="#4c8dff" stroke-width="2"/>
  <text x="460" y="82" text-anchor="middle" fill="#4c8dff" font-size="12" font-weight="700" letter-spacing="1.5" font-family="Segoe UI,sans-serif">DEEP AGENT  ·  LIVE TODAY</text>
  <text x="460" y="108" text-anchor="middle" fill="#e8eef4" font-size="20" font-weight="700" font-family="Segoe UI,sans-serif">arxiv-rag-assistant</text>
  <text x="460" y="130" text-anchor="middle" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">create_deep_agent · agentic_rag/</text>

  <rect x="280" y="150" width="360" height="88" rx="10" fill="#141b24" stroke="#3a4656"/>
  <text x="300" y="178" fill="#e8eef4" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">LLM decides the next step</text>
  <text x="300" y="200" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">Greeting → reply with no tool</text>
  <text x="300" y="220" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">Research Q → must call corpus tool</text>

  <rect x="280" y="252" width="170" height="70" rx="8" fill="#1a2a3d" stroke="#4c8dff"/>
  <text x="365" y="282" text-anchor="middle" fill="#4c8dff" font-size="11" font-weight="700" font-family="Segoe UI,sans-serif">TOOL</text>
  <text x="365" y="302" text-anchor="middle" fill="#dce6f0" font-size="11" font-family="Segoe UI,sans-serif">answer_corpus_question</text>

  <rect x="470" y="252" width="170" height="70" rx="8" fill="#1c2530" stroke="#3a4656"/>
  <text x="555" y="282" text-anchor="middle" fill="#8b9aab" font-size="11" font-weight="700" font-family="Segoe UI,sans-serif">MEMORY / SKILLS</text>
  <text x="555" y="302" text-anchor="middle" fill="#dce6f0" font-size="11" font-family="Segoe UI,sans-serif">AGENTS.md + skills/</text>

  <text x="460" y="360" text-anchor="middle" fill="#5b6b7c" font-size="11" font-family="Segoe UI,sans-serif">No valid tool result → HTTP 502 (fail loud)</text>
  <text x="460" y="382" text-anchor="middle" fill="#5b6b7c" font-size="11" font-family="Segoe UI,sans-serif">No silent fallback to linear RAG</text>

  <!-- Arrow down to tool body -->
  <line x1="460" y1="410" x2="460" y2="440" stroke="#4c8dff" stroke-width="2" marker-end="url(#arrBlue)"/>

  <!-- Tool body: Naive RAG -->
  <rect x="250" y="445" width="420" height="100" rx="12" fill="#1c2530" stroke="#4c8dff"/>
  <text x="270" y="475" fill="#4c8dff" font-size="12" font-weight="700" font-family="Segoe UI,sans-serif">TOOL BODY · NAIVE RAG</text>
  <text x="270" y="500" fill="#dce6f0" font-size="13" font-family="Segoe UI,sans-serif">embed → Qdrant papers → Gate 2 → qwen2.5:7b</text>
  <text x="270" y="524" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">Returns AskResult JSON to the agent as a ToolMessage</text>

  <!-- Right rail -->
  <text x="720" y="70" fill="#5b6b7c" font-size="11" font-family="Segoe UI,sans-serif">SUPPORTING PATHS</text>

  <rect x="720" y="85" width="420" height="78" rx="10" fill="#1c2530" stroke="#3a4656"/>
  <text x="740" y="112" fill="#e8eef4" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">Dual ingest</text>
  <text x="740" y="134" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">POST /ingest → papers + sentence_window</text>
  <text x="740" y="152" fill="#5b6b7c" font-size="11" font-family="Segoe UI,sans-serif">Indexes only · not the agent loop</text>

  <rect x="720" y="180" width="420" height="90" rx="10" fill="#1c2530" stroke="#d4a017"/>
  <text x="740" y="208" fill="#d4a017" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">Offline eval (tooling)</text>
  <text x="740" y="230" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">compare_ask_paths.py · A vs B + judge</text>
  <text x="740" y="250" fill="#5b6b7c" font-size="11" font-family="Segoe UI,sans-serif">Not a chat entrypoint · demo measurement</text>

  <rect x="720" y="288" width="420" height="78" rx="10" fill="#1c2530" stroke="#9b7cf0"/>
  <text x="740" y="316" fill="#9b7cf0" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">Summary store · corpus</text>
  <text x="740" y="338" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">SQLite /summary · metadata for /corpus</text>
  <text x="740" y="356" fill="#5b6b7c" font-size="11" font-family="Segoe UI,sans-serif">Outside the agent decide→tool loop</text>

  <rect x="720" y="384" width="420" height="100" rx="10" fill="#1c2530" stroke="#3a4656"/>
  <text x="740" y="412" fill="#e8eef4" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">Models (Ollama)</text>
  <text x="740" y="436" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">Embed nomic-embed-text · Answer qwen2.5:7b</text>
  <text x="740" y="458" fill="#d4a017" font-size="12" font-family="Segoe UI,sans-serif">Judge llama3.1:8b (eval only)</text>

  <text x="40" y="580" fill="#c5d0dc" font-size="14" font-family="Segoe UI,sans-serif">Story: the agent decides; the tool retrieves. That decision loop is what makes /ask agentic.</text>
  <text x="40" y="604" fill="#5b6b7c" font-size="12" font-family="Segoe UI,sans-serif">Blue = live agentic chat · Gold = offline judge · Purple = summary store</text>
</svg>
'''

ARCH_ASK = r'''
<svg viewBox="0 0 1180 560" width="1180" height="560" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="aB" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
      <path d="M0,0 L5,3 L0,6 Z" fill="#4c8dff"/>
    </marker>
    <marker id="aLoop" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
      <path d="M0,0 L5,3 L0,6 Z" fill="#7eb6ff"/>
    </marker>
  </defs>
  <rect width="1180" height="560" fill="#141b24" rx="8"/>
  <text x="40" y="34" fill="#6b7a8c" font-size="11" letter-spacing="2" font-family="Segoe UI,sans-serif">LOW-LEVEL · AGENTIC ASK (BUILT)</text>
  <text x="40" y="62" fill="#e8eef4" font-size="18" font-weight="600" font-family="Segoe UI,sans-serif">POST /ask — Deep Agent tool loop</text>

  <!-- Step 1: User -->
  <rect x="40" y="100" width="130" height="80" rx="10" fill="#1c2530" stroke="#4c8dff"/>
  <text x="105" y="132" text-anchor="middle" fill="#4c8dff" font-size="11" font-weight="700" font-family="Segoe UI,sans-serif">1</text>
  <text x="105" y="152" text-anchor="middle" fill="#e8eef4" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">User query</text>
  <text x="105" y="170" text-anchor="middle" fill="#8b9aab" font-size="10" font-family="Segoe UI,sans-serif">UI → backend</text>

  <line x1="170" y1="140" x2="200" y2="140" stroke="#4c8dff" stroke-width="2" marker-end="url(#aB)"/>

  <!-- Step 2: Gate 1 -->
  <rect x="200" y="100" width="130" height="80" rx="10" fill="#1c2530" stroke="#4c8dff"/>
  <text x="265" y="132" text-anchor="middle" fill="#4c8dff" font-size="11" font-weight="700" font-family="Segoe UI,sans-serif">2</text>
  <text x="265" y="152" text-anchor="middle" fill="#e8eef4" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">Gate 1</text>
  <text x="265" y="170" text-anchor="middle" fill="#8b9aab" font-size="10" font-family="Segoe UI,sans-serif">Greeting?</text>

  <line x1="330" y1="140" x2="360" y2="140" stroke="#4c8dff" stroke-width="2" marker-end="url(#aB)"/>

  <!-- Step 3: Deep Agent (large) -->
  <rect x="360" y="85" width="220" height="110" rx="12" fill="#1a2a44" stroke="#4c8dff" stroke-width="2"/>
  <text x="470" y="118" text-anchor="middle" fill="#4c8dff" font-size="11" font-weight="700" font-family="Segoe UI,sans-serif">3 · DEEP AGENT</text>
  <text x="470" y="142" text-anchor="middle" fill="#e8eef4" font-size="14" font-weight="600" font-family="Segoe UI,sans-serif">Decide: call tool?</text>
  <text x="470" y="164" text-anchor="middle" fill="#8b9aab" font-size="11" font-family="Segoe UI,sans-serif">LLM + AGENTS.md + skills</text>
  <text x="470" y="182" text-anchor="middle" fill="#7eb6ff" font-size="11" font-family="Segoe UI,sans-serif">this is the agentic step</text>

  <!-- Down into tool -->
  <line x1="470" y1="195" x2="470" y2="230" stroke="#4c8dff" stroke-width="2" marker-end="url(#aB)"/>
  <text x="490" y="220" fill="#8b9aab" font-size="11" font-family="Segoe UI,sans-serif">yes → tool call</text>

  <!-- Tool box spanning -->
  <rect x="200" y="235" width="760" height="130" rx="12" fill="#18212c" stroke="#4c8dff"/>
  <text x="220" y="262" fill="#4c8dff" font-size="12" font-weight="700" font-family="Segoe UI,sans-serif">4 · TOOL  answer_corpus_question  (Naive RAG inside)</text>

  <rect x="220" y="280" width="120" height="64" rx="8" fill="#1c2530" stroke="#3a4656"/>
  <text x="280" y="308" text-anchor="middle" fill="#e8eef4" font-size="12" font-weight="600" font-family="Segoe UI,sans-serif">Embed</text>
  <text x="280" y="326" text-anchor="middle" fill="#8b9aab" font-size="10" font-family="Segoe UI,sans-serif">nomic-embed</text>

  <line x1="340" y1="312" x2="365" y2="312" stroke="#4c8dff" stroke-width="2" marker-end="url(#aB)"/>

  <rect x="365" y="280" width="120" height="64" rx="8" fill="#1c2530" stroke="#3a4656"/>
  <text x="425" y="308" text-anchor="middle" fill="#e8eef4" font-size="12" font-weight="600" font-family="Segoe UI,sans-serif">Retrieve</text>
  <text x="425" y="326" text-anchor="middle" fill="#8b9aab" font-size="10" font-family="Segoe UI,sans-serif">Qdrant papers</text>

  <line x1="485" y1="312" x2="510" y2="312" stroke="#4c8dff" stroke-width="2" marker-end="url(#aB)"/>

  <rect x="510" y="280" width="120" height="64" rx="8" fill="#1c2530" stroke="#3a4656"/>
  <text x="570" y="308" text-anchor="middle" fill="#e8eef4" font-size="12" font-weight="600" font-family="Segoe UI,sans-serif">Gate 2</text>
  <text x="570" y="326" text-anchor="middle" fill="#8b9aab" font-size="10" font-family="Segoe UI,sans-serif">Score OK?</text>

  <line x1="630" y1="312" x2="655" y2="312" stroke="#4c8dff" stroke-width="2" marker-end="url(#aB)"/>

  <rect x="655" y="280" width="140" height="64" rx="8" fill="#1c2530" stroke="#3a4656"/>
  <text x="725" y="308" text-anchor="middle" fill="#e8eef4" font-size="12" font-weight="600" font-family="Segoe UI,sans-serif">Generate</text>
  <text x="725" y="326" text-anchor="middle" fill="#8b9aab" font-size="10" font-family="Segoe UI,sans-serif">qwen2.5:7b</text>

  <line x1="795" y1="312" x2="820" y2="312" stroke="#4c8dff" stroke-width="2" marker-end="url(#aB)"/>

  <rect x="820" y="280" width="120" height="64" rx="8" fill="#1a2a3d" stroke="#4c8dff"/>
  <text x="880" y="308" text-anchor="middle" fill="#e8eef4" font-size="12" font-weight="600" font-family="Segoe UI,sans-serif">ToolMessage</text>
  <text x="880" y="326" text-anchor="middle" fill="#8b9aab" font-size="10" font-family="Segoe UI,sans-serif">AskResult JSON</text>

  <!-- Loop back arrow to agent -->
  <path d="M880 235 L880 210 L580 210 L580 195" fill="none" stroke="#7eb6ff" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#aLoop)"/>
  <text x="720" y="205" fill="#7eb6ff" font-size="11" font-family="Segoe UI,sans-serif">5 · result returns to agent</text>

  <!-- Out -->
  <line x1="580" y1="85" x2="580" y2="55" stroke="#4c8dff" stroke-width="2"/>
  <line x1="580" y1="55" x2="1000" y2="55" stroke="#4c8dff" stroke-width="2"/>
  <line x1="1000" y1="55" x2="1000" y2="140" stroke="#4c8dff" stroke-width="2" marker-end="url(#aB)"/>

  <rect x="980" y="140" width="160" height="80" rx="10" fill="#1c2530" stroke="#4c8dff"/>
  <text x="1060" y="172" text-anchor="middle" fill="#4c8dff" font-size="11" font-weight="700" font-family="Segoe UI,sans-serif">6</text>
  <text x="1060" y="192" text-anchor="middle" fill="#e8eef4" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">Parse → reply</text>
  <text x="1060" y="210" text-anchor="middle" fill="#8b9aab" font-size="10" font-family="Segoe UI,sans-serif">or 502 if skipped</text>

  <!-- Bottom callouts -->
  <rect x="40" y="400" width="360" height="90" rx="10" fill="#1c2530" stroke="#4c8dff"/>
  <text x="60" y="430" fill="#4c8dff" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">What makes this agentic</text>
  <text x="60" y="454" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">The model chooses to call the tool.</text>
  <text x="60" y="474" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">RAG is a capability — not a fixed pipeline.</text>

  <rect x="420" y="400" width="360" height="90" rx="10" fill="#1c2530" stroke="#d4a017"/>
  <text x="440" y="430" fill="#d4a017" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">LLM-as-a-judge?</text>
  <text x="440" y="454" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">Not on this path.</text>
  <text x="440" y="474" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">Offline demo suite only.</text>

  <rect x="800" y="400" width="340" height="90" rx="10" fill="#1c2530" stroke="#9b7cf0"/>
  <text x="820" y="430" fill="#9b7cf0" font-size="13" font-weight="600" font-family="Segoe UI,sans-serif">Summary store?</text>
  <text x="820" y="454" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">Not used on /ask.</text>
  <text x="820" y="474" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">Every ask re-retrieves + regenerates.</text>

  <text x="40" y="530" fill="#5b6b7c" font-size="12" font-family="Segoe UI,sans-serif">Code: agentic_rag/agent.py → invoke.ask_via_graph → app/main.py POST /ask</text>
</svg>
'''

ARCH_JUDGE = r'''
<svg viewBox="0 0 1180 540" width="1180" height="540" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="jB" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
      <path d="M0,0 L5,3 L0,6 Z" fill="#4c8dff"/>
    </marker>
    <marker id="jG" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
      <path d="M0,0 L5,3 L0,6 Z" fill="#3ecf8e"/>
    </marker>
    <marker id="jY" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
      <path d="M0,0 L5,3 L0,6 Z" fill="#d4a017"/>
    </marker>
  </defs>
  <rect width="1180" height="540" fill="#141b24" rx="8"/>
  <text x="40" y="34" fill="#6b7a8c" font-size="11" letter-spacing="2" font-family="Segoe UI,sans-serif">LOW-LEVEL · DEMO + LLM-AS-A-JUDGE</text>
  <text x="40" y="62" fill="#e8eef4" font-size="18" font-weight="600" font-family="Segoe UI,sans-serif">How evaluation scores are produced</text>

  <rect x="40" y="100" width="180" height="130" rx="12" fill="#1c2530" stroke="#d4a017" stroke-width="1.5"/>
  <text x="130" y="140" text-anchor="middle" fill="#d4a017" font-size="11" font-weight="700" font-family="Segoe UI,sans-serif">QUESTION</text>
  <text x="130" y="168" text-anchor="middle" fill="#e8eef4" font-size="16" font-weight="600" font-family="Segoe UI,sans-serif">D1 · D4 · E1…</text>
  <text x="130" y="196" text-anchor="middle" fill="#8b9aab" font-size="11" font-family="Segoe UI,sans-serif">demo-ab suite</text>

  <line x1="220" y1="145" x2="280" y2="125" stroke="#4c8dff" stroke-width="2" marker-end="url(#jB)"/>
  <line x1="220" y1="185" x2="280" y2="205" stroke="#3ecf8e" stroke-width="2" marker-end="url(#jG)"/>

  <rect x="280" y="95" width="230" height="60" rx="10" fill="#1c2530" stroke="#4c8dff" stroke-width="1.5"/>
  <text x="395" y="120" text-anchor="middle" fill="#4c8dff" font-size="12" font-weight="700" font-family="Segoe UI,sans-serif">NAIVE RAG</text>
  <text x="395" y="140" text-anchor="middle" fill="#dce6f0" font-size="12" font-family="Segoe UI,sans-serif">retrieve + qwen → answer A</text>

  <rect x="280" y="175" width="230" height="60" rx="10" fill="#1c2530" stroke="#3ecf8e" stroke-width="1.5"/>
  <text x="395" y="200" text-anchor="middle" fill="#3ecf8e" font-size="12" font-weight="700" font-family="Segoe UI,sans-serif">SENTENCE-WINDOW</text>
  <text x="395" y="220" text-anchor="middle" fill="#dce6f0" font-size="12" font-family="Segoe UI,sans-serif">retrieve + qwen → answer B</text>

  <line x1="510" y1="125" x2="570" y2="155" stroke="#4c8dff" stroke-width="2" marker-end="url(#jB)"/>
  <line x1="510" y1="205" x2="570" y2="175" stroke="#3ecf8e" stroke-width="2" marker-end="url(#jG)"/>

  <rect x="570" y="110" width="280" height="110" rx="12" fill="#2a2414" stroke="#d4a017" stroke-width="1.5"/>
  <text x="710" y="145" text-anchor="middle" fill="#d4a017" font-size="13" font-weight="700" font-family="Segoe UI,sans-serif">LLM-AS-A-JUDGE</text>
  <text x="710" y="170" text-anchor="middle" fill="#e8eef4" font-size="15" font-weight="600" font-family="Segoe UI,sans-serif">llama3.1:8b</text>
  <text x="710" y="195" text-anchor="middle" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">scores A and B separately</text>
  <text x="710" y="212" text-anchor="middle" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">G · C · A  (each 0–1)</text>

  <line x1="850" y1="165" x2="920" y2="165" stroke="#d4a017" stroke-width="2" marker-end="url(#jY)"/>

  <rect x="920" y="120" width="220" height="90" rx="12" fill="#1c2530" stroke="#d4a017" stroke-width="1.5"/>
  <text x="1030" y="155" text-anchor="middle" fill="#e8eef4" font-size="15" font-weight="600" font-family="Segoe UI,sans-serif">Winner</text>
  <text x="1030" y="180" text-anchor="middle" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">higher Σ = G+C+A</text>
  <text x="1030" y="198" text-anchor="middle" fill="#8b9aab" font-size="12" font-family="Segoe UI,sans-serif">+ top retrieval score</text>

  <rect x="40" y="290" width="540" height="200" rx="12" fill="#1c2530" stroke="#2f3b4a"/>
  <text x="60" y="325" fill="#e8eef4" font-size="14" font-weight="600" font-family="Segoe UI,sans-serif">Judge contract</text>
  <text x="60" y="358" fill="#8b9aab" font-size="13" font-family="Segoe UI,sans-serif">IN   question + contexts + answer</text>
  <text x="60" y="386" fill="#8b9aab" font-size="13" font-family="Segoe UI,sans-serif">OUT  groundedness · context relevance · answer relevance</text>
  <text x="60" y="420" fill="#d4a017" font-size="13" font-family="Segoe UI,sans-serif">Σ max = 3.0 · used for PPT charts</text>
  <text x="60" y="452" fill="#5b6b7c" font-size="12" font-family="Segoe UI,sans-serif">No store reuse — fresh answers + fresh judgments each run</text>

  <rect x="600" y="290" width="540" height="200" rx="12" fill="#1c2530" stroke="#2f3b4a"/>
  <text x="620" y="325" fill="#e8eef4" font-size="14" font-weight="600" font-family="Segoe UI,sans-serif">Why this exists</text>
  <text x="620" y="358" fill="#8b9aab" font-size="13" font-family="Segoe UI,sans-serif">Prove Naive RAG vs Sentence-retrieval window</text>
  <text x="620" y="386" fill="#8b9aab" font-size="13" font-family="Segoe UI,sans-serif">without hardcoding “B always wins”</text>
  <text x="620" y="420" fill="#8b9aab" font-size="13" font-family="Segoe UI,sans-serif">Chat stays on Naive RAG for latency / simplicity</text>
  <text x="620" y="452" fill="#5b6b7c" font-size="12" font-family="Segoe UI,sans-serif">scripts/compare_ask_paths.py --suite demo-ab</text>
</svg>
'''

ARCH_STORE = r'''
<svg viewBox="0 0 1180 480" width="1180" height="480" xmlns="http://www.w3.org/2000/svg">
  <rect width="1180" height="480" fill="#141b24" rx="8"/>
  <text x="40" y="34" fill="#6b7a8c" font-size="11" letter-spacing="2" font-family="Segoe UI,sans-serif">LOW-LEVEL · STORES</text>
  <text x="40" y="62" fill="#e8eef4" font-size="18" font-weight="600" font-family="Segoe UI,sans-serif">What is persisted — and what is always recomputed</text>

  <rect x="40" y="100" width="350" height="210" rx="12" fill="#1c2530" stroke="#9b7cf0" stroke-width="1.5"/>
  <rect x="40" y="100" width="350" height="40" rx="12" fill="#221a32"/>
  <rect x="40" y="124" width="350" height="16" fill="#221a32"/>
  <text x="215" y="128" text-anchor="middle" fill="#9b7cf0" font-size="13" font-weight="700" font-family="Segoe UI,sans-serif">SUMMARY STORE</text>
  <text x="60" y="170" fill="#e8eef4" font-size="14" font-family="Segoe UI,sans-serif">POST /summary → SQLite</text>
  <text x="60" y="200" fill="#8b9aab" font-size="13" font-family="Segoe UI,sans-serif">Found → DB read (no LLM)</text>
  <text x="60" y="226" fill="#8b9aab" font-size="13" font-family="Segoe UI,sans-serif">Missing → LLM → save row</text>
  <text x="60" y="268" fill="#5b6b7c" font-size="12" font-family="Segoe UI,sans-serif">Shared store · not per-user</text>

  <rect x="415" y="100" width="350" height="210" rx="12" fill="#1c2530" stroke="#9b7cf0" stroke-width="1.5"/>
  <rect x="415" y="100" width="350" height="40" rx="12" fill="#221a32"/>
  <rect x="415" y="124" width="350" height="16" fill="#221a32"/>
  <text x="590" y="128" text-anchor="middle" fill="#9b7cf0" font-size="13" font-weight="700" font-family="Segoe UI,sans-serif">METADATA LOOKUP</text>
  <text x="435" y="170" fill="#e8eef4" font-size="14" font-family="Segoe UI,sans-serif">GET /corpus</text>
  <text x="435" y="200" fill="#8b9aab" font-size="13" font-family="Segoe UI,sans-serif">In-memory by arXiv id</text>
  <text x="435" y="226" fill="#8b9aab" font-size="13" font-family="Segoe UI,sans-serif">Else → arXiv Atom API</text>
  <text x="435" y="268" fill="#5b6b7c" font-size="12" font-family="Segoe UI,sans-serif">Sources page / sidebar</text>

  <rect x="790" y="100" width="350" height="210" rx="12" fill="#241820" stroke="#e85d5d" stroke-width="1.5"/>
  <rect x="790" y="100" width="350" height="40" rx="12" fill="#321818"/>
  <rect x="790" y="124" width="350" height="16" fill="#321818"/>
  <text x="965" y="128" text-anchor="middle" fill="#e85d5d" font-size="13" font-weight="700" font-family="Segoe UI,sans-serif">ALWAYS FRESH</text>
  <text x="810" y="170" fill="#e8eef4" font-size="14" font-family="Segoe UI,sans-serif">POST /ask answers</text>
  <text x="810" y="200" fill="#e8eef4" font-size="14" font-family="Segoe UI,sans-serif">A/B demo answers</text>
  <text x="810" y="226" fill="#e8eef4" font-size="14" font-family="Segoe UI,sans-serif">LLM-as-a-judge scores</text>
  <text x="810" y="268" fill="#5b6b7c" font-size="12" font-family="Segoe UI,sans-serif">Recomputed every run</text>

  <rect x="40" y="340" width="1100" height="100" rx="12" fill="#18212c" stroke="#2f3b4a"/>
  <text x="60" y="380" fill="#e8eef4" font-size="15" font-weight="600" font-family="Segoe UI,sans-serif">Talking line</text>
  <text x="60" y="412" fill="#8b9aab" font-size="14" font-family="Segoe UI,sans-serif">“/summary saves finished results in SQLite and reads them back later. Chat answers and judge scores are always recomputed.”</text>
</svg>
'''

CSS = """
:root{--bg:#0b0f14;--slide:#151c25;--ink:#e8eef4;--muted:#8b9aab;--line:#2a3340;--a:#4c8dff;--b:#3ecf8e;--judge:#d4a017;--cache:#9b7cf0}
*{box-sizing:border-box}body{margin:0;font-family:"Segoe UI",system-ui,sans-serif;background:var(--bg);color:var(--ink);padding:24px}
.doc-title{max-width:1280px;margin:0 auto 4px;font-size:22px;font-weight:650}
.doc-title .seg{font-weight:650}
.doc-title .seg-arch{color:#4c8dff}
.doc-title .seg-stats{color:#3ecf8e}
.doc-title .seg-ex{color:#d4a017}
.doc-title .seg-learn{color:#9b7cf0}
.doc-title .seg-road{color:#ff6b8a}
.doc-title .dot{color:#5b6b7c;font-weight:500;margin:0 0.15em}
.doc-note{max-width:1280px;margin:0 auto 20px;color:var(--muted);font-size:14px;line-height:1.5}
.toc{max-width:1280px;margin:0 auto 28px;display:flex;flex-wrap:wrap;gap:8px}
.toc a{font-size:12px;color:var(--muted);text-decoration:none;border:1px solid var(--line);padding:6px 10px;border-radius:4px}
.toc a:hover{color:var(--ink);border-color:#4a5868}
.slide{width:1280px;margin:0 auto 36px;background:var(--slide);border:1px solid var(--line);border-radius:10px;padding:28px 36px 32px;min-height:700px}
.topbar{display:flex;justify-content:space-between;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5b6b7c;margin-bottom:10px}
h2{margin:0 0 10px;font-size:24px;font-weight:650;line-height:1.2}
h3{margin:12px 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:600}
.sub{color:var(--muted);font-size:13px;line-height:1.45;margin:0 0 10px}
.question{font-size:18px;font-weight:600;line-height:1.35;margin:0 0 6px}
.note{font-size:12px;color:#e6a23c;margin:0 0 10px}
.callout{margin-top:14px;padding:14px 16px;background:#1c2530;border-left:3px solid var(--judge);font-size:14px;line-height:1.45;color:var(--muted);border-radius:0 6px 6px 0}
.callout b{color:var(--ink)}
.qid{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
.pill{font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;padding:4px 10px;border:1px solid var(--line);border-radius:4px;color:var(--muted)}
.pill.broad{border-color:var(--a);color:var(--a)}.pill.boundary,.pill.equation{border-color:var(--b);color:var(--b)}
.pill.cross{border-color:var(--judge);color:var(--judge)}.pill.win-a{background:rgba(76,141,255,.18);color:var(--a);border-color:transparent}
.pill.win-b{background:rgba(62,207,142,.18);color:var(--b);border-color:transparent}
.scorebar{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}
.sc{background:#1c2530;border:1px solid var(--line);padding:12px;font-size:12px;color:var(--muted);line-height:1.45;border-radius:6px}
.sc.on{color:var(--ink)}.sc.on:first-child{border-color:var(--a)}.sc.on:last-child{border-color:var(--b)}
.papers-line{color:var(--ink)}.aid{color:var(--muted);font-size:11px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.col{background:#1c2530;border:1px solid var(--line);padding:12px;max-height:420px;overflow:auto;border-radius:6px}
.col.winner.a{border-color:var(--a)}.col.winner.b{border-color:var(--b)}
.method{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin-bottom:8px;color:var(--muted)}
.col.winner.a .method{color:var(--a)}.col.winner.b .method{color:var(--b)}
.src-box{background:#141b24;border:1px solid var(--line);padding:8px;margin-bottom:10px;border-radius:4px}
.src-label{font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-bottom:6px}
.src-list{margin:0;padding-left:18px;font-size:11px;line-height:1.35}
.answer{font-size:13px;line-height:1.5}.answer p{margin:0 0 8px}
.formula{background:#141b24;border:1px solid var(--judge);padding:12px;margin:0 0 12px;border-radius:6px}
.formula-title{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--judge);margin-bottom:8px}
.formula-body{font-family:Consolas,monospace;font-size:14px;line-height:1.55;margin-bottom:4px}
table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}
th,td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.model-grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin:12px 0}
.model-card{background:#1c2530;border:1px solid var(--line);padding:16px;border-radius:6px}
.model-role{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:6px}
.model-name{font-size:18px;font-weight:700}
.paper-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.type-grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
.paper-card,.type-card{background:#1c2530;border:1px solid var(--line);padding:14px;border-radius:6px}
.paper-short{font-weight:700;margin-bottom:4px}.paper-title{font-size:12px;color:var(--muted);line-height:1.35}
.type-card p{margin:8px 0 0;font-size:12px;color:var(--muted);line-height:1.4}
.models-strip{font-size:11px;color:var(--muted);margin:0 0 8px}.models-strip b{color:var(--ink)}
.chart-wrap{margin:10px 0 14px}.chart-title{font-size:14px;font-weight:600}.chart-sub{font-size:11px;color:var(--muted);margin-bottom:6px}
.legend{display:flex;gap:16px;flex-wrap:wrap;margin:0 0 12px;font-size:12px;color:var(--muted)}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px}
.svg-frame{margin-top:8px;overflow:hidden;border-radius:8px}
.takeaway-list,.roadmap-list{margin:12px 0 0;padding:0;list-style:none}
.takeaway-list li,.roadmap-list li{background:#1c2530;border:1px solid var(--line);border-radius:6px;padding:14px 16px;margin:0 0 10px;font-size:15px;line-height:1.45;color:var(--ink)}
.takeaway-list li b,.roadmap-list li b{color:var(--a)}
.roadmap-list li b{color:var(--b)}
"""


def load_items() -> list[dict]:
    clean_eq = json.loads((ROOT / "demo-ab-equation-answers-clean.json").read_text(encoding="utf-8"))
    full = json.loads((ROOT / "demo-ab-full-answers.json").read_text(encoding="utf-8"))
    eq = json.loads((ROOT / "demo-ab-equation-answers.json").read_text(encoding="utf-8"))
    src = {r["id"]: r for r in json.loads((ROOT / "demo-ab-source-papers.json").read_text(encoding="utf-8"))}

    items: list[dict] = []
    for row in full:
        j = D_JUDGE[row["id"]]
        s = src[row["id"]]
        leg = LEGEND[row["id"]]
        items.append(
            {
                **leg,
                "id": row["id"],
                "type": row["type"],
                "query": row["query"],
                "win": j["win"],
                "cross_paper": s["cross_paper"],
                "papers_focus": s["papers_focus"],
                "a": {
                    **row["method_a"],
                    "judge": j["a"],
                    "papers": s["method_a_papers"],
                    "sources": s["method_a_sources"],
                },
                "b": {
                    **row["method_b"],
                    "judge": j["b"],
                    "papers": s["method_b_papers"],
                    "sources": s["method_b_sources"],
                },
                "note": "",
            }
        )
    for row in eq:
        if row["id"] not in LEGEND:
            continue
        s = src[row["id"]]
        leg = LEGEND[row["id"]]
        ja, jb = row["method_a"]["judge"], row["method_b"]["judge"]
        clean = clean_eq[row["id"]]
        items.append(
            {
                **leg,
                "id": row["id"],
                "type": row["type"],
                "query": row["query"],
                "win": row["actual_winner"],
                "cross_paper": s["cross_paper"],
                "papers_focus": s["papers_focus"],
                "a": {
                    **row["method_a"],
                    "answer": clean["a"],
                    "judge": {
                        "g": ja["groundedness"],
                        "c": ja["context_relevance"],
                        "r": ja["answer_relevance"],
                        "sum": ja["sum"],
                    },
                    "papers": s["method_a_papers"],
                    "sources": s["method_a_sources"],
                },
                "b": {
                    **row["method_b"],
                    "answer": clean["b"],
                    "judge": {
                        "g": jb["groundedness"],
                        "c": jb["context_relevance"],
                        "r": jb["answer_relevance"],
                        "sum": jb["sum"],
                    },
                    "papers": s["method_b_papers"],
                    "sources": s["method_b_sources"],
                },
                "note": "Cleaned for demo clarity (same facts as live LLM answers).",
            }
        )
    return items


def build_q_slide(it: dict) -> str:
    win = it["win"]
    a, b = it["a"], it["b"]
    ja, jb = a["judge"], b["judge"]
    cross = (
        '<span class="pill cross">cross-paper</span>'
        if it["cross_paper"]
        else '<span class="pill single">single-paper</span>'
    )
    note = f'<p class="note">{esc(it["note"])}</p>' if it["note"] else ""
    formula = ""
    if it["id"] == "E1":
        formula = """<div class="formula"><div class="formula-title">Clean formula (DPR §3.2)</div>
        <div class="formula-body">L = −log [ e<sup>sim(q, p+)</sup> / ( e<sup>sim(q, p+)</sup> + Σ e<sup>sim(q, p−)</sup> ) ]</div>
        <div class="formula-body">sim(q, p) = E<sub>Q</sub>(q) · E<sub>P</sub>(p) &nbsp;(Eq. 1)</div></div>"""
    return f"""
<section class="slide" id="{it['id']}">
  <div class="topbar"><span>EVAL RESULTS</span><span>{it['code']}</span></div>
  <h2>{esc(it['code'])}: {esc(it['title'])}</h2>
  <div class="qid">
    <span class="pill {it['type']}">{it['type']}</span>{cross}
    <span class="pill">Focus: {esc(it['papers_focus'])}</span>
    <span class="pill win-{'a' if win == 'A' else 'b'}">Winner: {esc(win_name(win))}</span>
  </div>
  <p class="models-strip">Embed <b>{esc(MODELS['embed'])}</b> · Answer <b>{esc(MODELS['answer'])}</b> · Judge <b>{esc(MODELS['judge'])}</b></p>
  <h3>Question</h3>
  <p class="question">{esc(it['plain'])}</p>
  <p class="sub">Full prompt: {esc(it['query'])}</p>
  {note}{formula}
  <div class="scorebar">
    <div class="sc {'on' if win == 'A' else ''}"><b>{esc(LABEL_A)}</b><br/>score {a['top_score']} · G/C/R {ja['g']}/{ja['c']}/{ja['r']} · Σ {ja['sum']}<br/><span class="papers-line">Papers: {papers_html(a['papers'])}</span></div>
    <div class="sc {'on' if win == 'B' else ''}"><b>{esc(LABEL_B)}</b><br/>score {b['top_score']} · G/C/R {jb['g']}/{jb['c']}/{jb['r']} · Σ {jb['sum']}<br/><span class="papers-line">Papers: {papers_html(b['papers'])}</span></div>
  </div>
  <div class="cols">
    <div class="col {'winner a' if win == 'A' else ''}"><div class="method">{esc(LABEL_A)}</div><div class="src-box"><div class="src-label">Sources</div>{sources_list_html(a['sources'])}</div><div class="answer">{ans_html(a['answer'])}</div></div>
    <div class="col {'winner b' if win == 'B' else ''}"><div class="method">{esc(LABEL_B)}</div><div class="src-box"><div class="src-label">Sources</div>{sources_list_html(b['sources'])}</div><div class="answer">{ans_html(b['answer'])}</div></div>
  </div>
</section>"""


def main() -> None:
    items = load_items()
    cats = [it["id"] for it in items]

    overview_rows = ""
    for it in items:
        a_p = ", ".join(p["short"] for p in it["a"]["papers"]) or "—"
        b_p = ", ".join(p["short"] for p in it["b"]["papers"]) or "—"
        overview_rows += (
            f"<tr><td><b>{it['id']}</b><br/><span class='aid'>{esc(it['title'])}</span></td>"
            f"<td>{it['type']}</td><td>{'Cross-paper' if it['cross_paper'] else 'Single'}</td>"
            f"<td>{esc(it['papers_focus'])}</td><td>{esc(a_p)}</td><td>{esc(b_p)}</td></tr>"
        )

    legend_rows = ""
    for it in items:
        legend_rows += (
            f"<tr><td><b>{it['code']}</b></td><td>{esc(it['title'])}</td><td>{it['type']}</td>"
            f"<td>{'Cross-paper' if it['cross_paper'] else 'Single-paper'}</td>"
            f"<td>{esc(it['papers_focus'])}</td><td>{esc(it['plain'])}</td></tr>"
        )

    q_slides = "".join(build_q_slide(it) for it in items)

    page = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/>
<title>ArXiv — Core Architecture · Stats · Examples · Learnings · Future roadmap</title>
<style>{CSS}</style></head><body>
<h1 class="doc-title"><span class="seg seg-arch">ArXiv — Core Architecture</span><span class="dot"> · </span><span class="seg seg-stats">Stats</span><span class="dot"> · </span><span class="seg seg-ex">Examples</span><span class="dot"> · </span><span class="seg seg-learn">Learnings</span><span class="dot"> · </span><span class="seg seg-road">Future roadmap</span></h1>
<p class="doc-note">Product core: decide → retrieve → cite. Architecture, A/B scores, per-question examples, takeaways, and roadmap — one deck for PPT screenshots.</p>
<nav class="toc">
  <a href="#overview">1 Setup</a><a href="#legend">2 Question IDs</a>
  <a href="#arch-hl">3 Architecture</a><a href="#arch-ask">4 Chat flow</a>
  <a href="#arch-judge">5 Judge flow</a><a href="#arch-store">6 Stores</a>
  <a href="#charts">7 Charts</a><a href="#D1">8 Results D1–E3</a>
  <a href="#takeaways">9 Takeaways</a><a href="#roadmap">10 Roadmap</a>
</nav>

<section class="slide" id="overview">
  <div class="topbar"><span>SETUP</span><span>01</span></div>
  <h2>Models · papers · question types</h2>
  <div class="model-grid">
    <div class="model-card"><div class="model-role">Embedding</div><div class="model-name">{esc(MODELS['embed'])}</div></div>
    <div class="model-card"><div class="model-role">Answer generation</div><div class="model-name">{esc(MODELS['answer'])}</div></div>
    <div class="model-card"><div class="model-role">LLM-as-a-judge</div><div class="model-name">{esc(MODELS['judge'])}</div></div>
  </div>
  <h3>Papers</h3>
  <div class="paper-grid">
    <div class="paper-card"><div class="paper-short">DPR</div><div class="paper-title">Dense Passage Retrieval for Open-Domain Question Answering</div><div class="aid">2004.04906</div></div>
    <div class="paper-card"><div class="paper-short">RAG</div><div class="paper-title">Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks</div><div class="aid">2005.11401</div></div>
  </div>
  <h3>Question types</h3>
  <div class="type-grid">
    <div class="type-card"><span class="pill broad">broad D1–D2</span><p>Overview / compare. Expect <b>Naive RAG</b>. Cross-paper by design.</p></div>
    <div class="type-card"><span class="pill boundary">boundary D3–D4</span><p>Local span near a chunk cut. Expect <b>Sentence-retrieval window</b>.</p></div>
    <div class="type-card"><span class="pill equation">equation E1, E3</span><p>Specific loss / training formula from one paper.</p></div>
  </div>
  <p class="sub" style="margin-top:14px"><b>Cross-paper?</b> Yes — D1 &amp; D2. D1 retrieved both papers. D2 mostly DPR this run.</p>
  <table><thead><tr><th>Question</th><th>Type</th><th>Scope</th><th>Focus</th><th>{esc(LABEL_A)} hits</th><th>{esc(LABEL_B)} hits</th></tr></thead><tbody>{overview_rows}</tbody></table>
</section>

<section class="slide" id="legend">
  <div class="topbar"><span>LEGEND</span><span>02</span></div>
  <h2>What do D1, D2, E1… mean?</h2>
  <p class="sub"><b>D</b> = demo question · <b>E</b> = equation question. Codes are suite IDs, not paper sections.</p>
  <table><thead><tr><th>Code</th><th>Title</th><th>Type</th><th>Scope</th><th>Papers</th><th>Plain-English ask</th></tr></thead><tbody>{legend_rows}</tbody></table>
  <div class="callout"><b>Remember:</b> Broad → Naive RAG · Boundary → Sentence-retrieval window can win (D4 is the clearest win).</div>
</section>

<section class="slide" id="arch-hl">
  <div class="topbar"><span>ARCHITECTURE</span><span>03</span></div>
  <h2>High-level · agentic RAG (built)</h2>
  <p class="sub">Deep Agent is the center of production chat. Ingest, offline eval, and summary store support it — they are not peer “chat entrypoints.” Side paths today are candidate <b>tools</b> tomorrow.</p>
  <div class="legend"><span><i style="background:#4c8dff"></i>Deep Agent / tool</span><span><i style="background:#d4a017"></i>Offline judge</span><span><i style="background:#9b7cf0"></i>Summary store</span></div>
  <div class="svg-frame">{ARCH_HL}</div>
</section>

<section class="slide" id="arch-ask">
  <div class="topbar"><span>ARCHITECTURE</span><span>04</span></div>
  <h2>Low-level · agentic ask loop</h2>
  <p class="sub">Already live on POST /ask. The agent decides; Naive RAG runs only inside the tool.</p>
  <div class="svg-frame">{ARCH_ASK}</div>
</section>

<section class="slide" id="arch-judge">
  <div class="topbar"><span>ARCHITECTURE</span><span>05</span></div>
  <h2>Low-level · demo + LLM-as-a-judge</h2>
  <p class="sub">How PPT scores are produced.</p>
  <div class="svg-frame">{ARCH_JUDGE}</div>
</section>

<section class="slide" id="arch-store">
  <div class="topbar"><span>ARCHITECTURE</span><span>06</span></div>
  <h2>Low-level · stores</h2>
  <p class="sub">/summary persists finished results in SQLite (DB read later). Chat answers and judge scores are always recomputed.</p>
  <div class="svg-frame">{ARCH_STORE}</div>
  <div class="callout"><b>Talking line:</b> “We dual-ingest into two indexes. Chat uses Naive RAG. For evaluation we run both methods and score with LLM-as-a-judge. /summary saves results in SQLite — that is a DB lookup, not a chat cache.”</div>
</section>

<section class="slide" id="charts">
  <div class="topbar"><span>RESULTS</span><span>07</span></div>
  <h2>Scores by question</h2>
  <p class="sub">Blue = {esc(LABEL_A)} · Green = {esc(LABEL_B)} · Judge {esc(MODELS['judge'])}</p>
  {grouped_bars("LLM-as-a-judge sum (0–3)", [it["a"]["judge"]["sum"] for it in items], [it["b"]["judge"]["sum"] for it in items], cats, 3.0, f"Higher = better · {MODELS['judge']}")}
  {grouped_bars("Top retrieval score", [it["a"]["top_score"] for it in items], [it["b"]["top_score"] for it in items], cats, 1.0, f"Embed {MODELS['embed']}")}
</section>

{q_slides}

<section class="slide" id="takeaways">
  <div class="topbar"><span>TAKEAWAYS</span><span>09</span></div>
  <h2>What we learned building this</h2>
  <p class="sub">Demo pointers from LESSONS.md — valuable for anyone shipping local RAG.</p>
  <ul class="takeaway-list">
    <li><b>Bound inputs at the boundary.</b> Embedding models have context limits — guard length where text enters, not where the API fails.</li>
    <li><b>Idempotent ingest = free crash recovery.</b> Deterministic chunk IDs + upserts mean a failed run is fixed by re-running.</li>
    <li><b>Structure before you chunk.</b> A bad section parser poisons every later stage (chunk → embed → retrieve).</li>
    <li><b>Gate thresholds are per-index.</b> Method A and Method B score on different scales — one cutoff cannot serve both.</li>
    <li><b>Reuse provider clients; don’t swallow network errors.</b> Per-request Ollama clients and blank <code>except</code> caused intermittent 500s.</li>
    <li><b>Retrieval is query-sensitive.</b> Keep the user’s question; optionally expand + merge. Don’t let an unreliable model rewrite be the only search string.</li>
  </ul>
  <div class="callout"><b>One-liner:</b> “Decide to call the tool” and “what string to retrieve with” are different jobs — design both deliberately.</div>
</section>

<section class="slide" id="roadmap">
  <div class="topbar"><span>ROADMAP</span><span>10</span></div>
  <h2>What’s next</h2>
  <p class="sub">From future-roadmap.md — short list for listeners.</p>
  <ul class="roadmap-list">
    <li><b>Token streaming (#22).</b> Live tokens in chat (agent → backend → UI) — work on a dedicated branch.</li>
    <li><b>Session memory.</b> Pass recent thread messages into the agent so follow-ups work.</li>
    <li><b>Richer tool belt.</b> Side paths on the architecture slides (summary store, corpus list, maybe Method B) become tools the LLM chooses when to use — same mental model as today’s corpus QA tool.</li>
    <li><b>Eval as CI / admin.</b> Keep A/B + judge off the hot chat path; promote the script to batch/CI.</li>
    <li><b>Durable history + auth.</b> Persist exchanges and identity when the product needs personal memory.</li>
  </ul>
  <div class="callout"><b>Talking line:</b> “What you see as side paths today are tomorrow’s tools — the agent grows a toolbox, not a second chat app.”</div>
</section>
</body></html>"""

    out = ROOT / "demo-ab-unified.html"
    out.write_text(page, encoding="utf-8")

    redirect = """<!DOCTYPE html><html><head><meta charset="utf-8"/>
<meta http-equiv="refresh" content="0; url=demo-ab-unified.html"/>
<title>Moved → ArXivRAG Core deck</title></head>
<body style="font-family:Segoe UI,sans-serif;background:#0b0f14;color:#e8eef4;padding:40px">
<p>This deck was merged into <a style="color:#4c8dff" href="demo-ab-unified.html">demo-ab-unified.html</a> (ArXivRAG Core — Architecture · Stats · Examples · Learnings).</p>
</body></html>"""
    (ROOT / "demo-ab-qa-scores.html").write_text(redirect, encoding="utf-8")
    (ROOT / "agent-service-architecture-flow.html").write_text(redirect, encoding="utf-8")
    print(f"Wrote {out}")
    print("Old decks still redirect to demo-ab-unified.html")


if __name__ == "__main__":
    main()
