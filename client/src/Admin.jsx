import { useCallback, useEffect, useState } from "react";
import ImageWithFallback from "./ImageWithFallback.jsx";

const navigation = [
  ["Overview", "overview"],
  ["Profile", "profile"],
  ["Projects", "projects"],
  ["Resume", "resume"],
  ["Social links", "social"],
  ["Skills", "skills"],
  ["Experience", "experience"]
];

const emptyProfile = {
  name: "", role: "", tagline: "", about: "", photo: "", education: "",
  batch: "", locations: "", email: "", availability: true
};
const emptySocialLinks = { github: "", linkedin: "", leetcode: "", website: "", email: "" };
const emptyProject = {
  title: "", summary: "", description: "", stack: "", live: "", code: "",
  thumbnail: "", thumbnailPublicId: "", order: 0
};
const emptySkill = { group: "", items: "", order: 0 };
const emptyExperience = { title: "", org: "", period: "", description: "", order: 0 };

export default function AdminDashboard() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [password, setPassword] = useState("");
  const [section, setSection] = useState("overview");
  const [profile, setProfile] = useState(emptyProfile);
  const [social, setSocial] = useState(emptySocialLinks);
  const [projects, setProjects] = useState([]);
  const [skills, setSkills] = useState([]);
  const [experience, setExperience] = useState([]);
  const [resume, setResume] = useState(null);
  const [projectForm, setProjectForm] = useState(emptyProject);
  const [editingProject, setEditingProject] = useState("");
  const [skillForm, setSkillForm] = useState(emptySkill);
  const [editingSkill, setEditingSkill] = useState("");
  const [experienceForm, setExperienceForm] = useState(emptyExperience);
  const [editingExperience, setEditingExperience] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const request = useCallback(async (url, options = {}) => {
    const headers = { ...options.headers };
    if (options.body && !(options.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }
    const response = await fetch(url, { ...options, headers, credentials: "same-origin" });
    const json = await response.json().catch(() => null);
    if (!response.ok) {
      const requestError = new Error(json?.data?.error || `Request failed (${response.status}).`);
      requestError.status = response.status;
      throw requestError;
    }
    if (!json || !Object.hasOwn(json, "data")) throw new Error("The server returned an invalid response.");
    return json.data;
  }, []);

  const loadDashboard = useCallback(async () => {
    const session = await request("/api/admin/session");
    if (!session.authenticated) {
      setAuthenticated(false);
      return;
    }
    const [savedProfile, savedProjects, savedSkills, savedExperience, savedSocial, savedResume] =
      await Promise.all([
        request("/api/admin/profile"),
        request("/api/admin/projects"),
        request("/api/admin/skills"),
        request("/api/admin/experience"),
        request("/api/social-links"),
        request("/api/resume")
      ]);
    setProfile({ ...emptyProfile, ...savedProfile });
    setProjects(savedProjects);
    setSkills(savedSkills);
    setExperience(savedExperience);
    setSocial({ ...emptySocialLinks, ...savedSocial });
    setResume(savedResume);
    setAuthenticated(true);
  }, [request]);

  useEffect(() => {
    let active = true;
    loadDashboard().catch(requestError => {
      if (active && requestError.status !== 401) setError(requestError.message);
    }).finally(() => {
      if (active) setCheckingSession(false);
    });
    return () => { active = false; };
  }, [loadDashboard]);

  const notify = (message = "") => {
    setError("");
    setNotice(message);
  };
  const fail = requestError => {
    setNotice("");
    setError(requestError.message);
  };
  const change = setter => event => setter(current => ({ ...current, [event.target.name]: event.target.value }));
  const login = async event => {
    event.preventDefault();
    setBusy(true);
    notify();
    try {
      await request("/api/admin/login", { method: "POST", body: JSON.stringify({ password }) });
      setPassword("");
      await loadDashboard();
    } catch (requestError) {
      fail(requestError);
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async event => {
    event.preventDefault();
    setBusy(true);
    notify();
    try {
      setProfile({ ...emptyProfile, ...(await request("/api/admin/profile", {
        method: "PUT", body: JSON.stringify(profile)
      })) });
      setNotice("Profile changes saved.");
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };

  const saveSocial = async event => {
    event.preventDefault();
    setBusy(true);
    notify();
    try {
      setSocial({ ...emptySocialLinks, ...(await request("/api/admin/social-links", {
        method: "PUT", body: JSON.stringify(social)
      })) });
      setNotice("Social links saved.");
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };

  const upload = async (endpoint, file) => {
    if (!file) return null;
    const body = new FormData();
    body.append("file", file);
    return request(endpoint, { method: "POST", body });
  };
  const testCloudinary = async () => {
    setBusy(true);
    notify();
    try {
      const result = await request("/api/admin/cloudinary/diagnostics", { method: "POST" });
      setNotice(result.message);
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };
  const uploadProfileImage = async event => {
    setUploading(true);
    notify();
    try {
      const asset = await upload("/api/admin/uploads/image", event.target.files[0]);
      if (asset) setProfile(current => ({ ...current, photo: asset.url, photoPublicId: asset.publicId }));
      if (asset) setNotice("Profile image uploaded. Save the profile to publish it.");
    } catch (requestError) { fail(requestError); }
    finally { setUploading(false); event.target.value = ""; }
  };
  const uploadProjectImage = async event => {
    setUploading(true);
    notify();
    try {
      const asset = await upload("/api/admin/uploads/image", event.target.files[0]);
      if (asset) setProjectForm(current => ({
        ...current, thumbnail: asset.url, thumbnailPublicId: asset.publicId
      }));
      if (asset) setNotice("Thumbnail uploaded. Save the project to publish it.");
    } catch (requestError) { fail(requestError); }
    finally { setUploading(false); event.target.value = ""; }
  };
  const uploadResume = async event => {
    setUploading(true);
    notify();
    try {
      const saved = await upload("/api/admin/resume", event.target.files[0]);
      if (saved) {
        setResume(saved);
        setProfile(current => ({ ...current, resume: saved.url }));
        setNotice("Resume uploaded and published.");
      }
    } catch (requestError) { fail(requestError); }
    finally { setUploading(false); event.target.value = ""; }
  };
  const deleteResume = async () => {
    if (!window.confirm("Delete the currently uploaded resume?")) return;
    setBusy(true);
    notify();
    try {
      await request("/api/admin/resume", { method: "DELETE" });
      setResume(null);
      setProfile(current => ({ ...current, resume: "" }));
      setNotice("Resume deleted.");
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };

  const resetProject = () => {
    setEditingProject("");
    setProjectForm({ ...emptyProject, order: projects.length + 1 });
  };
  const editProject = project => {
    setEditingProject(project.slug);
    setProjectForm({
      ...emptyProject,
      ...project,
      stack: (project.stack || []).join(", ")
    });
    setSection("projects");
  };
  const saveProject = async event => {
    event.preventDefault();
    setBusy(true);
    notify();
    const payload = {
      ...projectForm,
      stack: projectForm.stack.split(",").map(value => value.trim()).filter(Boolean)
    };
    try {
      const saved = await request(editingProject
        ? `/api/admin/projects/${encodeURIComponent(editingProject)}`
        : "/api/admin/projects", {
        method: editingProject ? "PUT" : "POST", body: JSON.stringify(payload)
      });
      setProjects(current => editingProject
        ? current.map(project => project.slug === editingProject ? saved : project).sort((a, b) => a.order - b.order)
        : [...current, saved].sort((a, b) => a.order - b.order));
      setNotice(editingProject ? "Project updated." : "Project added.");
      resetProject();
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };
  const deleteProject = async project => {
    if (!window.confirm(`Delete "${project.title}"? This cannot be undone.`)) return;
    setBusy(true);
    notify();
    try {
      await request(`/api/admin/projects/${encodeURIComponent(project.slug)}`, { method: "DELETE" });
      setProjects(current => current.filter(item => item.slug !== project.slug));
      if (editingProject === project.slug) resetProject();
      setNotice("Project deleted.");
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };

  const resetSkill = () => {
    setEditingSkill("");
    setSkillForm({ ...emptySkill, order: skills.length + 1 });
  };
  const editSkill = skill => {
    setEditingSkill(skill._id);
    setSkillForm({ group: skill.group, items: skill.items.join(", "), order: skill.order || 0 });
  };
  const saveSkill = async event => {
    event.preventDefault();
    setBusy(true);
    notify();
    try {
      const saved = await request(editingSkill ? `/api/admin/skills/${editingSkill}` : "/api/admin/skills", {
        method: editingSkill ? "PUT" : "POST",
        body: JSON.stringify({
          ...skillForm,
          items: skillForm.items.split(",").map(value => value.trim()).filter(Boolean)
        })
      });
      setSkills(current => (editingSkill
        ? current.map(skill => skill._id === editingSkill ? saved : skill)
        : [...current, saved]).sort((a, b) => a.order - b.order));
      resetSkill();
      setNotice(editingSkill ? "Skill category updated." : "Skill category added.");
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };
  const deleteSkill = async skill => {
    if (!window.confirm(`Delete the "${skill.group}" skill category?`)) return;
    setBusy(true);
    notify();
    try {
      await request(`/api/admin/skills/${skill._id}`, { method: "DELETE" });
      setSkills(current => current.filter(item => item._id !== skill._id));
      if (editingSkill === skill._id) resetSkill();
      setNotice("Skill category deleted.");
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };

  const resetExperience = () => {
    setEditingExperience("");
    setExperienceForm({ ...emptyExperience, order: experience.length + 1 });
  };
  const editExperience = item => {
    setEditingExperience(item._id);
    setExperienceForm({ ...emptyExperience, ...item });
  };
  const saveExperience = async event => {
    event.preventDefault();
    setBusy(true);
    notify();
    try {
      const saved = await request(editingExperience
        ? `/api/admin/experience/${editingExperience}`
        : "/api/admin/experience", {
        method: editingExperience ? "PUT" : "POST",
        body: JSON.stringify(experienceForm)
      });
      setExperience(current => (editingExperience
        ? current.map(item => item._id === editingExperience ? saved : item)
        : [...current, saved]).sort((a, b) => a.order - b.order));
      resetExperience();
      setNotice(editingExperience ? "Experience updated." : "Experience added.");
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };
  const deleteExperience = async item => {
    if (!window.confirm(`Delete "${item.title} at ${item.org}"?`)) return;
    setBusy(true);
    notify();
    try {
      await request(`/api/admin/experience/${item._id}`, { method: "DELETE" });
      setExperience(current => current.filter(entry => entry._id !== item._id));
      if (editingExperience === item._id) resetExperience();
      setNotice("Experience entry deleted.");
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };

  const logout = async () => {
    setBusy(true);
    notify();
    try {
      await request("/api/admin/logout", { method: "POST" });
      setAuthenticated(false);
    } catch (requestError) { fail(requestError); }
    finally { setBusy(false); }
  };

  const completionFields = [profile.name, profile.role, profile.tagline, profile.about,
    profile.photo, profile.education, profile.email, profile.locations];
  const completion = Math.round(completionFields.filter(Boolean).length / completionFields.length * 100);

  if (checkingSession) return <main className="boot"><div className="loader" /><p>Opening admin dashboard…</p></main>;
  if (!authenticated) return (
    <main className="admin-login-page">
      <form className="admin-card admin-login" onSubmit={login}>
        <p className="eyebrow">PORTFOLIO MANAGEMENT</p>
        <h1>Admin sign in</h1>
        <p>Sign in to update your public portfolio.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <Field label="Admin password" name="password" type="password" value={password}
          onChange={event => setPassword(event.target.value)} autoComplete="current-password" required />
        <button className="button primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <a className="admin-back-link" href="/">Back to portfolio ↗</a>
      </form>
    </main>
  );

  return (
    <div className="cms">
      <aside className="cms-sidebar">
        <a className="brand cms-brand" href="/"><span className="brand-mark">A</span><span>Portfolio CMS</span></a>
        <nav aria-label="Admin navigation">
          {navigation.map(([label, id]) => (
            <button type="button" key={id} className={section === id ? "active" : ""}
              onClick={() => { setSection(id); notify(); }}>
              <span aria-hidden="true">{({ overview: "▦", profile: "◉", projects: "◇", resume: "⇧", social: "↗", skills: "✳", experience: "⌁" })[id]}</span>
              {label}
            </button>
          ))}
        </nav>
        <div className="cms-sidebar-bottom">
          <a href="/" target="_blank" rel="noreferrer">View portfolio ↗</a>
          <button type="button" onClick={logout} disabled={busy}>Sign out</button>
        </div>
      </aside>

      <main className="cms-main">
        <header className="cms-topbar">
          <div><p className="eyebrow">PORTFOLIO MANAGEMENT</p><h1>{navigation.find(([, id]) => id === section)?.[0]}</h1></div>
          <a className="button secondary cms-view-link" href="/" target="_blank" rel="noreferrer">View site ↗</a>
        </header>
        {error && <div className="cms-alert error" role="alert">{error}</div>}
        {notice && <div className="cms-alert admin-success" role="status">{notice}</div>}

        {section === "overview" && (
          <section className="cms-content">
            <div className="cms-welcome admin-card">
              <div><p className="eyebrow">WELCOME BACK</p><h2>{profile.name || "Your portfolio"}</h2>
                <p>Manage your content here. Saved changes appear on your public site automatically.</p></div>
              <div className="cms-completion"><strong>{completion}%</strong><span>Profile completion</span>
                <div><span style={{ width: `${completion}%` }} /></div></div>
            </div>
            <div className="cms-stat-grid">
              <Stat label="Projects" value={projects.length} icon="◇" />
              <Stat label="Skills" value={skills.reduce((total, category) => total + category.items.length, 0)} icon="✳" />
              <Stat label="Experience entries" value={experience.length} icon="⌁" />
              <Stat label="Resume" value={resume ? "Uploaded" : "Not uploaded"} icon="⇧" />
            </div>
            <div className="admin-card cms-quick-links">
              <h2>Manage your portfolio</h2>
              <div>{navigation.slice(1).map(([label, id]) => <button key={id} type="button"
                onClick={() => setSection(id)}>{label}<span>→</span></button>)}</div>
            </div>
          </section>
        )}

        {section === "profile" && (
          <form className="admin-card cms-content cms-form" onSubmit={saveProfile}>
            <div className="cms-card-heading"><div><h2>Profile information</h2>
              <p>These details are shown in your portfolio introduction and about section.</p></div></div>
            <div className="cms-form-grid">
              <Field label="Full name" name="name" value={profile.name} onChange={change(setProfile)} required maxLength={100} />
              <Field label="Professional designation" name="role" value={profile.role} onChange={change(setProfile)} required maxLength={120} />
              <Field label="Profile tagline" name="tagline" value={profile.tagline} onChange={change(setProfile)} maxLength={500} />
              <Field label="Education" name="education" value={profile.education} onChange={change(setProfile)} maxLength={200} />
              <Field label="Batch" name="batch" value={profile.batch} onChange={change(setProfile)} maxLength={100} />
              <Field label="Preferred locations" name="locations" value={profile.locations} onChange={change(setProfile)} maxLength={300} />
              <Field label="Contact email" name="email" type="email" value={profile.email} onChange={change(setProfile)} maxLength={254} />
              <label className="cms-field"><span>Availability status</span><select name="availability" value={String(profile.availability)}
                onChange={event => setProfile(current => ({ ...current, availability: event.target.value === "true" }))}>
                <option value="true">Available for opportunities</option><option value="false">Not currently available</option>
              </select></label>
            </div>
            <Field label="About me" name="about" multiline rows={5} value={profile.about} onChange={change(setProfile)} maxLength={5000} />
            <div className="cms-image-editor">
              <div><span>Profile image</span><p>JPEG, PNG, or WebP · up to 5 MB</p>
                {profile.photo && <ImageWithFallback src={profile.photo} alt="Current profile"
                  fallback={<div className="cms-image-placeholder">Image unavailable</div>} />}</div>
              <label className="button secondary">Upload image<input type="file" accept="image/jpeg,image/png,image/webp"
                onChange={uploadProfileImage} disabled={uploading} /></label>
              <button className="button secondary" type="button" onClick={testCloudinary} disabled={busy || uploading}>
                Test Cloudinary
              </button>
              {profile.photo && <button className="button secondary" type="button"
                onClick={() => setProfile(current => ({ ...current, photo: "", photoPublicId: "" }))}>Remove image</button>}
            </div>
            <FormActions busy={busy} label="Save changes" />
          </form>
        )}

        {section === "projects" && (
          <div className="cms-content">
            <section className="admin-card">
              <div className="cms-card-heading"><div><h2>Projects</h2><p>{projects.length} published project{projects.length === 1 ? "" : "s"}</p></div>
                <button className="button primary" type="button" onClick={resetProject}>Add project</button></div>
              {!projects.length ? <EmptyState text="No projects yet. Add your first project below." /> :
                <div className="cms-item-list">{projects.map(project => (
                  <article className="cms-item" key={project.slug}>
                    {project.thumbnail
                      ? <ImageWithFallback src={project.thumbnail} alt=""
                          fallback={<div className="cms-item-icon">◇</div>} />
                      : <div className="cms-item-icon">◇</div>}
                    <div className="cms-item-copy"><h3>{project.title}</h3><p>{project.summary}</p>
                      <small>Order {project.order} · {(project.stack || []).join(", ")}</small></div>
                    <div className="cms-item-actions">
                      <button className="button secondary" type="button" onClick={() => editProject(project)}>Edit</button>
                      <button className="button secondary" type="button" onClick={() => deleteProject(project)} disabled={busy}>Delete</button>
                    </div>
                  </article>
                ))}</div>}
            </section>
            <form className="admin-card cms-form" onSubmit={saveProject}>
              <div className="cms-card-heading"><div><h2>{editingProject ? "Edit project" : "Add a project"}</h2>
                <p>Write the details visitors see in your selected work.</p></div></div>
              <div className="cms-form-grid">
                <Field label="Project title" name="title" value={projectForm.title} onChange={change(setProjectForm)} required maxLength={120} />
                <Field label="Display order" name="order" type="number" min="0" max="9999" value={projectForm.order} onChange={change(setProjectForm)} required />
                <Field label="Live project URL" name="live" type="url" value={projectForm.live} onChange={change(setProjectForm)} />
                <Field label="GitHub repository URL" name="code" type="url" value={projectForm.code} onChange={change(setProjectForm)} />
              </div>
              <Field label="Short summary" name="summary" multiline rows={2} value={projectForm.summary} onChange={change(setProjectForm)} required maxLength={500} />
              <Field label="Detailed description" name="description" multiline rows={4} value={projectForm.description} onChange={change(setProjectForm)} maxLength={5000} />
              <Field label="Technology stack" name="stack" value={projectForm.stack} onChange={change(setProjectForm)} placeholder="React, Node.js, MongoDB" />
              <div className="cms-image-editor">
                <div><span>Project thumbnail</span><p>JPEG, PNG, or WebP · up to 5 MB</p>
                  {projectForm.thumbnail && <ImageWithFallback src={projectForm.thumbnail}
                    alt="Project thumbnail preview"
                    fallback={<div className="cms-image-placeholder">Image unavailable</div>} />}</div>
                <label className="button secondary">Upload thumbnail<input type="file" accept="image/jpeg,image/png,image/webp"
                  onChange={uploadProjectImage} disabled={uploading} /></label>
                <button className="button secondary" type="button" onClick={testCloudinary} disabled={busy || uploading}>
                  Test Cloudinary
                </button>
                {projectForm.thumbnail && <button className="button secondary" type="button"
                  onClick={() => setProjectForm(current => ({ ...current, thumbnail: "", thumbnailPublicId: "" }))}>Remove thumbnail</button>}
              </div>
              <FormActions busy={busy} label={editingProject ? "Save changes" : "Add project"}
                onCancel={editingProject ? resetProject : null} />
            </form>
          </div>
        )}

        {section === "resume" && (
          <section className="admin-card cms-content">
            <div className="cms-card-heading"><div><h2>Resume</h2><p>Upload a PDF that visitors can download from your portfolio.</p></div></div>
            <div className="cms-resume-card">
              <span className="cms-resume-icon">PDF</span>
              <div>{resume ? <><strong>{resume.fileName || "Current resume"}</strong>
                <p>{resume.bytes ? `${(resume.bytes / 1024 / 1024).toFixed(2)} MB · ` : ""}Available to visitors</p>
                <a href={resume.url} target="_blank" rel="noreferrer">Preview current resume ↗</a></>
                : <><strong>No resume uploaded</strong><p>The public Download Resume button is hidden until a resume is added.</p></>}</div>
              {resume && <button className="button secondary" type="button" onClick={deleteResume} disabled={busy}>Delete</button>}
            </div>
            <label className="button primary cms-file-button">{resume ? "Replace resume" : "Upload PDF resume"}
              <input type="file" accept="application/pdf,.pdf" onChange={uploadResume} disabled={uploading} />
            </label>
            <p className="cms-help">PDF only · maximum 5 MB. Uploads are stored in Cloudinary, not on the Render server.</p>
          </section>
        )}

        {section === "social" && (
          <form className="admin-card cms-content cms-form" onSubmit={saveSocial}>
            <div className="cms-card-heading"><div><h2>Social links</h2><p>Empty links are hidden from the public portfolio.</p></div></div>
            <div className="cms-form-grid">
              <Field label="GitHub URL" name="github" type="url" value={social.github} onChange={change(setSocial)} placeholder="https://github.com/username" />
              <Field label="LinkedIn URL" name="linkedin" type="url" value={social.linkedin} onChange={change(setSocial)} placeholder="https://linkedin.com/in/username" />
              <Field label="LeetCode URL" name="leetcode" type="url" value={social.leetcode} onChange={change(setSocial)} placeholder="https://leetcode.com/username" />
              <Field label="Personal website URL" name="website" type="url" value={social.website} onChange={change(setSocial)} placeholder="https://example.com" />
              <Field label="Contact email" name="email" type="email" value={social.email} onChange={change(setSocial)} />
            </div>
            <FormActions busy={busy} label="Save social links" />
          </form>
        )}

        {section === "skills" && (
          <div className="cms-content">
            <section className="admin-card">
              <div className="cms-card-heading"><div><h2>Skills and categories</h2><p>Manage skill names within each display category.</p></div></div>
              {!skills.length ? <EmptyState text="No skill categories have been added." /> :
                <div className="cms-item-list">{skills.map(skill => (
                  <article className="cms-item cms-item-simple" key={skill._id}>
                    <div className="cms-item-copy"><h3>{skill.group}</h3><p>{skill.items.join(" · ") || "No skills in this category"}</p>
                      <small>Order {skill.order}</small></div>
                    <div className="cms-item-actions">
                      <button className="button secondary" type="button" onClick={() => editSkill(skill)}>Edit</button>
                      <button className="button secondary" type="button" onClick={() => deleteSkill(skill)} disabled={busy}>Delete</button>
                    </div>
                  </article>
                ))}</div>}
            </section>
            <form className="admin-card cms-form" onSubmit={saveSkill}>
              <div className="cms-card-heading"><div><h2>{editingSkill ? "Edit skill category" : "Add skill category"}</h2></div></div>
              <div className="cms-form-grid">
                <Field label="Category name" name="group" value={skillForm.group} onChange={change(setSkillForm)} required maxLength={80} />
                <Field label="Display order" name="order" type="number" min="0" max="9999" value={skillForm.order} onChange={change(setSkillForm)} required />
              </div>
              <Field label="Skills (comma separated)" name="items" value={skillForm.items} onChange={change(setSkillForm)} placeholder="React, JavaScript, CSS" />
              <FormActions busy={busy} label={editingSkill ? "Save changes" : "Add category"}
                onCancel={editingSkill ? resetSkill : null} />
            </form>
          </div>
        )}

        {section === "experience" && (
          <div className="cms-content">
            <section className="admin-card">
              <div className="cms-card-heading"><div><h2>Experience</h2><p>Manage positions and professional history.</p></div></div>
              {!experience.length ? <EmptyState text="No experience entries have been added." /> :
                <div className="cms-item-list">{experience.map(item => (
                  <article className="cms-item cms-item-simple" key={item._id}>
                    <div className="cms-item-copy"><h3>{item.title} · {item.org}</h3><p>{item.period}</p>
                      {item.description && <small>{item.description}</small>}</div>
                    <div className="cms-item-actions">
                      <button className="button secondary" type="button" onClick={() => editExperience(item)}>Edit</button>
                      <button className="button secondary" type="button" onClick={() => deleteExperience(item)} disabled={busy}>Delete</button>
                    </div>
                  </article>
                ))}</div>}
            </section>
            <form className="admin-card cms-form" onSubmit={saveExperience}>
              <div className="cms-card-heading"><div><h2>{editingExperience ? "Edit experience" : "Add experience"}</h2></div></div>
              <div className="cms-form-grid">
                <Field label="Designation" name="title" value={experienceForm.title} onChange={change(setExperienceForm)} required maxLength={120} />
                <Field label="Organization" name="org" value={experienceForm.org} onChange={change(setExperienceForm)} required maxLength={120} />
                <Field label="Duration" name="period" value={experienceForm.period} onChange={change(setExperienceForm)} required maxLength={120} />
                <Field label="Display order" name="order" type="number" min="0" max="9999" value={experienceForm.order} onChange={change(setExperienceForm)} required />
              </div>
              <Field label="Description" name="description" multiline rows={4} value={experienceForm.description} onChange={change(setExperienceForm)} maxLength={3000} />
              <FormActions busy={busy} label={editingExperience ? "Save changes" : "Add experience"}
                onCancel={editingExperience ? resetExperience : null} />
            </form>
          </div>
        )}
      </main>
    </div>
  );
}

function Field({ label, name, value, onChange, type = "text", multiline = false, ...props }) {
  const controlProps = { id: name, name, value: value ?? "", onChange, ...props };
  return <label className="cms-field" htmlFor={name}><span>{label}</span>
    {multiline ? <textarea {...controlProps} /> : <input type={type} {...controlProps} />}</label>;
}

function FormActions({ busy, label, onCancel }) {
  return <div className="admin-form-actions cms-form-actions">
    <button className="button primary" disabled={busy}>{busy ? "Saving…" : label}</button>
    {onCancel && <button type="button" className="button secondary" onClick={onCancel}>Cancel</button>}
  </div>;
}

function Stat({ label, value, icon }) {
  return <article className="admin-card cms-stat"><span className="cms-stat-icon">{icon}</span>
    <span>{label}</span><strong>{value}</strong></article>;
}

function EmptyState({ text }) {
  return <p className="cms-empty">{text}</p>;
}
