// APNA DATA YAHAN EDIT KARO, phir `npm run seed` chalao.
export const profile = {
  name: "Aditya Pandey",
  role: "Java Full Stack Developer",
  tagline: "I build real-time and AI-integrated web applications with React, Node.js and modern technologies.",
  about: "I enjoy turning complex ideas into clear, reliable experiences.",
  education: "Engineering",
  batch: "Engineering, 2026 batch",
  locations: "Noida, Lucknow, Bangalore",
  photo: "",
  availability: true,
  // Khaali links page par nahi dikhte
  email: "",
  github: "",
  linkedin: "",
  resume: ""
};

export const projects = [
  { slug: "interviox", order: 1, title: "IntervioX",
    summary: "A video interview platform built on WebRTC.",
    stack: ["WebRTC"], live: "", code: "" },
  { slug: "ai-healthcare", order: 2, title: "AI Healthcare Platform",
    summary: "MERN stack healthcare platform with an AI chatbot.",
    stack: ["MongoDB", "Express", "React", "Node.js", "AI"], live: "", code: "" },
  { slug: "budget-manager", order: 3, title: "Budget Manager",
    summary: "An application for managing budgets.",
    stack: [], live: "", code: "" }
];

export const skills = [
  { group: "MERN", items: ["MongoDB", "Express", "React", "Node.js"] },
  { group: "Python", items: ["Python", "Django", "Flask"] },
  { group: "Real-time and APIs", items: ["REST API", "JWT", "WebRTC", "Socket.IO"] },
  { group: "Databases", items: ["MySQL", "PostgreSQL"] },
  { group: "UI and Deploy", items: ["Tailwind CSS", "Bootstrap", "Vercel", "Netlify"] }
];

export const experience = [
  { slug: "ibm", order: 1, title: "Full Stack Intern", org: "IBM", period: "Mid 2025" }
];
