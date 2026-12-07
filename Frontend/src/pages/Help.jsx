import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronDown, Search, Sparkles, Send, Loader2, Rocket, Github, Triangle,
  ShieldCheck, Gauge, BookOpen, Mail, MessageSquare, LifeBuoy, Plus, Trash2, History
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import Markdown from "../components/Markdown";
import { helpApi } from "../services/api";
import "./Help.css";

const CATEGORIES = [
  { id: "start", label: "Getting started", icon: Rocket },
  { id: "github", label: "GitHub", icon: Github },
  { id: "vercel", label: "Vercel", icon: Triangle },
  { id: "ai", label: "AI & limits", icon: Gauge },
  { id: "account", label: "Account & security", icon: ShieldCheck }
];

const FAQ = [
  ["start", "What is Code Architect?", "Code Architect turns a project description into a working codebase. You can review and edit the files in the browser workspace, ask the AI assistant for changes, push the code to GitHub and deploy it to Vercel."],
  ["start", "How do I create a project?", "Open Create Project, describe what you want to build (optionally let AI analyse the prompt), confirm the technology stack and click Generate. Files are saved to your workspace as they are generated."],
  ["start", "How do I edit generated code?", "Open a project and choose Open Code Workspace. Select a file, click Edit, make your changes and Save. The AI Assistant panel can explain code or propose edits — nothing changes until you click Apply."],
  ["start", "How do I change how many projects I see per page?", "On My Projects, GitHub Integration or Vercel Deployment, use the page-size menu next to Sort to show 4, 8, 16 or all projects."],
  ["github", "How do I connect GitHub?", "Create a GitHub personal access token with the repo scope, then save it under Account Settings → GitHub. It is encrypted before it is stored."],
  ["github", "Which branch does a push go to?", "The first push creates a private repository. After that, Push Changes lets you pick a branch. Push & Deploy always uses the repository's default branch."],
  ["github", "How do I change the default branch?", "Open Manage Git, find the branch under Available branches and click Set as default. Confirm the dialog. Future one-click pushes and Vercel deployments use that branch."],
  ["vercel", "How do I deploy to Vercel?", "Save a Vercel access token under Account Settings → Vercel, push the project to GitHub, then open Manage Deployment and click Deploy Project. Status updates automatically until the deployment is live."],
  ["vercel", "What does Push & Deploy do?", "On the project page, Push & Deploy pushes your latest files to the default GitHub branch and immediately starts a Vercel deployment from it, then tracks it until it is live or fails."],
  ["vercel", "My deployment failed. What now?", "Open Manage Deployment to see the error, fix the code in the workspace (the AI assistant can help), then use Retry Deployment."],
  ["ai", "What happens when the AI limit is reached?", "If your Gemini quota is exhausted or the key is invalid, a dialog asks for a Gemini API key and retries automatically. If a response is cut off, it asks for a higher AI output token limit. If you skip, a banner links you to the exact setting."],
  ["ai", "Can I use my own Gemini API key?", "Yes. Save it under Account Settings → Google Gemini. Your key is used for all your AI requests; the server key is only a fallback."],
  ["account", "I forgot my password.", "Click Forgot password? on the login page and enter your email. You will receive a single-use reset link that expires in 30 minutes."],
  ["account", "How do I change my password?", "Go to Account Settings → Change password. Enter your current password and a new one. All other sessions are signed out automatically."],
  ["account", "I didn't receive the verification email.", "Check spam, then use Resend on the login page. You can request a new link once a minute; each link expires after 24 hours."]
];

// Set VITE_SUPPORT_EMAIL in Frontend/.env to your real support inbox.
const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || "support@example.com";

const STARTERS = [
  "How do I deploy my project?",
  "Why did my push fail?",
  "How do I set a default branch?",
  "What is the AI token limit?"
];

export default function Help() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [open, setOpen] = useState(null);

  const [chat, setChat] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [loadingChat, setLoadingChat] = useState(true);
  const chatEnd = useRef(null);

  const unwrap = response => response?.data ?? response;

  async function loadConversations() {
    const list = unwrap(await helpApi.conversations());
    const items = Array.isArray(list) ? list : [];
    setConversations(items);
    return items;
  }

  async function openConversation(id) {
    setLoadingChat(true);
    try {
      const list = unwrap(await helpApi.messages(id));
      setChat((Array.isArray(list) ? list : []).map(({ role, content, error }) => ({ role, content, error })));
      setConversationId(id);
      setShowHistory(false);
    } catch {
      setChat([]);
      setConversationId(null);
    } finally {
      setLoadingChat(false);
    }
  }

  function newConversation() {
    setChat([]);
    setConversationId(null);
    setShowHistory(false);
  }

  async function deleteConversation(id) {
    try {
      await helpApi.deleteConversation(id);
      setConversations(current => current.filter(item => item.id !== id));
      if (id === conversationId) newConversation();
    } catch {
      // The list is refreshed on the next load; nothing to roll back.
    }
  }

  // Restore the most recent conversation after a reload or a new login.
  useEffect(() => {
    loadConversations()
      .then(items => (items.length ? openConversation(items[0].id) : setLoadingChat(false)))
      .catch(() => setLoadingChat(false));
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQ.filter(([cat, question, answer]) =>
      (category === "all" || cat === category) &&
      (!q || question.toLowerCase().includes(q) || answer.toLowerCase().includes(q))
    );
  }, [query, category]);

  useEffect(() => {
    // Scroll only the chat box, and only once a conversation exists (not on page load).
    const box = chatEnd.current?.parentElement;
    if (box && (chat.length || sending)) box.scrollTop = box.scrollHeight;
  }, [chat, sending]);

  async function ask(text = prompt) {
    const message = text.trim();
    if (!message || sending) return;
    setChat(current => [...current, { role: "user", content: message }]);
    setPrompt("");
    setSending(true);
    try {
      const response = await helpApi.chat({ message, conversationId });
      const result = unwrap(response);
      if (result?.conversationId) setConversationId(result.conversationId);
      setChat(current => [...current, { role: "assistant", content: result?.reply || "No answer received." }]);
      loadConversations().catch(() => {});
    } catch (error) {
      // A new conversation is saved even when the AI call fails; pick it up.
      if (!conversationId) {
        loadConversations().then(items => items[0] && setConversationId(items[0].id)).catch(() => {});
      }
      setChat(current => [...current, {
        role: "assistant",
        error: true,
        content: error.response?.data?.message || "The assistant is unavailable right now. Browse the FAQ or contact support."
      }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <PageHeader title="Help & Support" description="Guides, answers and an AI assistant for your Code Architect workspace." />

      <section className="help-hero panel">
        <div>
          <span className="eyebrow">SUPPORT CENTER</span>
          <h2>How can we help?</h2>
          <label className="help-search">
            <Search size={17} />
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search questions, e.g. “default branch”" />
          </label>
        </div>
        <div className="help-categories">
          {CATEGORIES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={category === id ? "active" : ""}
              onClick={() => setCategory(current => (current === id ? "all" : id))}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>
      </section>

      <div className="help-layout">
        <section className="panel help-faq">
          <div className="help-section-head">
            <h3><BookOpen size={17} /> Frequently asked questions</h3>
            <small>{results.length} {results.length === 1 ? "article" : "articles"}</small>
          </div>

          {results.length === 0 ? (
            <div className="help-empty">
              <Search size={22} />
              <b>No articles match “{query}”.</b>
              <span>Try different words or ask the AI assistant.</span>
            </div>
          ) : results.map(([cat, question, answer]) => (
            <div className={`faq-item ${open === question ? "open" : ""}`} key={question}>
              <button type="button" onClick={() => setOpen(open === question ? null : question)} aria-expanded={open === question}>
                <span>{question}</span>
                <ChevronDown size={16} />
              </button>
              {open === question && <p>{answer}</p>}
            </div>
          ))}
        </section>

        <aside className="panel help-assistant">
          <header>
            <div className="help-assistant-icon"><Sparkles size={17} /></div>
            <div>
              <b>AI Support Assistant</b>
              <small>Answers about using Code Architect</small>
            </div>
            <div className="help-chat-actions">
              {conversations.length > 0 && (
                <button type="button" className={`help-reset ${showHistory ? "active" : ""}`} onClick={() => setShowHistory(value => !value)} title="Past conversations" aria-label="Past conversations" aria-expanded={showHistory}>
                  <History size={15} />
                </button>
              )}
              {(chat.length > 0 || conversationId) && (
                <button type="button" className="help-reset" onClick={newConversation} title="New conversation" aria-label="New conversation">
                  <Plus size={15} />
                </button>
              )}
            </div>
          </header>

          {showHistory && (
            <ul className="help-conversations">
              {conversations.map(item => (
                <li key={item.id} className={item.id === conversationId ? "active" : ""}>
                  <button type="button" className="help-conversation-open" onClick={() => openConversation(item.id)}>
                    <span>{item.title}</span>
                    <small>{new Date(item.updatedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</small>
                  </button>
                  <button type="button" className="help-conversation-delete" onClick={() => deleteConversation(item.id)} title="Delete conversation" aria-label={`Delete conversation ${item.title}`}>
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="help-chat">
            {loadingChat && chat.length === 0 && (
              <div className="help-chat-welcome"><Loader2 size={18} className="spin" /><p>Loading your conversation…</p></div>
            )}
            {!loadingChat && chat.length === 0 && (
              <div className="help-chat-welcome">
                <MessageSquare size={20} />
                <p>Ask anything about projects, GitHub, Vercel or your account.</p>
                {STARTERS.map(item => (
                  <button key={item} type="button" onClick={() => ask(item)}>{item}</button>
                ))}
              </div>
            )}
            {chat.map((item, index) => (
              <div key={index} className={`help-msg ${item.role} ${item.error ? "error" : ""}`}>
                {item.role === "assistant" && !item.error ? <Markdown text={item.content} /> : <p>{item.content}</p>}
              </div>
            ))}
            {sending && <div className="help-msg assistant typing"><span /><span /><span /></div>}
            <div ref={chatEnd} />
          </div>

          <form className="help-input" onSubmit={event => { event.preventDefault(); ask(); }}>
            <textarea
              rows={2}
              value={prompt}
              maxLength={4000}
              onChange={event => setPrompt(event.target.value)}
              onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); ask(); } }}
              placeholder="Ask a question…"
            />
            <button className="button primary" disabled={sending || !prompt.trim()} aria-label="Send">
              {sending ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
            </button>
          </form>
          <small className="help-disclaimer">Never share passwords or tokens in chat.</small>
        </aside>
      </div>

      <section className="help-contact">
        <article className="panel">
          <Mail size={19} />
          <div><b>Email support</b><span>We reply within one business day.</span></div>
          <a className="button secondary" href={`mailto:${SUPPORT_EMAIL}?subject=Code%20Architect%20support`}>Contact us</a>
        </article>
        <article className="panel">
          <ShieldCheck size={19} />
          <div><b>Account & security</b><span>Password, verification and credentials.</span></div>
          <Link className="button secondary" to="/settings">Open settings</Link>
        </article>
        <article className="panel">
          <LifeBuoy size={19} />
          <div><b>Report a problem</b><span>Include the project name and what you saw.</span></div>
          <a className="button secondary" href={`mailto:${SUPPORT_EMAIL}?subject=Bug%20report`}>Report issue</a>
        </article>
      </section>
    </>
  );
}
