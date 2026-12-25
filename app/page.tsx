import type { Metadata } from "next";
import Image from "next/image";
import { ArrowUp, FileText, Mail, MapPin } from "lucide-react";
import face from "./icon.png";
import { contact, resumeUrl } from "./content";
import { Navigation } from "./navigation";
import { connection } from "next/server";
import { api, analyticsEnabled } from "../lib/api";
import { Analytics } from "./analytics";
import type { Card, Job } from "../lib/types";
import { ProjectCard, JobCard } from "./cards";

export const metadata: Metadata = {
  openGraph: {
    type: "website",
    url: "https://www.tianqipan.ca/",
    images: [
      {
        url: "https://www.tianqipan.ca/tianqi-pan-ember.png",
        type: "image/png",
        width: 1200,
        height: 627,
        alt: "Tianqi Pan’s software engineering and AI portfolio, featuring Ember coding against the Toronto skyline.",
      },
    ],
  },
};

function Contacts() {
  const icons = {
    GitHub: <svg viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 .8a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.56v-2.14c-3.21.69-3.89-1.36-3.89-1.36-.52-1.34-1.28-1.7-1.28-1.7-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.97.1-.75.4-1.26.74-1.55-2.56-.29-5.26-1.28-5.26-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.51-1.46.12-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.24 2.76.12 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.71 5.4-5.28 5.69.42.36.79 1.06.79 2.14v3.16c0 .31.21.67.79.56A11.5 11.5 0 0 0 12 .8Z"/>
    </svg>,
    LinkedIn: <svg viewBox="0 0 24 24" fill="currentColor">
      <path fillRule="evenodd" d="M3 1h18a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2Zm1.5 8.4h3.2v10.2H4.5Zm-.25-3.26a1.85 1.85 0 1 0 3.7 0 1.85 1.85 0 0 0-3.7 0ZM10 9.4h3.05v1.4h.04c.42-.8 1.45-1.67 3-1.67 3.2 0 3.8 2.1 3.8 4.88v5.59h-3.18v-4.97c0-1.18-.02-2.72-1.66-2.72-1.66 0-1.91 1.3-1.91 2.64v5.05H10Z"/>
    </svg>,
    Email: <Mail />,
  };
  return (
    <div className="contacts">
      {(Object.keys(contact) as (keyof typeof contact)[]).map(name => {
        return <a key={name} href={contact[name]} aria-label={name}>{icons[name]}</a>;
      })}
    </div>
  );
}

export default async function Home() {
  await connection();
  const [experience,projects] = await Promise.all([
    api<Job[]>("experiences").catch(()=>null),
    api<Card[]>("projects").catch(()=>null),
  ]);
  return (
    <div id="top">
      <Navigation />
      <main className="wrap">
        <section id="intro" aria-label="Introduction">
          <div className="bio">
            <h1>Hi, I’m <span>Tianqi Pan<svg aria-hidden="true" viewBox="0 0 320 18" preserveAspectRatio="none">
              <path d="M4 12Q136 -5 316 9Q322 10 315 14Q151 7 6 18Q-4 17 4 12Z" fill="#ffbf17"/>
            </svg></span>.</h1>
            <p>I’m a second-year <strong>Computer Science</strong> and <strong>Statistics</strong> student at the University of Toronto. I’m interested in AI agents, machine learning, and building reliable software.</p>
            <div className="education">
              <Image src="/education.webp" width={32} height={32} alt="" unoptimized/>
              <div>
                <strong>University of Toronto</strong> <span>· St. George · Toronto, ON</span>
                <p>Honours BSc · Double major in Computer Science and Statistics</p>
                <p>Expected April 2029 · CGPA 4.0/4.0</p>
                <p>Arts &amp; Science Internship Program (ASIP) · Dean’s&nbsp;List&nbsp;Scholar (2026)</p>
              </div>
            </div>
            <div className="actions">
              <a className="button" href={resumeUrl}><FileText size={18}/>View résumé</a>
              <Contacts />
            </div>
          </div>
          <figure>
            <Image src="/mascot-hero.webp" width={1200} height={800} alt="Ember, a fox boy in an oversized black sweater, coding against the Toronto skyline" preload unoptimized />
            <figcaption><MapPin size={16}/> Toronto, Canada</figcaption>
          </figure>
        </section>

        <section id="experience">
          <h2><Image src="/experience.webp" alt="" width={34} height={34} unoptimized/>Experience</h2>
          {experience?.map(job => <JobCard key={job.id} job={job}/>)}
          {!experience && <p role="status">Experience is temporarily unavailable. Please try again shortly.</p>}
        </section>

        <section id="projects">
          <h2><Image src="/projects.webp" alt="" width={34} height={34} unoptimized/>Personal projects</h2>
          <div className="projects">
            {projects?.map(p => <ProjectCard key={p.id} project={p} slug={p.slug}/>)}
            {!projects && <p role="status">Projects are temporarily unavailable. Please try again shortly.</p>}
          </div>
        </section>

        <section id="about">
          <h2><Image src={face} alt="" width={36} height={36} unoptimized/>About me</h2>
          <p>I like to understand what happens beneath the tools I use. That curiosity led me to build a neural network from scratch and explore how vectorized calculations can speed up a music recommendation system.</p>
          <p>Recently, I’ve been exploring how AI agents use tools, remember useful context, and repeat tasks they’ve already learned. I’m especially interested in making those systems reliable and deepening my understanding of machine learning.</p>
        </section>
      </main>
      <footer>
        <div className="wrap">
          <strong>Let’s connect</strong>
          <Contacts/>
          <a href="#top">Back to top <ArrowUp size={16}/></a>
        </div>
      </footer>
      {analyticsEnabled() && <Analytics page="/" />}
    </div>
  );
}
