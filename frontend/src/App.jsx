import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  HardHat,
  Building2,
  LayoutDashboard,
  MessageSquareText,
  Files,
  Users,
  ChartNoAxesCombined,
  Settings,
  Search,
  Bell,
  Plus,
  Upload,
  FileText,
  Clock3,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  ChevronRight,
  Send,
  Paperclip,
  ThumbsUp,
  ThumbsDown,
  LogOut,
  Menu,
  X,
  ExternalLink,
  CalendarDays,
  Database,
  Activity,
  LockKeyhole,
  Eye,
  EyeOff,
} from 'lucide-react';
import { api, logout } from './api';
const fmt = (d) => (d ? new Date(d).toLocaleDateString() : '—');
function Login({ onLogin }) {
  const [email, setEmail] = useState('admin@roadiq.local'),
    [password, setPassword] = useState('ChangeMe123!'),
    [show, setShow] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/auth/login', { email, password });
      localStorage.setItem('roadiq_token', data.token);
      localStorage.setItem('roadiq_user', JSON.stringify(data.user));
      onLogin(data.user);
    } catch (e) {
      setError(e.response?.data?.error || 'Unable to sign in');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-shell">
      <div className="login-art">
        <div className="brand">
          <div className="brand-mark">R</div>
          <span>
            Road<span className="brand-accent">IQ</span>
          </span>
        </div>
        <div className="art-copy">
          <div className="eyebrow">PROJECT DOCUMENT INTELLIGENCE</div>
          <h1>
            Every project decision,
            <br />
            <em>grounded in evidence.</em>
          </h1>
          <p>
            One intelligent workspace for road project documents, technical
            clauses, amendments and site decisions.
          </p>
          <div className="art-stats">
            <div>
              <b>01</b>
              <span>Find the right clause</span>
            </div>
            <div>
              <b>02</b>
              <span>Verify the latest rule</span>
            </div>
            <div>
              <b>03</b>
              <span>Act with confidence</span>
            </div>
          </div>
        </div>
        <div className="road-lines">
          <i />
          <i />
          <i />
        </div>
        <div className="art-foot">
          SECURE ENGINEERING KNOWLEDGE PLATFORM <span>© 2026 ROADIQ</span>
        </div>
      </div>
      <div className="login-panel">
        <div className="login-card">
          <div className="mobile-brand brand">
            <div className="brand-mark">R</div>
            <span>
              Road<span className="brand-accent">IQ</span>
            </span>
          </div>
          <div className="eyebrow">WELCOME BACK</div>
          <h2>Sign in to RoadIQ</h2>
          <p className="muted">Access your project's trusted knowledge base.</p>
          <form onSubmit={submit}>
            <label>Work email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <label>Password</label>
            <div className="password-wrap">
              <input
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {error && <div className="error-note">{error}</div>}
            <button className="primary-btn wide" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in securely'}{' '}
              <ArrowUpRight size={17} />
            </button>
          </form>
          <div className="secure-note">
            <LockKeyhole size={14} /> Protected by role-based access control
          </div>
          <div className="demo-note">
            <b>Demo administrator</b>
            <span>admin@roadiq.local · ChangeMe123!</span>
            <small>Change this password after your first login.</small>
          </div>
        </div>
      </div>
    </div>
  );
}
function App() {
  const [user, setUser] = useState(() => {
      try {
        return JSON.parse(localStorage.getItem('roadiq_user'));
      } catch {
        return null;
      }
    }),
    [page, setPage] = useState('Overview'),
    [docs, setDocs] = useState([]),
    [users, setUsers] = useState([]),
    [feedback, setFeedback] = useState([]),
    [mobile, setMobile] = useState(false),
    [query, setQuery] = useState(''),
    [messages, setMessages] = useState([]),
    [conversation, setConversation] = useState(null),
    [busy, setBusy] = useState(false),
    [pdf, setPdf] = useState(null),
    [toast, setToast] = useState('');
  const notify = (t) => {
    setToast(t);
    setTimeout(() => setToast(''), 3500);
  };
  async function load() {
    try {
      const d = await api.get('/documents');
      setDocs(d.data.documents);
    } catch {}
    if (user?.role === 'admin') {
      try {
        setUsers((await api.get('/auth/users')).data.users);
        setFeedback((await api.get('/chat/feedback')).data.feedback);
      } catch {}
    }
  }
  useEffect(() => {
    if (user) load();
  }, [user]);
  if (!user) return <Login onLogin={setUser} />;
  const isAdmin = user.role === 'admin',
    isHO = user.role === 'head_office';
  const nav = [
    [
      'WORKSPACE',
      [
        ['Overview', LayoutDashboard],
        ['AI Assistant', MessageSquareText],
        ['Documents', Files],
      ],
    ],
    [
      'MANAGEMENT',
      isAdmin
        ? [
            ['User Management', Users],
            ['Feedback', Activity],
            ['Analytics', ChartNoAxesCombined],
          ]
        : [],
    ],
  ];
  async function ask(e) {
    e?.preventDefault();
    if (!query.trim() || busy) return;
    const q = query.trim();
    setQuery('');
    const next = [
      ...messages,
      { role: 'user', content: q },
      { role: 'assistant', content: '', citations: [], loading: true },
    ];
    setMessages(next);
    setBusy(true);
    try {
      const token = localStorage.getItem('roadiq_token');
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || 'http://localhost:4000/api'}/chat`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            question: q,
            conversationId: conversation,
            history: messages,
          }),
        },
      );
      if (!response.ok) {
        const er = await response.json();
        throw Error(er.error || 'Request failed');
      }
      if (
        !response.headers.get('content-type')?.includes('text/event-stream')
      ) {
        const data = await response.json();
        setConversation(data.conversationId || conversation);
        setMessages((m) => {
          const a = [...m];
          a[a.length - 1] = {
            ...a[a.length - 1],
            content: data.answer || 'No answer returned.',
            citations: data.citations || [],
            closest: data.closest || [],
            loading: false,
          };
          return a;
        });
        return;
      }
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let buf = '',
        answer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop() || '';
        for (const part of parts) {
          const line = part.split('\n').find((x) => x.startsWith('data: '));
          if (!line) continue;
          const data = JSON.parse(line.slice(6));
          if (data.type === 'token') {
            answer += data.content;
            setMessages((m) => {
              const a = [...m];
              a[a.length - 1] = { ...a[a.length - 1], content: answer };
              return a;
            });
          }
          if (data.type === 'done') {
            setConversation(data.conversationId);
            setMessages((m) => {
              const a = [...m];
              a[a.length - 1] = {
                ...a[a.length - 1],
                content: answer,
                citations: data.citations,
                closest: data.closest,
                loading: false,
              };
              return a;
            });
          }
          if (data.type === 'error') throw Error(data.message);
        }
      }
    } catch (e) {
      setMessages((m) => {
        const a = [...m];
        a[a.length - 1] = {
          ...a[a.length - 1],
          content: `I couldn't complete that request: ${e.message}`,
          loading: false,
        };
        return a;
      });
    } finally {
      setBusy(false);
    }
  }
  async function uploadDoc(e) {
    e.preventDefault();
    const f = e.target;
    const fd = new FormData(f);
    try {
      await api.post('/documents', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      f.reset();
      notify('Document uploaded. Background indexing has started.');
      load();
    } catch (e) {
      notify(e.response?.data?.error || 'Upload failed');
    }
  }
  async function feedbackFor(m, rating) {
    try {
      await api.post('/chat/feedback', {
        question: messages[m - 1]?.content || '',
        answer: m.content,
        rating,
      });
      notify('Thanks for your feedback.');
    } catch {
      notify('Could not submit feedback');
    }
  }
  function openPdf(c) {
    setPdf(c);
  }
  if (pdf) return <PdfViewer citation={pdf} onClose={() => setPdf(null)} />;
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobile ? 'open' : ''}`}>
        <div className="side-brand">
          <div className="brand-mark">R</div>
          <div>
            Road<span className="brand-accent">IQ</span>
            <small>PROJECT INTELLIGENCE</small>
          </div>
          <button
            className="mobile-close icon-btn"
            onClick={() => setMobile(false)}
          >
            <X />
          </button>
        </div>
        <div className="project-switch">
          <div className="project-icon">NH</div>
          <div>
            <b>NH-44 Highway Project</b>
            <small>Active project · India</small>
          </div>
          <ChevronRight size={15} />
        </div>
        <div className="nav-label">MAIN MENU</div>
        {nav.map(([group, items]) => (
          <div key={group}>
            <div className="nav-label group-label">{group}</div>
            {items.map(([name, Icon]) => (
              <button
                key={name}
                className={`nav-item ${page === name ? 'active' : ''}`}
                onClick={() => {
                  setPage(name);
                  setMobile(false);
                }}
              >
                <Icon size={18} />
                <span>{name}</span>
                {name === 'Documents' && <small>{docs.length}</small>}
              </button>
            ))}
          </div>
        ))}
        <div className="sidebar-bottom">
          <div className="security-card">
            <ShieldCheck size={17} />
            <div>
              <b>Secure workspace</b>
              <small>Access is permission-controlled</small>
            </div>
          </div>
          <div className="profile">
            <div className="avatar">
              {user.name
                ?.split(' ')
                .map((x) => x[0])
                .slice(0, 2)
                .join('')}
            </div>
            <div className="profile-info">
              <b>{user.name}</b>
              <small>{user.role.replace('_', ' ')}</small>
            </div>
            <button className="icon-btn" onClick={logout} title="Sign out">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button
            className="icon-btn mobile-menu"
            onClick={() => setMobile(true)}
          >
            <Menu />
          </button>
          <div className="breadcrumb">
            NH-44 Highway Project <ChevronRight size={14} />
            <b>{page}</b>
          </div>
          <div className="top-actions">
            <div className="search-global">
              <Search size={16} />
              <input
                placeholder="Search project documents…"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setPage('Documents');
                  }
                }}
              />
              <kbd>⌘ K</kbd>
            </div>
            <button
              className="icon-btn notification"
              onClick={() => notify('You are all caught up.')}
            >
              <Bell size={18} />
              <i />
            </button>
            <div className="top-avatar">{user.name?.[0]}</div>
          </div>
        </header>
        <div className="page-content">
          {page === 'Overview' && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">PROJECT CONTROL CENTRE</div>
                  <h1>
                    Good{' '}
                    {new Date().getHours() < 12
                      ? 'morning'
                      : new Date().getHours() < 17
                        ? 'afternoon'
                        : 'evening'}
                    , {user.name?.split(' ')[0]}.
                  </h1>
                  <p>
                    Here's what's happening across your project knowledge base.
                  </p>
                </div>
                <div className="heading-date">
                  <CalendarDays size={16} />{' '}
                  {new Date().toLocaleDateString(undefined, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </div>
              </div>
              <div className="stat-grid">
                <Stat
                  icon={Files}
                  label="Total documents"
                  value={docs.length}
                  note="In your accessible library"
                  color="blue"
                />
                <Stat
                  icon={CheckCircle2}
                  label="Ready to search"
                  value={docs.filter((d) => d.status === 'ready').length}
                  note="Successfully indexed"
                  color="green"
                />
                <Stat
                  icon={Clock3}
                  label="Processing"
                  value={
                    docs.filter((d) =>
                      ['queued', 'processing'].includes(d.status),
                    ).length
                  }
                  note="Background indexing"
                  color="amber"
                />
                <Stat
                  icon={AlertCircle}
                  label="Needs attention"
                  value={docs.filter((d) => d.status === 'failed').length}
                  note="Failed indexing jobs"
                  color="red"
                />
              </div>
              <div className="overview-grid">
                <section className="panel welcome-panel">
                  <div className="welcome-copy">
                    <div className="eyebrow light">ROADIQ ASSISTANT</div>
                    <h2>
                      Answers backed by
                      <br />
                      project evidence.
                    </h2>
                    <p>
                      Ask questions across contract conditions, specifications,
                      quality manuals and circulars. Every answer is grounded in
                      your permitted documents.
                    </p>
                    <button
                      className="white-btn"
                      onClick={() => setPage('AI Assistant')}
                    >
                      Ask the assistant <ArrowUpRight size={16} />
                    </button>
                  </div>
                  <div className="welcome-graphic">
                    <div className="orbit orbit-one" />
                    <div className="orbit orbit-two" />
                    <div className="orbit-core">
                      <Database size={35} />
                    </div>
                    <div className="float-chip chip-a">
                      <CheckCircle2 size={14} /> Source verified
                    </div>
                    <div className="float-chip chip-b">
                      <FileText size={14} /> Clause 4.12.3
                    </div>
                  </div>
                </section>
                <section className="panel quick-panel">
                  <div className="panel-title">
                    <div>
                      <h3>Quick actions</h3>
                      <p>Jump back into your workflow</p>
                    </div>
                  </div>
                  <button
                    className="quick-action"
                    onClick={() => setPage('AI Assistant')}
                  >
                    <div className="quick-icon violet">
                      <MessageSquareText />
                    </div>
                    <div>
                      <b>Ask a project question</b>
                      <small>Get cited answers from project PDFs</small>
                    </div>
                    <ArrowUpRight size={17} />
                  </button>
                  <button
                    className="quick-action"
                    onClick={() => setPage('Documents')}
                  >
                    <div className="quick-icon blue">
                      <Files />
                    </div>
                    <div>
                      <b>Browse documents</b>
                      <small>Search files and indexing status</small>
                    </div>
                    <ArrowUpRight size={17} />
                  </button>
                  {isAdmin && (
                    <button
                      className="quick-action"
                      onClick={() => setPage('Documents')}
                    >
                      <div className="quick-icon green">
                        <Upload />
                      </div>
                      <div>
                        <b>Upload new document</b>
                        <small>Add a PDF to the knowledge base</small>
                      </div>
                      <ArrowUpRight size={17} />
                    </button>
                  )}
                </section>
              </div>
              <section className="panel recent-panel">
                <div className="panel-title">
                  <div>
                    <h3>Recently added documents</h3>
                    <p>Latest files in your permitted project library</p>
                  </div>
                  <button
                    className="text-btn"
                    onClick={() => setPage('Documents')}
                  >
                    View all <ArrowUpRight size={14} />
                  </button>
                </div>
                <DocumentTable docs={docs.slice(0, 5)} onOpen={openPdf} />
              </section>
            </>
          )}
          {page === 'AI Assistant' && (
            <div className="chat-layout">
              <div className="chat-main">
                <div className="chat-head">
                  <div>
                    <div className="eyebrow">PROJECT KNOWLEDGE ASSISTANT</div>
                    <h1>Ask RoadIQ</h1>
                    <p>
                      Answers are generated only from documents you are
                      authorised to access.
                    </p>
                  </div>
                  <div className="grounded-pill">
                    <span /> GROUNDED IN PROJECT FILES
                  </div>
                </div>
                {messages.length === 0 ? (
                  <div className="chat-empty">
                    <div className="assistant-orb">
                      <MessageSquareText size={27} />
                    </div>
                    <h2>What do you need to know?</h2>
                    <p>
                      Ask about a contract clause, technical specification,
                      quality requirement or project meeting.
                    </p>
                    <div className="suggestions">
                      {[
                        'What does clause 4.12.3 say?',
                        'What is the WMM test frequency?',
                        'Which circular amended the DBM specification?',
                        'Summarise the latest Package 1 drainage minutes.',
                      ].map((s, i) => (
                        <button onClick={() => setQuery(s)} key={s}>
                          <span>{['01', '02', '03', '04'][i]}</span>
                          {s}
                          <ArrowUpRight size={15} />
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="message-list">
                    {messages.map((m, i) => (
                      <div className={`message ${m.role}`} key={i}>
                        <div className="message-avatar">
                          {m.role === 'assistant' ? (
                            <div className="mini-mark">R</div>
                          ) : (
                            user.name?.[0]
                          )}
                        </div>
                        <div className="message-body">
                          <div className="message-meta">
                            <b>
                              {m.role === 'assistant'
                                ? 'RoadIQ Assistant'
                                : 'You'}
                            </b>
                            <small>
                              {m.role === 'assistant'
                                ? 'Verified project response'
                                : 'Question'}
                            </small>
                          </div>
                          <div className="message-text">
                            {m.content}
                            {m.loading && (
                              <span className="typing-cursor">▋</span>
                            )}
                          </div>
                          {m.citations?.length > 0 && (
                            <div className="citation-area">
                              <b>
                                <ShieldCheck size={14} /> SOURCES USED
                              </b>
                              <div className="citation-list">
                                {m.citations.map((c) => (
                                  <button
                                    className="citation"
                                    key={c.source}
                                    onClick={() => openPdf(c)}
                                  >
                                    <FileText size={15} />
                                    <span>
                                      <b>{c.document}</b>
                                      <small>
                                        Page {c.page} · {c.source}
                                      </small>
                                    </span>
                                    <ExternalLink size={14} />
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                          {m.closest?.length > 0 && (
                            <details className="closest">
                              <summary>View closest passages</summary>
                              {m.closest.map((c, j) => (
                                <p key={j}>
                                  <b>
                                    {c.document} · p. {c.page}
                                  </b>
                                  <br />
                                  {c.excerpt}
                                </p>
                              ))}
                            </details>
                          )}
                          {m.role === 'assistant' && !m.loading && (
                            <div className="message-tools">
                              <span>Was this answer helpful?</span>
                              <button onClick={() => feedbackFor(m, 1)}>
                                <ThumbsUp size={14} />
                              </button>
                              <button onClick={() => feedbackFor(m, -1)}>
                                <ThumbsDown size={14} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <form className="composer" onSubmit={ask}>
                  <div className="composer-top">
                    <span>
                      <LockKeyhole size={13} /> Your package permissions are
                      applied to retrieval
                    </span>
                    <span>AI can make mistakes. Verify cited sources.</span>
                  </div>
                  <div className="composer-input">
                    <textarea
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          ask();
                        }
                      }}
                      placeholder="Ask anything about your project documents…"
                      rows={1}
                    />
                    <button
                      type="button"
                      className="attach-btn"
                      title="Document access is controlled by your role"
                    >
                      <Paperclip size={17} />
                    </button>
                    <button
                      className="send-btn"
                      disabled={!query.trim() || busy}
                    >
                      <Send size={17} />
                    </button>
                  </div>
                </form>
              </div>
              <aside className="chat-side">
                <div className="side-info">
                  <div className="info-icon">
                    <ShieldCheck />
                  </div>
                  <h3>Trusted by design</h3>
                  <p>
                    RoadIQ retrieves only passages from documents your account
                    is permitted to see.
                  </p>
                  <div className="info-line">
                    <CheckCircle2 /> Package-filtered retrieval
                  </div>
                  <div className="info-line">
                    <CheckCircle2 /> Page-level source citations
                  </div>
                  <div className="info-line">
                    <CheckCircle2 /> Latest amendment awareness
                  </div>
                  <div className="info-line">
                    <CheckCircle2 /> No-answer fallback
                  </div>
                </div>
                <div className="side-info compact">
                  <h3>Your access scope</h3>
                  <div className="scope-row">
                    <span>Role</span>
                    <b>{user.role.replace('_', ' ')}</b>
                  </div>
                  <div className="scope-row">
                    <span>Packages</span>
                    <b>
                      {isAdmin || isHO
                        ? 'All packages'
                        : user.packages.join(', ')}
                    </b>
                  </div>
                </div>
              </aside>
            </div>
          )}
          {page === 'Documents' && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">DOCUMENT LIBRARY</div>
                  <h1>Project documents</h1>
                  <p>
                    Manage and search the controlled source of project
                    information.
                  </p>
                </div>
                {isAdmin && (
                  <button
                    className="primary-btn"
                    onClick={() =>
                      document
                        .getElementById('upload-form')
                        ?.scrollIntoView({ behavior: 'smooth' })
                    }
                  >
                    <Plus size={17} /> Upload document
                  </button>
                )}
              </div>
              <div className="doc-summary">
                <div>
                  <b>{docs.length}</b>
                  <span>Total files</span>
                </div>
                <div>
                  <b>{docs.filter((d) => d.status === 'ready').length}</b>
                  <span>Ready</span>
                </div>
                <div>
                  <b>
                    {
                      docs.filter(
                        (d) =>
                          d.status === 'processing' || d.status === 'queued',
                      ).length
                    }
                  </b>
                  <span>Processing</span>
                </div>
                <div>
                  <b>{docs.filter((d) => d.status === 'failed').length}</b>
                  <span>Failed</span>
                </div>
              </div>
              <section className="panel">
                <div className="panel-title">
                  <div>
                    <h3>All documents</h3>
                    <p>Only documents available to your account are shown.</p>
                  </div>
                  <button className="outline-btn" onClick={load}>
                    <Activity size={15} /> Refresh status
                  </button>
                </div>
                <DocumentTable
                  docs={docs}
                  onOpen={openPdf}
                  admin={isAdmin}
                  onReplace={async (id) => {
                    const input = document.createElement('input');
                    input.type = 'file';
                    input.accept = 'application/pdf';
                    input.onchange = async () => {
                      if (!input.files[0]) return;
                      const fd = new FormData();
                      fd.append('file', input.files[0]);
                      try {
                        await api.post(`/documents/${id}/replace`, fd);
                        notify('Replacement accepted; old passages removed.');
                        load();
                      } catch (e) {
                        notify(e.response?.data?.error || 'Replace failed');
                      }
                    };
                    input.click();
                  }}
                  onDelete={async (id) => {
                    if (
                      confirm('Delete this document and its indexed passages?')
                    ) {
                      await api.delete(`/documents/${id}`);
                      load();
                    }
                  }}
                />
              </section>
              {isAdmin && (
                <section className="panel upload-panel" id="upload-form">
                  <div className="panel-title">
                    <div>
                      <h3>Upload a new PDF</h3>
                      <p>Add source metadata before indexing begins.</p>
                    </div>
                    <div className="admin-only">
                      <ShieldCheck size={14} /> ADMIN ONLY
                    </div>
                  </div>
                  <form onSubmit={uploadDoc} className="upload-form">
                    <label className="dropzone">
                      <Upload size={24} />
                      <b>Choose a PDF to upload</b>
                      <span>PDF files · up to 50 MB</span>
                      <input
                        type="file"
                        name="file"
                        accept="application/pdf"
                        required
                      />
                    </label>
                    <div className="form-grid">
                      <div>
                        <label>Document title</label>
                        <input
                          name="title"
                          placeholder="e.g. Technical Specification – Revision 2"
                          required
                        />
                      </div>
                      <div>
                        <label>Document type</label>
                        <select name="type">
                          <option value="contract">Contract conditions</option>
                          <option value="specification">
                            Technical specification
                          </option>
                          <option value="quality_manual">Quality manual</option>
                          <option value="circular">Circular</option>
                          <option value="minutes">Minutes of meeting</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label>Issue date</label>
                        <input type="date" name="issue_date" />
                      </div>
                      <div>
                        <label>Effective date</label>
                        <input type="date" name="effective_date" />
                      </div>
                      <div>
                        <label>Applicable package</label>
                        <select name="package_id">
                          <option value="all">All packages</option>
                          <option value="package-1">Package 1</option>
                          <option value="package-2">Package 2</option>
                        </select>
                      </div>
                      <div>
                        <label>Amended document (circular only)</label>
                        <input
                          name="amends_document"
                          placeholder="Document title"
                        />
                      </div>
                      <div>
                        <label>Clause amended (circular only)</label>
                        <input name="amends_clause" placeholder="e.g. 4.12.3" />
                      </div>
                    </div>
                    <div className="upload-actions">
                      <span>
                        <LockKeyhole size={14} /> Files are stored privately and
                        indexed in the background.
                      </span>
                      <button className="primary-btn">
                        <Upload size={16} /> Upload & index
                      </button>
                    </div>
                  </form>
                </section>
              )}
            </>
          )}
          {page === 'User Management' && isAdmin && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">ACCESS GOVERNANCE</div>
                  <h1>User management</h1>
                  <p>
                    Create accounts and control package-level access to project
                    records.
                  </p>
                </div>
              </div>
              <CreateUser
                onCreated={() => {
                  load();
                  notify('User account created.');
                }}
              />
              <section className="panel">
                <div className="panel-title">
                  <div>
                    <h3>Registered users</h3>
                    <p>Account status and assigned access scope</p>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>USER</th>
                        <th>ROLE</th>
                        <th>PACKAGES</th>
                        <th>STATUS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td>
                            <b>{u.name}</b>
                            <small className="cell-sub">{u.email}</small>
                          </td>
                          <td>
                            <span className="role-tag">
                              {u.role.replace('_', ' ')}
                            </span>
                          </td>
                          <td>{u.packages.join(', ')}</td>
                          <td>
                            <span
                              className={`status ${u.active ? 'ready' : 'failed'}`}
                            >
                              {u.active ? 'Active' : 'Disabled'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
          {page === 'Feedback' && isAdmin && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">QUALITY LOOP</div>
                  <h1>Answer feedback</h1>
                  <p>Review engineer feedback to improve the assistant.</p>
                </div>
              </div>
              <section className="panel">
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>USER</th>
                        <th>QUESTION</th>
                        <th>RATING</th>
                        <th>COMMENT</th>
                        <th>DATE</th>
                      </tr>
                    </thead>
                    <tbody>
                      {feedback.map((f) => (
                        <tr key={f.id}>
                          <td>{f.name || 'User'}</td>
                          <td>{f.question}</td>
                          <td>
                            {f.rating === 1 ? '👍 Helpful' : '👎 Not helpful'}
                          </td>
                          <td>{f.comment || '—'}</td>
                          <td>{fmt(f.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!feedback.length && (
                  <div className="empty-small">No feedback submitted yet.</div>
                )}
              </section>
            </>
          )}
          {page === 'Analytics' && isAdmin && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">SYSTEM OBSERVABILITY</div>
                  <h1>Usage analytics</h1>
                  <p>Monitor document ingestion and operational health.</p>
                </div>
              </div>
              <div className="stat-grid">
                <Stat
                  icon={Files}
                  label="Indexed pages"
                  value={docs.filter((d) => d.status === 'ready').length}
                  note="Ready documents"
                  color="blue"
                />
                <Stat
                  icon={Activity}
                  label="Indexing failures"
                  value={docs.filter((d) => d.status === 'failed').length}
                  note="Require attention"
                  color="red"
                />
                <Stat
                  icon={Users}
                  label="Registered users"
                  value={users.length}
                  note="Across all roles"
                  color="green"
                />
                <Stat
                  icon={MessageSquareText}
                  label="Feedback entries"
                  value={feedback.length}
                  note="Engineer responses"
                  color="violet"
                />
              </div>
              <section className="panel">
                <div className="panel-title">
                  <div>
                    <h3>Indexing status by document</h3>
                    <p>Operational view of the document pipeline.</p>
                  </div>
                </div>
                <DocumentTable docs={docs} onOpen={openPdf} />
              </section>
              <div className="notice">
                <AlertCircle size={17} /> Token usage, response latency and
                per-answer cost instrumentation are marked for the next
                implementation phase. This dashboard currently reports ingestion
                and account metrics.
              </div>
            </>
          )}
        </div>
      </main>
      {toast && (
        <div className="toast">
          <CheckCircle2 size={17} />
          {toast}
        </div>
      )}
    </div>
  );
}
function Stat({ icon: Icon, label, value, note, color }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${color}`}>
        <Icon size={19} />
      </div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-note">{note}</div>
    </div>
  );
}
function DocumentTable({ docs, onOpen, admin, onReplace, onDelete }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>DOCUMENT</th>
            <th>TYPE</th>
            <th>PACKAGE</th>
            <th>EFFECTIVE DATE</th>
            <th>STATUS</th>
            {admin && <th>ACTIONS</th>}
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.id}>
              <td>
                <div className="doc-cell">
                  <div className="file-icon">
                    <FileText size={17} />
                  </div>
                  <div>
                    <b>{d.title}</b>
                    <small className="cell-sub">
                      {d.filename} · v{d.version}
                    </small>
                  </div>
                </div>
              </td>
              <td>
                <span className="type-tag">{d.type.replace('_', ' ')}</span>
              </td>
              <td>{d.package_id === 'all' ? 'All packages' : d.package_id}</td>
              <td>{fmt(d.effective_date)}</td>
              <td>
                <span className={`status ${d.status}`}>
                  <i />
                  {d.status}
                </span>
                {d.error && <small className="error-sub">{d.error}</small>}
              </td>
              {admin && (
                <td>
                  <div className="row-actions">
                    <button
                      onClick={() => onReplace?.(d.id)}
                      title="Replace PDF"
                    >
                      <Upload size={15} />
                    </button>
                    <button onClick={() => onDelete?.(d.id)} title="Delete">
                      <X size={15} />
                    </button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {!docs.length && (
        <div className="empty-small">No documents available yet.</div>
      )}
    </div>
  );
}
function CreateUser({ onCreated }) {
  const [open, setOpen] = useState(false),
    [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [role, setRole] = useState('engineer'),
    [packages, setPackages] = useState(['package-1']),
    [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      await api.post('/auth/users', { name, email, password, role, packages });
      setName('');
      setEmail('');
      setPassword('');
      setOpen(false);
      onCreated();
    } catch (e) {
      setError(e.response?.data?.error || 'Could not create account');
    }
  }
  return (
    <section className="panel create-user">
      <div className="panel-title">
        <div>
          <h3>Create a user account</h3>
          <p>Admin-controlled account provisioning</p>
        </div>
        <button className="primary-btn" onClick={() => setOpen(!open)}>
          <Plus size={16} /> {open ? 'Close' : 'New user'}
        </button>
      </div>
      {open && (
        <form className="form-grid user-form" onSubmit={submit}>
          <div>
            <label>Full name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div>
            <label>Work email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label>Temporary password (10+ characters)</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength="10"
              required
            />
          </div>
          <div>
            <label>Role</label>
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="engineer">Engineer</option>
              <option value="head_office">Head Office</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          {role === 'engineer' && (
            <div className="package-checks">
              <label>Assigned packages</label>
              {['package-1', 'package-2'].map((p) => (
                <label key={p} className="check-label">
                  <input
                    type="checkbox"
                    checked={packages.includes(p)}
                    onChange={(e) =>
                      setPackages(
                        e.target.checked
                          ? [...packages, p]
                          : packages.filter((x) => x !== p),
                      )
                    }
                  />
                  {p.replace('-', ' ')}
                </label>
              ))}
            </div>
          )}
          <div className="form-submit">
            <button className="primary-btn">Create account</button>
          </div>
          {error && <p className="error-note">{error}</p>}
        </form>
      )}
    </section>
  );
}
export default App;

function PdfViewer({ citation, onClose }) {
  const [url, setUrl] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    let objectUrl;
    api
      .get(`/documents/${citation.documentId}/file`, { responseType: 'blob' })
      .then((r) => {
        objectUrl = URL.createObjectURL(r.data);
        setUrl(
          `${objectUrl}#page=${citation.page}&search=${encodeURIComponent((citation.excerpt || '').slice(0, 70))}`,
        );
      })
      .catch((e) =>
        setError(
          e.response?.data?.error || 'Could not open this protected PDF',
        ),
      );
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [citation]);
  return (
    <div className="pdf-overlay">
      <div className="pdf-top">
        <button className="ghost-btn" onClick={onClose}>
          ← Back to answer
        </button>
        <b>{citation.document}</b>
        <span>Page {citation.page}</span>
        <button className="ghost-btn" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <div className="pdf-view-layout">
        {url ? (
          <iframe title="Cited PDF" src={url} />
        ) : (
          <div className="pdf-loading">{error || 'Loading protected PDF…'}</div>
        )}
        <aside className="pdf-evidence">
          <div className="eyebrow">RETRIEVED EVIDENCE</div>
          <h3>Passage cited in the answer</h3>
          <p>{citation.excerpt}</p>
          <small>
            Document: {citation.document}
            <br />
            Page: {citation.page}
          </small>
        </aside>
      </div>
    </div>
  );
}
