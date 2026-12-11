import { useCallback, useEffect, useRef, useState } from "react";
import AdminDashboard from "./Admin.jsx";
import ImageWithFallback from "./ImageWithFallback.jsx";

const nav = [
  ["About", "about"], ["Skills", "skills"], ["Projects", "projects"],
  ["Experience", "experience"], ["Job Match", "match"], ["Contact", "contact"]
];

export default function App() {
  return window.location.pathname.replace(/\/+$/, "") === "/admin" ? <AdminDashboard /> : <Portfolio />;
}

function Portfolio() {
  const [data, setData] = useState({ profile: null, projects: [], skills: [], experience: [] });
  const [loading, setLoading] = useState({ profile: true, projects: true, skills: true, experience: true });
  const [errors, setErrors] = useState({});
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "dark");
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const api = useCallback(async (url, body, options = {}) => {
    const res = await fetch(url, body ? {
      method: "POST",
      headers: { "Content-Type": "application/json", ...options.headers },
      body: JSON.stringify(body)
    } : undefined);
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.data?.error || `Request failed (${res.status}).`);
    if (!json || !Object.hasOwn(json, "data") || json.data == null) {
      throw new Error("The server returned an empty or invalid response.");
    }
    return json.data;
  }, []);

  useEffect(() => {
    let active = true;
    const validators = {
      profile: value => value && typeof value === "object" && !Array.isArray(value) &&
        typeof value.name === "string" && typeof value.role === "string" &&
        typeof value.tagline === "string",
      projects: Array.isArray,
      skills: Array.isArray,
      experience: Array.isArray
    };
    Object.entries(validators).forEach(async ([key, isValid]) => {
      try {
        const value = await api(`/api/${key}`);
        if (!isValid(value)) throw new Error(`The ${key} response has an invalid format.`);
        if (active) setData(current => ({ ...current, [key]: value }));
      } catch (requestError) {
        if (active) setErrors(current => ({ ...current, [key]: requestError.message }));
      } finally {
        if (active) setLoading(current => ({ ...current, [key]: false }));
      }
    });
    return () => { active = false; };
  }, [api]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    const onKey = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLower?.() === "k") {
        event.preventDefault();
        setPalette(true);
      }
      if (event.key === "Escape") { setPalette(false); setMenu(false); setChatOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const elements = document.querySelectorAll("[data-reveal]");
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) entry.target.classList.add("revealed");
    }), { threshold: 0.12 });
    elements.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [data]);

  const profile = data.profile;
  const displayName = profile?.name?.trim() || "Portfolio";
  const [firstName, ...nameParts] = displayName.split(/\s+/);
  const lastName = nameParts.join(" ");
  return (
    <div className="app">
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <nav className="navbar" aria-label="Primary navigation">
        <a className="brand" href="#top" aria-label="Back to top">
          <span className="brand-mark">{profile?.name?.slice(0, 1).toUpperCase() || "P"}</span><span>{profile?.name || "Portfolio"}</span>
        </a>
        <button className="menu-button" onClick={() => setMenu(v => !v)} aria-expanded={menu} aria-label="Toggle navigation">
          <span /><span />
        </button>
        <div className={menu ? "nav-links open" : "nav-links"}>
          {nav.map(([label, id]) => <a key={id} href={`#${id}`} onClick={() => setMenu(false)}>{label}</a>)}
          <button className="theme-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Toggle color theme">
            {theme === "dark" ? "☀" : "☾"}
          </button>
        </div>
      </nav>

      <main id="top">
        <header className="hero" data-reveal>
          <div className="hero-copy">
            <div className="availability"><span /> {profile?.availability === false ? "Not currently available" : "Open to opportunities"} <span className="availability-icon" aria-hidden="true">💼</span></div>
            <p className="hero-greeting">Hello, I’m <span aria-hidden="true">👋</span><i /></p>
            {profile
              ? <h1><span className="hero-name-first">{firstName}</span>{lastName && <span className="hero-name-accent">{lastName}</span>}</h1>
              : <h1>Portfolio</h1>}
            {profile && <p className="hero-role"><span aria-hidden="true">&lt;/&gt;</span>{profile.role}</p>}
            <p className="hero-lead">{profile?.tagline || errors.profile || "Loading profile…"}</p>
            <div className="hero-actions">
              {profile?.resume && <a className="button primary" href={profile.resume} target="_blank" rel="noopener noreferrer" download><span aria-hidden="true">⇩</span> Download resume <span aria-hidden="true">↘</span></a>}
              <a className={profile?.resume ? "button secondary" : "button primary"} href="#projects"><span aria-hidden="true">🚀</span> View projects <span aria-hidden="true">→</span></a>
              <a className="button secondary" href="#contact"><span aria-hidden="true">✉</span> Contact me</a>
            </div>
            <div className="social-row">
              <span className="social-label"><i />Let’s connect<i /></span>
              {profile?.github && <a href={profile.github} target="_blank" rel="noopener noreferrer" aria-label="GitHub">GH</a>}
              {profile?.linkedin && <a href={profile.linkedin} target="_blank" rel="noopener noreferrer" aria-label="LinkedIn">in</a>}
              {profile?.leetcode && <a href={profile.leetcode} target="_blank" rel="noopener noreferrer" aria-label="LeetCode">LC</a>}
              {profile?.website && <a href={profile.website} target="_blank" rel="noopener noreferrer" aria-label="Personal website">↗</a>}
            </div>
          </div>
          <div className="profile-visual" aria-label="Developer profile">
            <div className="profile-halo" />
            {profile && <div className="profile-card">
              {profile.photo
                ? <ImageWithFallback src={profile.photo} alt={profile.name}
                    fallback={<div className="initials">{profile.name.slice(0, 2).toUpperCase()}</div>} />
                : <div className="initials">{profile.name.slice(0, 2).toUpperCase()}</div>}
            </div>}
          </div>
        </header>

        <section id="about" className="section" data-reveal>
          <SectionHeading eyebrow="01 / PROFILE" title="Building useful, modern digital products." />
          {profile ? (
            <div className="about-grid">
              <p className="about-large">{profile.about || profile.tagline}</p>
              <div className="facts-grid">
                <Fact label="Education" value={profile.education || profile.batch} />
                <Fact label="Batch" value={profile.batch} />
                <Fact label="Preferred locations" value={profile.locations} />
                <Fact label="Availability" value={profile.availability === false ? "Not available" : "Open to opportunities"} />
                {profile.email && <Fact label="Contact" value={profile.email} />}
              </div>
            </div>
          ) : <p className={errors.profile ? "error" : ""} role="status">
            {errors.profile || "Loading profile…"}
          </p>}
        </section>

        <Skills skills={data.skills} loading={loading.skills} error={errors.skills} />
        <Projects projects={data.projects} loading={loading.projects} error={errors.projects} />
        <Experience experience={data.experience} loading={loading.experience} error={errors.experience} profile={profile} />
        <JobMatch api={api} />
        <Contact api={api} profile={profile} />
      </main>

      <button className="chat-fab" onClick={() => setChatOpen(v => !v)} aria-label="Open portfolio assistant">
        <span className="chat-pulse" /> AI
      </button>
      {chatOpen && <Chat api={api} name={profile?.name} onClose={() => setChatOpen(false)} />}
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
      <a className="back-top" href="#top" aria-label="Back to top">↑</a>
    </div>
  );
}

function ProjectAdmin() {
  const [projects, setProjects] = useState([]);
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [password, setPassword] = useState("");
  const [editingSlug, setEditingSlug] = useState("");
  const [form, setForm] = useState({ title: "", summary: "", description: "", stack: "", live: "", code: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const request = useCallback(async (url, options = {}) => {
    const response = await fetch(url, {
      ...options,
      headers: options.body ? { "Content-Type": "application/json", ...options.headers } : options.headers,
      credentials: "same-origin"
    });
    const json = await response.json().catch(() => ({ data: { error: "Server error" } }));
    if (!response.ok) {
      const requestError = new Error(json.data?.error || "Request failed.");
      requestError.status = response.status;
      throw requestError;
    }
    return json.data;
  }, []);

  useEffect(() => {
    let active = true;
    request("/api/admin/projects")
      .then(data => {
        if (active) {
          setProjects(data);
          setAuthenticated(true);
        }
      })
      .catch(requestError => {
        if (active && requestError.status !== 401) setError(requestError.message);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => { active = false; };
  }, [request]);

  const updateForm = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  const resetForm = () => {
    setEditingSlug("");
    setForm({ title: "", summary: "", description: "", stack: "", live: "", code: "" });
  };

  const login = async event => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request("/api/admin/login", { method: "POST", body: JSON.stringify({ password }) });
      setPassword("");
      setProjects(await request("/api/admin/projects"));
      setAuthenticated(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const editProject = project => {
    setEditingSlug(project.slug);
    setForm({
      title: project.title || "",
      summary: project.summary || "",
      description: project.description || "",
      stack: (project.stack || []).join(", "),
      live: project.live || "",
      code: project.code || ""
    });
    setError("");
    setNotice("");
  };

  const saveProject = async event => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const project = {
      ...form,
      stack: form.stack.split(",").map(item => item.trim()).filter(Boolean)
    };
    try {
      const url = editingSlug
        ? `/api/admin/projects/${encodeURIComponent(editingSlug)}`
        : "/api/admin/projects";
      const saved = await request(url, {
        method: editingSlug ? "PUT" : "POST",
        body: JSON.stringify(project)
      });
      setProjects(current => editingSlug
        ? current.map(item => item.slug === editingSlug ? saved : item)
        : [...current, saved]);
      setNotice(editingSlug ? "Project updated." : "Project added.");
      resetForm();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteProject = async project => {
    if (!window.confirm(`Delete "${project.title}"? This cannot be undone.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(`/api/admin/projects/${encodeURIComponent(project.slug)}`, { method: "DELETE" });
      setProjects(current => current.filter(item => item.slug !== project.slug));
      if (editingSlug === project.slug) resetForm();
      setNotice("Project deleted.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    setError("");
    try {
      await request("/api/admin/logout", { method: "POST" });
      setAuthenticated(false);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  if (checkingSession) return <main className="boot"><div className="loader" /><p>Opening project editor</p></main>;
  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div><p className="eyebrow">PORTFOLIO MANAGEMENT</p><h1>Project editor</h1></div>
        <a href="/">Back to portfolio ↗</a>
      </header>
      {!authenticated ? (
        <form className="admin-card admin-login" onSubmit={login}>
          <h2>Sign in</h2>
          <p>Use your administrator password to manage portfolio projects.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <label htmlFor="admin-password">Admin password</label>
          <input id="admin-password" type="password" autoComplete="current-password" required
            value={password} onChange={event => setPassword(event.target.value)} />
          <button className="button primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
      ) : (
        <>
          <section className="admin-card admin-project-list">
            <div className="admin-section-heading">
              <div><h2>Your projects</h2><p>Add, update, or remove portfolio projects.</p></div>
              <button type="button" className="button secondary" onClick={logout} disabled={busy}>Sign out</button>
            </div>
            {projects.length ? projects.map(project => (
              <article className="admin-project-row" key={project.slug}>
                <div><h3>{project.title}</h3><p>{project.summary}</p></div>
                <div className="admin-project-actions">
                  <button type="button" className="button secondary" onClick={() => editProject(project)}>Edit</button>
                  <button type="button" className="button secondary" onClick={() => deleteProject(project)} disabled={busy}>Delete</button>
                </div>
              </article>
            )) : <p>No projects yet. Add one using the form below.</p>}
          </section>
          <form className="admin-card admin-project-form" onSubmit={saveProject}>
            <h2>{editingSlug ? "Edit project" : "Add a project"}</h2>
            {error && <p className="error" role="alert">{error}</p>}
            {notice && <p className="admin-success" role="status">{notice}</p>}
            <label htmlFor="project-title">Project name</label>
            <input id="project-title" name="title" value={form.title} onChange={updateForm} maxLength="120" required />
            <label htmlFor="project-summary">Short summary</label>
            <textarea id="project-summary" name="summary" value={form.summary} onChange={updateForm} maxLength="500" required />
            <label htmlFor="project-description">Full details</label>
            <textarea id="project-description" name="description" value={form.description} onChange={updateForm}
              maxLength="5000" rows="5" placeholder="Describe the problem, features, and your contribution." />
            <label htmlFor="project-stack">Technologies (comma separated)</label>
            <input id="project-stack" name="stack" value={form.stack} onChange={updateForm}
              placeholder="React, Node.js, MongoDB" />
            <label htmlFor="project-live">Live project URL</label>
            <input id="project-live" name="live" type="url" value={form.live} onChange={updateForm}
              placeholder="https://example.com" />
            <label htmlFor="project-code">Source code URL</label>
            <input id="project-code" name="code" type="url" value={form.code} onChange={updateForm}
              placeholder="https://github.com/..." />
            <div className="admin-form-actions">
              <button className="button primary" disabled={busy}>{busy ? "Saving…" : editingSlug ? "Save changes" : "Add project"}</button>
              {editingSlug && <button type="button" className="button secondary" onClick={resetForm}>Cancel edit</button>}
            </div>
          </form>
        </>
      )}
    </main>
  );
}

function SectionHeading({ eyebrow, title }) {
  return <div className="section-heading"><p>{eyebrow}</p><h2>{title}</h2></div>;
}

function Fact({ label, value }) {
  return <div className="fact"><span>{label}</span><strong>{value}</strong></div>;
}

function Skills({ skills, loading, error }) {
  const [filter, setFilter] = useState("All");
  const validSkills = skills.filter(group =>
    group && typeof group.group === "string" && Array.isArray(group.items)
  );
  const groups = ["All", ...validSkills.map(s => s.group)];
  const visible = filter === "All" ? validSkills : validSkills.filter(s => s.group === filter);
  return (
    <section id="skills" className="section" data-reveal>
      <SectionHeading eyebrow="02 / EXPERTISE" title="A modern, practical technology stack." />
      <div className="filter-row" aria-label="Filter skills">
        {groups.map(group => <button key={group} className={filter === group ? "active" : ""} onClick={() => setFilter(group)}>{group}</button>)}
      </div>
      {loading ? <p role="status">Loading skills…</p>
        : error ? <p className="error" role="alert">{error}</p>
          : !validSkills.length ? <p className="empty">No skills are available right now.</p>
            : <div className="skills-grid">
        {visible.map((group, index) => (
          <article className="skill-card" key={group.group}>
            <span className="card-number">{String(index + 1).padStart(2, "0")}</span>
            <h3>{group.group}</h3>
            <div className="skill-list">{group.items.map(item => <span key={item}>{item}</span>)}</div>
          </article>
        ))}
      </div>}
    </section>
  );
}

function Projects({ projects, loading, error }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [selected, setSelected] = useState(null);
  const validProjects = projects.filter(project =>
    project && typeof project.title === "string" && typeof project.summary === "string"
  );
  const stackOf = project => Array.isArray(project.stack) ? project.stack : [];
  useEffect(() => {
    const closeOnEscape = event => {
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);
  const categories = ["All", ...new Set(validProjects.flatMap(stackOf).filter(Boolean))];
  const visible = validProjects.filter(p => {
    const stack = stackOf(p);
    const matchesQuery = `${p.title} ${p.summary} ${stack.join(" ")}`.toLowerCase().includes(query.toLowerCase());
    const matchesCategory = category === "All" || stack.includes(category);
    return matchesQuery && matchesCategory;
  });
  return (
    <section id="projects" className="section" data-reveal>
      <SectionHeading eyebrow="03 / SELECTED WORK" title="Projects made to solve real problems." />
      <div className="project-tools">
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search projects…" aria-label="Search projects" />
        <select value={category} onChange={e => setCategory(e.target.value)} aria-label="Filter by technology">
          {categories.map(name => <option key={name}>{name}</option>)}
        </select>
      </div>
      {loading ? <p role="status">Loading projects…</p>
        : error ? <p className="error" role="alert">{error}</p>
          : !validProjects.length ? <p className="empty">No projects are available right now.</p>
            : <div className="project-grid">
        {visible.map((project, index) => (
          <article className="project-card" key={project.slug} onClick={() => setSelected(project)}>
            <div className="project-preview">
              {project.thumbnail
                ? <ImageWithFallback className="project-thumbnail" src={project.thumbnail}
                    alt={`${project.title} project thumbnail`} loading="lazy"
                    fallback={<><span className="preview-grid" /><span className="preview-code">&lt;/&gt;</span></>} />
                : <><span className="preview-grid" /><span className="preview-code">&lt;/&gt;</span></>}
              <span className="project-index">{String(index + 1).padStart(2, "0")}</span>
            </div>
            <div className="project-body">
              <p className="project-type">{stackOf(project)[0] || "Web application"}</p>
              <h3>{project.title}</h3>
              <p>{project.summary}</p>
              <div className="chips">{stackOf(project).map(item => <span key={item}>{item}</span>)}</div>
              <div className="project-links" onClick={event => event.stopPropagation()}>
                {project.code && <a href={project.code} target="_blank" rel="noopener noreferrer">Source code ↗</a>}
                {project.live && <a className="details-link" href={project.live} target="_blank" rel="noopener noreferrer">View details <span>↗</span></a>}
              </div>
            </div>
          </article>
        ))}
      </div>}
      {!loading && !error && validProjects.length > 0 && !visible.length &&
        <p className="empty">No projects match these filters.</p>}
      {selected && (
        <div className="project-modal-backdrop" role="presentation" onMouseDown={e => {
          if (e.target === e.currentTarget) setSelected(null);
        }}>
          <article className="project-modal" role="dialog" aria-modal="true" aria-labelledby="project-modal-title">
            <button className="project-modal-close" type="button" onClick={() => setSelected(null)} aria-label="Close project details">×</button>
            <p className="project-type">{stackOf(selected)[0] || "Web application"}</p>
            <h2 id="project-modal-title">{selected.title}</h2>
            <p className="project-modal-summary">{selected.summary}</p>
            {selected.description && <p className="project-modal-description">{selected.description}</p>}
            <div className="chips">{stackOf(selected).map(item => <span key={item}>{item}</span>)}</div>
            <div className="project-modal-actions">
              {selected.live && <a className="button primary" href={selected.live} target="_blank" rel="noopener noreferrer">Open live demo ↗</a>}
              {selected.code && <a className="button secondary" href={selected.code} target="_blank" rel="noopener noreferrer">View source code ↗</a>}
            </div>
          </article>
        </div>
      )}
    </section>
  );
}

function Experience({ experience, loading, error, profile }) {
  const validExperience = experience.filter(item =>
    item && typeof item.slug === "string" && typeof item.title === "string"
  );
  return (
    <section id="experience" className="section" data-reveal>
      <SectionHeading eyebrow="04 / JOURNEY" title="Experience and education." />
      <div className="timeline">
        {loading ? <p role="status">Loading experience…</p>
          : error ? <p className="error" role="alert">{error}</p>
            : !validExperience.length && <p className="empty">No experience entries are available right now.</p>}
        {!loading && validExperience.map((item, index) => (
          <article className="timeline-item" key={item.slug}>
            <div className="timeline-marker"><span>{String(index + 1).padStart(2, "0")}</span></div>
            <div><p>{item.period}</p><h3>{item.title}</h3><h4>{item.org}</h4>{item.description && <p className="timeline-description">{item.description}</p>}</div>
          </article>
        ))}
        {profile?.education && <article className="timeline-item">
          <div className="timeline-marker"><span>ED</span></div>
          <div><p>{profile.batch || "Education"}</p><h3>{profile.education}</h3></div>
        </article>}
      </div>
    </section>
  );
}

function JobMatch({ api }) {
  const [jd, setJd] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const submit = async event => {
    event.preventDefault();
    setLoading(true);
    try {
      const response = await api("/api/match", { jd });
      if (!Array.isArray(response?.matched) || !Array.isArray(response?.notListed)) {
        throw new Error("The match service returned an invalid response.");
      }
      setResult(response);
    }
    catch (error) { setResult({ error: error.message }); }
    finally { setLoading(false); }
  };
  return (
    <section id="match" className="section" data-reveal>
      <SectionHeading eyebrow="05 / AI MATCH" title="See how this portfolio aligns with a role." />
      <div className="match-layout">
        <form onSubmit={submit}>
          <label htmlFor="jd">Paste a job description</label>
          <textarea id="jd" rows="8" value={jd} maxLength="8000" onChange={e => setJd(e.target.value)}
            placeholder="Paste the role requirements here…" />
          <button className="button primary" disabled={loading || jd.trim().length < 20}>
            {loading ? "Analyzing…" : "Analyze match"}
          </button>
        </form>
        <div className="match-result" aria-live="polite">
          {!result && <div className="result-empty"><span>⌘</span><p>Paste a description to reveal matching skills and gaps.</p></div>}
          {result?.error && <p className="error">{result.error}</p>}
          {result?.matched && <>
            <h3>Matching skills <span>{result.matched.length}</span></h3>
            <div className="match-chips">{result.matched.map(item => <p key={item.skill}><b>{item.skill}</b><small>{item.projects.join(", ") || "Listed in portfolio"}</small></p>)}</div>
            <h3>Not listed</h3>
            <p>{result.notListed.join(", ") || "No recognized gaps."}</p>
            <small className="disclaimer">Indicative keyword analysis—not a guaranteed hiring score.</small>
          </>}
        </div>
      </div>
    </section>
  );
}

function Contact({ api, profile }) {
  const empty = { name: "", email: "", body: "" };
  const [form, setForm] = useState(empty);
  const [note, setNote] = useState("");
  const [noteType, setNoteType] = useState("");
  const [sending, setSending] = useState(false);
  const submissionKey = useRef(null);
  const field = key => ({
    value: form[key],
    required: true,
    onChange: e => {
      submissionKey.current = null;
      setForm(current => ({ ...current, [key]: e.target.value }));
    }
  });
  const submit = async event => {
    event.preventDefault();
    setSending(true);
    submissionKey.current ||= crypto.randomUUID();
    try {
      const result = await api("/api/contact", form, {
        headers: { "Idempotency-Key": submissionKey.current }
      });
      setForm(empty);
      submissionKey.current = null;
      setNote(result.message || "Your message has been sent successfully.");
      setNoteType("success");
    } catch (error) {
      setNote(error.message);
      setNoteType("error");
    }
    finally { setSending(false); }
  };
  return (
    <section id="contact" className="section contact-section" data-reveal>
      <SectionHeading eyebrow="06 / CONTACT" title="Let's build something meaningful." />
      <div className="contact-grid">
        <div>
          <p>Have a role, project or idea in mind? Send a message and let's start a conversation.</p>
          {profile?.email && <a className="email-link" href={`mailto:${profile.email}`}>{profile.email}</a>}
        </div>
        <form onSubmit={submit}>
          <div className="form-row">
            <input aria-label="Name" placeholder="Your name" maxLength="80" {...field("name")} />
            <input aria-label="Email" type="email" placeholder="Email address" maxLength="254" {...field("email")} />
          </div>
          <textarea aria-label="Message" rows="5" placeholder="Tell me about the opportunity…" maxLength="2000" {...field("body")} />
          <button className="button primary" disabled={sending}>{sending ? "Sending…" : "Send message"} <span>↗</span></button>
          <p className={`form-note ${noteType}`} aria-live="polite">{note}</p>
        </form>
      </div>
    </section>
  );
}

function Chat({ api, name, onClose }) {
  const [messages, setMessages] = useState([{
    role: "bot",
    text: `Hi! Ask me about ${name || "the portfolio owner's"} skills, projects, experience or availability.`
  }]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const send = async text => {
    const message = text || input.trim();
    if (!message) return;
    setMessages(m => [...m, { role: "user", text: message }]);
    setInput("");
    setTyping(true);
    try {
      const response = await api("/api/chat", { message });
      if (typeof response?.answer !== "string" || !response.answer) {
        throw new Error("The assistant returned an empty response.");
      }
      setMessages(m => [...m, { role: "bot", text: response.answer }]);
    } catch (error) {
      setMessages(m => [...m, { role: "bot", text: error.message }]);
    } finally { setTyping(false); }
  };
  return (
    <aside className="chat-panel" aria-label="Portfolio AI assistant">
      <header><div><span className="bot-dot" /><b>Portfolio Assistant</b></div><button onClick={onClose} aria-label="Close">×</button></header>
      <div className="chat-messages">
        {messages.map((message, i) => <p key={i} className={message.role}>{message.text}</p>)}
        {typing && <p className="bot typing"><span /><span /><span /></p>}
      </div>
      <div className="suggestions">
        {[
          `What projects has ${name || "the portfolio owner"} built?`,
          `What technologies does ${name || "the portfolio owner"} know?`,
          "Is the portfolio owner available?"
        ].map(s =>
          <button key={s} onClick={() => send(s)}>{s}</button>)}
      </div>
      <form onSubmit={e => { e.preventDefault(); send(); }}>
        <input value={input} onChange={e => setInput(e.target.value)}
          placeholder={`Ask about ${name || "the portfolio"}…`} aria-label="Chat message" />
        <button aria-label="Send">↗</button>
      </form>
    </aside>
  );
}

function CommandPalette({ onClose }) {
  const [query, setQuery] = useState("");
  const items = nav.filter(([, id]) => `${nav.find(n => n[1] === id)?.[0]} ${id}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="palette-backdrop" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="palette">
        <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Jump to…" />
        <div>{items.map(([label, id]) => <a key={id} href={`#${id}`} onClick={onClose}>{label}<span>↗</span></a>)}</div>
      </div>
    </div>
  );
}
