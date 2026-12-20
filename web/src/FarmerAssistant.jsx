import { useEffect, useRef, useState } from "react";
import { apiUrl } from "./api";
import { normalizeAssistantErrorDetail } from "./assistantErrors";

function BotIcon({ size = 25 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M8 12h.1M16 12h.1M9 16h6M2 11v5M22 11v5"/><circle cx="12" cy="3" r="1"/></svg>;
}

function renderInline(text, keyPrefix) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={`${keyPrefix}-${index}`}>{part.slice(2, -2)}</strong>
      : part,
  );
}

function renderAnswer(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  for (let index = 0; index < lines.length;) {
    if (lines[index].trim().startsWith("|")) {
      const rows = [];
      while (index < lines.length && lines[index].trim().startsWith("|")) {
        const cells = lines[index].trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => cell.trim());
        if (!cells.every(cell => /^:?-{2,}:?$/.test(cell))) rows.push(cells);
        index += 1;
      }
      if (rows.length) blocks.push(<div className="chat-table-scroll" key={`table-${index}`}><table className="chat-table"><tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => {
        const Cell = rowIndex === 0 ? "th" : "td";
        return <Cell key={cellIndex}>{renderInline(cell, `table-${index}-${rowIndex}-${cellIndex}`)}</Cell>;
      })}</tr>)}</tbody></table></div>);
      continue;
    }
    const line = lines[index].trim();
    index += 1;
    if (!line) continue;
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) blocks.push(<strong className="chat-answer-heading" key={`heading-${index}`}>{renderInline(heading[2], `heading-${index}`)}</strong>);
    else if (/^[-*]\s+/.test(line)) blocks.push(<div className="chat-answer-bullet" key={`bullet-${index}`}>• {renderInline(line.replace(/^[-*]\s+/, ""), `bullet-${index}`)}</div>);
    else blocks.push(<span className="chat-answer-line" key={`line-${index}`}>{renderInline(line, `line-${index}`)}</span>);
  }
  return blocks;
}

export default function FarmerAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([{ id: "welcome", role: "assistant", text: "Hello! I can share general farming information. Include your crop, location, and growth stage when relevant." }]);
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, loading, isOpen]);

  async function ask(event) {
    event.preventDefault();
    const asked = question.trim();
    if (!asked || loading) return;
    setMessages(current => [...current, { id: `${Date.now()}-q`, role: "user", text: asked }]);
    setQuestion("");
    setLoading(true);
    try {
      const response = await fetch(apiUrl("/assistant"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: asked }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(normalizeAssistantErrorDetail(data?.detail));
      if (typeof data?.answer !== "string" || !data.answer.trim()) throw new Error("The assistant returned an empty answer. Please try again.");
      setMessages(current => [...current, { id: `${Date.now()}-a`, role: "assistant", text: data.answer }]);
    } catch (error) {
      setMessages(current => [...current, { id: `${Date.now()}-e`, role: "error", text: error.message || "Could not connect to the advisory service." }]);
    } finally { setLoading(false); }
  }

  return <>
    {!isOpen && <div className="assistant-tooltip"><strong>Need a hand?</strong>Ask AgriSmart about farming</div>}
    <button className="assistant-launcher" aria-label={isOpen ? "Close AgriSmart assistant" : "Open AgriSmart assistant"} aria-expanded={isOpen} onClick={() => setIsOpen(value => !value)}><BotIcon/><span className="assistant-badge"/></button>
    {isOpen && <section className="assistant-panel" aria-label="AI Farmer Assistant">
      <header className="assistant-header"><span className="assistant-avatar"><BotIcon size={22}/></span><span className="assistant-header-copy"><strong>AgriSmart assistant</strong><small><span className="assistant-status-dot"/> General farming information</small></span><button className="assistant-window-close" aria-label="Minimize assistant" onClick={() => setIsOpen(false)}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14"/></svg></button></header>
      <div className="assistant-messages" aria-live="polite">{messages.map(message => <div key={message.id} className={`chat-message ${message.role === "user" ? "user" : message.role === "error" ? "error" : ""}`}>{message.role === "assistant" ? renderAnswer(message.text) : message.text}</div>)}{loading && <p className="chat-loading" role="status">Preparing a response…</p>}<div ref={endRef}/></div>
      <form className="assistant-form" onSubmit={ask}><label className="sr-only" htmlFor="assistant-question">Ask a farming question</label><textarea id="assistant-question" rows="1" maxLength="2000" value={question} onChange={event => setQuestion(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder="Ask a farming question…" disabled={loading}/><button className="assistant-send" type="submit" disabled={loading || !question.trim()} aria-label="Send question"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg></button></form>
      <div className="assistant-disclaimer">General information only. Check local guidance for high-risk decisions.</div>
    </section>}
  </>;
}
