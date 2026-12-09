const KNOWN = {
  "MongoDB": /\bmongo(db)?\b/i, "Express": /\bexpress(\.?js)?\b/i, "React": /\breact(\.?js)?\b(?!\s*native)/i,
  "Node.js": /\bnode(\.?js)?\b/i, "Python": /\bpython\b/i, "Django": /\bdjango\b/i, "Flask": /\bflask\b/i,
  "REST API": /\brest(ful)?\b[\s-]*apis?\b/i, "JWT": /\bjwt\b/i, "WebRTC": /\bwebrtc\b/i,
  "Socket.IO": /\bsocket\.?io\b/i, "MySQL": /\bmysql\b/i, "PostgreSQL": /\bpostgres(ql)?\b/i,
  "Tailwind CSS": /\btailwind\b/i, "Bootstrap": /\bbootstrap\b/i, "Vercel": /\bvercel\b/i, "Netlify": /\bnetlify\b/i,
  // Common JD skills jo abhi list me nahi: honest gap dikhane ke liye
  "TypeScript": /\btypescript\b/i, "Next.js": /\bnext\.?js\b/i, "Java": /\bjava\b/i, "AWS": /\baws\b/i,
  "Docker": /\bdocker\b/i, "Kubernetes": /\bkubernetes\b/i, "Redis": /\bredis\b/i, "GraphQL": /\bgraphql\b/i,
  "Angular": /\bangular\b/i, "React Native": /\breact\s*native\b/i, "C++": /\bc\+\+/i, "Git": /\bgit\b/i
};

export function matchJD(text, skills, projects) {
  const mine = new Set(skills.flatMap(s => s.items));
  const asked = Object.keys(KNOWN).filter(k => KNOWN[k].test(text));
  const matched = asked.filter(k => mine.has(k)).map(skill => ({
    skill, projects: projects.filter(p => p.stack.includes(skill)).map(p => p.title)
  }));
  return { matched, notListed: asked.filter(k => !mine.has(k)) };
}
