"use client";

import { useMemo, useState } from "react";
import {
  Badge,
  Card,
  Empty,
  Icon,
  Loading,
  Notice,
  SearchBox,
  Stat,
  api,
  dateTime,
  errorText,
  statusLabel,
  timeAgo,
  toneForStatus,
  useApi,
} from "@/components/admin/ui";

type Reply = { at: string; by: string; body: string };

type Message = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: "NEW" | "READ" | "CLOSED";
  createdAt: string;
  replies?: Reply[];
  repliedAt?: string;
};

type Payload = {
  messages: Message[];
  counts: { all: number; new: number; read: number; closed: number };
};

export default function Support() {
  const { data, error, loading, reload } = useApi<Payload>("/api/admin/support");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const messages = data?.messages || [];
  const counts = data?.counts;

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return messages.filter(message => {
      if (filter && message.status !== filter) return false;
      if (!term) return true;
      return [message.name, message.email, message.subject, message.message].join(" ").toLowerCase().includes(term);
    });
  }, [messages, query, filter]);

  const active = messages.find(message => message.id === activeId) || (rows.length ? rows[0] : null);

  async function patch(body: Record<string, unknown>, message: string, quiet = false) {
    if (!quiet) setBusy(true);
    try {
      await api("/api/admin/support", { method: "PATCH", json: body });
      if (!quiet) setNotice(message);
      await reload();
    } catch (cause) {
      if (!quiet) setNotice(errorText(cause));
    } finally {
      if (!quiet) setBusy(false);
    }
  }

  function open(message: Message) {
    setActiveId(message.id);
    setReply("");
    setNotice("");
    if (message.status === "NEW") void patch({ id: message.id, action: "read" }, "Marked read.", true);
  }

  async function send() {
    if (!active) return;
    if (reply.trim().length < 2) {
      setNotice("Write a reply before sending.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/admin/support", { method: "PATCH", json: { id: active.id, action: "reply", reply: reply.trim() } });
      setReply("");
      setNotice(`Reply added to ${active.name}'s conversation.`);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <Loading label="Loading the inbox" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          Messages from the storefront contact form. Replies are stored on the message so the team keeps one shared
          history; nothing is sent by email until an email provider is configured.
        </p>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>
      </div>

      {notice ? <Notice kind={/failed|error|cannot|write|exist/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}

      <div className="adm-stats">
        <Stat label="New" value={counts?.new || 0} icon="mail" foot="Waiting for a first reply" />
        <Stat label="Answered" value={counts?.read || 0} icon="chat" foot="Open conversations" />
        <Stat label="Closed" value={counts?.closed || 0} icon="check" foot="Resolved threads" />
        <Stat label="All messages" value={counts?.all || 0} icon="users" foot="Since the store opened" />
      </div>

      <div className="adm-toolbar">
        <SearchBox value={query} onChange={setQuery} placeholder="Name, email, subject…" />
        <div className="adm-tabs">
          {[
            ["", "All"],
            ["NEW", "New"],
            ["READ", "Answered"],
            ["CLOSED", "Closed"],
          ].map(([value, label]) => (
            <button key={value} type="button" className={`adm-tab ${filter === value ? "is-active" : ""}`} onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {messages.length ? (
        <div className="adm-inbox">
          <Card title="Inbox" subtitle={`${rows.length} of ${messages.length}`} bodyClassName="" className="adm-inbox-list">
            {rows.length ? (
              rows.map(message => (
                <button
                  key={message.id}
                  type="button"
                  className={`adm-msg ${active?.id === message.id ? "is-active" : ""}`}
                  onClick={() => open(message)}
                >
                  <div className="adm-msg-top">
                    <span className="adm-msg-name">{message.name}</span>
                    <span className="adm-right">
                      <Badge tone={toneForStatus(message.status)}>{statusLabel(message.status)}</Badge>
                    </span>
                  </div>
                  <div className="adm-msg-subject">{message.subject}</div>
                  <div className="adm-msg-preview">{message.message}</div>
                  <div className="adm-msg-meta">
                    <span>{message.email}</span>
                    <span>{timeAgo(message.createdAt)}</span>
                  </div>
                </button>
              ))
            ) : (
              <div className="adm-empty" style={{ padding: "26px 14px" }}>
                <div className="adm-empty-title">Nothing matches</div>
                <p className="adm-empty-text">Clear the search or status filter.</p>
              </div>
            )}
          </Card>

          {active ? (
            <div className="adm-stack">
              <Card
                title={active.subject}
                subtitle={
                  <span className="adm-inline">
                    {active.name} · {active.email}
                    <Badge tone={toneForStatus(active.status)}>{statusLabel(active.status)}</Badge>
                  </span>
                }
                tools={
                  <div className="adm-inline">
                    {active.status !== "CLOSED" ? (
                      <button type="button" className="adm-btn sm ghost" onClick={() => void patch({ id: active.id, action: "close" }, "Conversation closed.")} disabled={busy}>
                        <Icon name="check" size={12} /> Close
                      </button>
                    ) : (
                      <button type="button" className="adm-btn sm ghost" onClick={() => void patch({ id: active.id, action: "reopen" }, "Conversation reopened.")} disabled={busy}>
                        <Icon name="refresh" size={12} /> Reopen
                      </button>
                    )}
                  </div>
                }
              >
                <div className="adm-thread">
                  <div className="adm-bubble">
                    <div className="adm-bubble-meta">
                      <span>{active.name}</span>
                      <span>{dateTime(active.createdAt)}</span>
                    </div>
                    {active.message}
                  </div>
                  {(active.replies || []).map((entry, index) => (
                    <div className="adm-bubble mine" key={index}>
                      <div className="adm-bubble-meta">
                        <span>ROUO team · {entry.by}</span>
                        <span>{dateTime(entry.at)}</span>
                      </div>
                      {entry.body}
                    </div>
                  ))}
                </div>

                <div className="adm-divider" style={{ margin: "16px 0" }} />

                <label className="adm-label" htmlFor="support-reply">
                  Reply
                </label>
                <textarea
                  id="support-reply"
                  className="adm-textarea"
                  style={{ marginTop: 6 }}
                  value={reply}
                  onChange={event => setReply(event.target.value)}
                  placeholder={`Write to ${active.name}…`}
                  maxLength={3000}
                />
                <div className="adm-inline" style={{ marginTop: 10 }}>
                  <span className="adm-mini">{reply.length} / 3000</span>
                  <div className="adm-right adm-inline">
                    <a className="adm-btn ghost sm" href={`mailto:${active.email}?subject=${encodeURIComponent(`Re: ${active.subject}`)}`}>
                      <Icon name="mail" size={12} /> Email client
                    </a>
                    <button type="button" className="adm-btn sm" onClick={() => void send()} disabled={busy || reply.trim().length < 2}>
                      <Icon name="send" size={12} /> {busy ? "Saving…" : "Add reply"}
                    </button>
                  </div>
                </div>
              </Card>

              <Card title="Customer" bodyClassName="">
                <dl className="adm-kv" style={{ padding: "0 18px 18px" }}>
                  <dt>Name</dt>
                  <dd>{active.name}</dd>
                  <dt>Email</dt>
                  <dd>{active.email}</dd>
                  <dt>Phone</dt>
                  <dd>{active.phone || "Not provided"}</dd>
                  <dt>Received</dt>
                  <dd>{dateTime(active.createdAt)}</dd>
                  <dt>Reference</dt>
                  <dd>{active.id}</dd>
                  {active.repliedAt ? (
                    <>
                      <dt>Last reply</dt>
                      <dd>{dateTime(active.repliedAt)}</dd>
                    </>
                  ) : null}
                </dl>
              </Card>
            </div>
          ) : null}
        </div>
      ) : (
        <Empty
          icon="chat"
          title="No messages yet"
          text="Messages sent through the storefront contact form arrive here with a new-message count."
        />
      )}
    </>
  );
}
