"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import {
  ArrowDownRight,
  ArrowRight,
  AudioLines,
  BadgeCheck,
  Check,
  ChevronRight,
  Droplet,
  Flag,
  Lamp,
  MapPin,
  Mic2,
  ShieldCheck,
  Trash2,
  UsersRound,
} from "lucide-react";
import type { Complaint, ComplaintCategory } from "@/types/complaint";
import { complaintStore } from "@/lib/storage";
import "./landing.css";

const categoryInfo: Record<ComplaintCategory, { label: string; Icon: typeof Trash2 }> = {
  garbage: { label: "Garbage", Icon: Trash2 },
  water: { label: "Water", Icon: Droplet },
  streetlight: { label: "Streetlight", Icon: Lamp },
};

function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduceMotion = useReducedMotion();
  return <motion.div
    className={className}
    initial={reduceMotion ? false : { opacity: 0, y: 22 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.16 }}
    transition={{ duration: reduceMotion ? 0 : 0.58, delay: reduceMotion ? 0 : delay, ease: [0.22, 0.61, 0.36, 1] }}
  >{children}</motion.div>;
}

function AnimatedValue({ value }: { value: number | null }) {
  const reduceMotion = useReducedMotion();
  return <motion.span
    initial={reduceMotion ? false : { opacity: 0, y: 9 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true }}
    transition={{ duration: reduceMotion ? 0 : 0.45 }}
  >{value === null ? "—" : value.toLocaleString()}</motion.span>;
}

function TraceLine({ className = "" }: { className?: string }) {
  return <svg className={`landing-trace ${className}`} viewBox="0 0 1440 82" preserveAspectRatio="none" aria-hidden="true">
    <path className="landing-trace-fill" d="M0 64 248 32 620 65 1044 9 1440 55V82H0Z" />
    <path className="landing-trace-stroke" d="M0 64 248 32 620 65 1044 9 1440 55" />
    {[ [248,32], [620,65], [1044,9], [1422,53] ].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5.5" />)}
  </svg>;
}

function getCounts(complaints: Complaint[]) {
  const reportCount = complaints.reduce((sum, complaint) => sum + complaint.neighbourReportCount, 0);
  const categoryCounts = (Object.keys(categoryInfo) as ComplaintCategory[]).map((category) => ({
    category,
    count: complaints.filter((complaint) => complaint.category === category)
      .reduce((sum, complaint) => sum + complaint.neighbourReportCount, 0),
  }));
  return {
    reportCount,
    categoryCounts,
    verified: complaints.filter((complaint) => complaint.status === "verified_fixed").length,
    open: complaints.filter((complaint) => complaint.status === "open").length,
    awaiting: complaints.filter((complaint) => complaint.status === "awaiting_verification").length,
  };
}

function MapPreview({ complaints }: { complaints: Complaint[] }) {
  const reduceMotion = useReducedMotion();
  const points = useMemo(() => {
    if (complaints.length === 0) return [];
    const latitudes = complaints.map((item) => item.location.latitude);
    const longitudes = complaints.map((item) => item.location.longitude);
    const minLat = Math.min(...latitudes), maxLat = Math.max(...latitudes);
    const minLng = Math.min(...longitudes), maxLng = Math.max(...longitudes);
    const latSpan = Math.max(maxLat - minLat, 0.0001);
    const lngSpan = Math.max(maxLng - minLng, 0.0001);
    return complaints.map((complaint) => ({
      complaint,
      x: 34 + ((complaint.location.longitude - minLng) / lngSpan) * 452,
      y: 28 + ((maxLat - complaint.location.latitude) / latSpan) * 264,
    }));
  }, [complaints]);

  return <div className="landing-map" aria-label={`Map preview with ${points.length} complaint locations`}>
    <svg viewBox="0 0 520 320" role="img" aria-label="Local street map with reported issue markers">
      <rect width="520" height="320" fill="#e8e7dc" />
      <path d="M-15 75 530 236M-12 220 480 -20M88 340 300 -12M388 336 191 -15M-8 145 505 66M21 -12 518 290" className="landing-map-road-minor" />
      <path d="M-30 286 173 212 329 148 555 53" className="landing-map-road-major" />
      <path d="M-15 75 530 236M-12 220 480 -20M88 340 300 -12M388 336 191 -15M-8 145 505 66M21 -12 518 290" className="landing-map-road-center" />
      <path d="M51 28h74v43H51zM342 34h90v38h-90zM207 245h66v41h-66z" className="landing-map-park" />
      {points.map(({ complaint, x, y }, index) => <a key={complaint.id} href={`/app/complaint/${encodeURIComponent(complaint.id)}`} aria-label={`View report: ${complaint.title}`}>
        <motion.circle
          cx={x} cy={y} r="8" className="landing-map-marker"
          initial={false}
          animate={reduceMotion ? { r: 8 } : { r: [7, 9, 7], opacity: [0.88, 1, 0.88] }}
          transition={{ duration: 2.8, delay: (index % 6) * 0.24, repeat: reduceMotion ? 0 : Infinity, ease: "easeInOut" }}
        />
        <circle cx={x} cy={y} r="3" className="landing-map-marker-core" />
      </a>)}
    </svg>
    <Link href="/app" className="landing-map-link">Open neighbourhood map <ArrowRight size={15} aria-hidden="true" /></Link>
  </div>;
}

function StepIcon({ children }: { children: React.ReactNode }) {
  return <span className="step-icon" aria-hidden="true">{children}</span>;
}

export function LandingPage() {
  const heroRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const photoY = useTransform(scrollYProgress, [0, 1], [0, 72]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [dataReady, setDataReady] = useState(false);
  const [dataError, setDataError] = useState(false);
  const [waveActive, setWaveActive] = useState(false);
  const refresh = useCallback(() => {
    try {
      setComplaints(complaintStore.list());
      setDataError(false);
    } catch {
      setDataError(true);
    } finally {
      setDataReady(true);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    const unsubscribe = complaintStore.subscribe(refresh);
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, [refresh]);

  const counts = useMemo(() => getCounts(complaints), [complaints]);
  const categoryMax = Math.max(1, ...counts.categoryCounts.map((item) => item.count));
  const topLocality = complaints.find((item) => item.location.locality)?.location.locality ?? "Neighbourhood overview";
  const shownTotal = dataReady && !dataError ? counts.reportCount : null;
  const shownVerified = dataReady && !dataError ? counts.verified : null;
  const shownOpen = dataReady && !dataError ? counts.open : null;
  const shownAwaiting = dataReady && !dataError ? counts.awaiting : null;

  const titleWords = ["A VOICE FOR", "EVERY STREET"];
  return <div className="landing-page">
    <header className="landing-header">
      <div className="landing-header-inner">
        <Link href="/" className="landing-brand" aria-label="Mohalla Mic home">
          <span className="brand-bars" aria-hidden="true"><i /><i /><i /><i /></span>
          <span>Mohalla Mic</span>
        </Link>
        <nav className="landing-nav" aria-label="Main navigation">
          <a href="#about">About</a>
          <a href="#how-it-works">How it works</a>
          <Link href="/app">Report</Link>
          <Link href="/app#complaints-heading">Neighbourhood</Link>
          <Link href="/brief">Weekly Brief</Link>
        </nav>
        <Link href="/app/report" className="header-report"><Mic2 size={15} aria-hidden="true" />Report an issue</Link>
      </div>
    </header>

    <main>
      <section className="landing-hero" ref={heroRef} aria-labelledby="landing-title">
        <motion.div className="hero-photo" style={{ y: reduceMotion ? 0 : photoY, scale: reduceMotion ? 1 : 1.08 }} aria-hidden="true">
          <Image src="/aerial-crossing.jpg" alt="" fill priority sizes="100vw" className="hero-photo-image" />
        </motion.div>
        <div className="hero-shade" aria-hidden="true" />
        <div className="hero-content">
          <p className="eyebrow eyebrow-light">Voice-first neighbourhood reporting</p>
          <motion.h1 id="landing-title" className="segmented-title" initial={reduceMotion ? false : "hidden"} animate="visible" variants={{ hidden: {}, visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.14 } } }}>
            {titleWords.map((word) => <span className="segmented-line" key={word}><motion.span variants={{ hidden: { opacity: 0, y: 24 }, visible: { opacity: 1, y: 0 } }} transition={{ duration: reduceMotion ? 0 : 0.62, ease: [0.22, 0.61, 0.36, 1] }}>{word}</motion.span></span>)}
          </motion.h1>
          <p className="hero-deck">Report neighbourhood problems together —<br className="desktop-break" /> with your voice, and your neighbours.</p>
          <div className="hero-actions">
            <Link href="/app/report" className="report-now"><Mic2 size={17} aria-hidden="true" />Report now</Link>
            <a href="#how-it-works" className="how-link"><span className="play-triangle" aria-hidden="true" />See how it works</a>
          </div>
          <button type="button" className={`waveform-preview${waveActive ? " is-active" : ""}`} aria-pressed={waveActive} onClick={() => setWaveActive((active) => !active)}>
            <span className="waveform-bars" aria-hidden="true">{[8, 15, 24, 12, 30, 18, 25, 10, 20, 13, 28, 9, 17].map((height, index) => <i key={index} style={{ "--bar-height": `${height}px`, "--bar-delay": `${index * 35}ms` } as CSSProperties} />)}</span>
            <span>{waveActive ? "Waveform preview on" : "Preview voice waveform"}</span>
          </button>
        </div>
        <a className="photo-credit" href="https://unsplash.com/photos/aerial-view-photography-of-people-crossing-road-wuCNi2XfBeE" target="_blank" rel="noreferrer">Photo: Ryoji Iwata / Unsplash</a>
        <TraceLine />
      </section>

      <section id="how-it-works" className="steps-section landing-wrap" aria-labelledby="steps-heading">
        <Reveal className="steps-intro">
          <p className="section-label">How it works <span aria-hidden="true" /></p>
          <h2 id="steps-heading">Report in<br />3 steps</h2>
          <p>Spot a local issue, record it in your own words, and let your neighbours help verify and take it forward.</p>
        </Reveal>
        <div className="steps-grid">
          <Reveal className="step-card" delay={0.08}>
            <div className="step-top"><span className="paper-number">01</span><StepIcon><Mic2 size={48} strokeWidth={1.35} /></StepIcon></div>
            <h3>Speak &amp; report</h3><span className="red-underline" />
            <p>Describe a neighbourhood issue in English, Hindi, or Kannada. Type instead whenever you prefer.</p>
          </Reveal>
          <Reveal className="step-card" delay={0.16}>
            <div className="step-top"><span className="paper-number">02</span><StepIcon><UsersRound size={54} strokeWidth={1.25} /></StepIcon></div>
            <h3>Neighbours verify</h3><span className="red-underline" />
            <p>Reports stay open for neighbours to follow and confirm through the shared neighbourhood view.</p>
          </Reveal>
          <Reveal className="step-card" delay={0.24}>
            <div className="step-top"><span className="paper-number">03</span><StepIcon><Flag size={48} strokeWidth={1.25} /></StepIcon></div>
            <h3>Keep it moving</h3><span className="red-underline" />
            <p>Track a concern’s status and history as the community shares updates.</p>
          </Reveal>
        </div>
      </section>

      <section id="weekly-bulletin" className="bulletin-section" aria-labelledby="bulletin-heading">
        <Reveal className="bulletin-paper">
          <div className="bulletin-topline"><span>MOHALLA MIC <i /> COMMUNITY EDITION</span><span>LOCAL REPORTS · LIVE</span></div>
          <div className="bulletin-heading-row">
            <div><h2 id="bulletin-heading">Weekly Bulletin</h2><p>This neighbourhood, in view</p></div>
            <span className="bulletin-stamp">FROM<br />YOUR<br />MOHALLA</span>
          </div>
          <div className="bulletin-columns">
            {counts.categoryCounts.map(({ category, count }, index) => {
              const { label, Icon } = categoryInfo[category];
              const latest = complaints.find((complaint) => complaint.category === category);
              return <article className="bulletin-column" key={category}>
                <div className="bulletin-category"><Icon size={24} strokeWidth={1.5} aria-hidden="true" /><h3>{label}</h3></div>
                <p className="bulletin-count">{dataError ? "Unavailable" : dataReady ? `${count} ${count === 1 ? "report" : "reports"}` : "Loading reports"}</p>
                <p>{latest ? latest.title : "No reports in this category yet."}</p>
                <motion.div className="bulletin-bar" initial={{ scaleX: 0 }} whileInView={{ scaleX: dataReady && !dataError ? count / categoryMax : 0 }} viewport={{ once: true }} transition={{ duration: reduceMotion ? 0 : 0.75, delay: index * 0.12 }} />
              </article>;
            })}
            <article className="bulletin-column bulletin-verification">
              <div className="bulletin-category"><BadgeCheck size={24} strokeWidth={1.5} aria-hidden="true" /><h3>Neighbour<br />verification</h3></div>
              <p className="bulletin-count">{dataError ? "Unavailable" : dataReady ? `${counts.verified} verified` : "Loading reports"}</p>
              <p>{counts.awaiting ? `${counts.awaiting} awaiting neighbour updates.` : "Check a report’s status and history."}</p>
            </article>
            <aside className="weekly-brief-card">
              <p className="section-label">The weekly brief</p>
              <h3>A clearer view of what neighbours have reported.</h3>
              <Link href="/brief">Read the brief <ArrowRight size={16} aria-hidden="true" /></Link>
            </aside>
          </div>
          <p className="bulletin-footnote">{dataError ? "Local complaint data is unavailable in this browser." : dataReady ? `${counts.reportCount.toLocaleString()} neighbour reports across ${complaints.length.toLocaleString()} complaints, from local complaint data.` : "Loading local complaint data…"}</p>
        </Reveal>
      </section>

      <section id="neighbourhood" className="neighbourhood-section landing-wrap" aria-labelledby="neighbourhood-heading">
        <Reveal className="neighbourhood-intro">
          <p className="section-label">Neighbourhood insights <span aria-hidden="true" /></p>
          <h2 id="neighbourhood-heading">Your mohalla,<br />at a glance</h2>
          <p>A live view of reports, verification, and the concerns neighbours are following together.</p>
          <p className="map-locality"><MapPin size={15} aria-hidden="true" />{topLocality}</p>
          <Link className="neighbourhood-link" href="/app">See neighbourhood reports <ArrowRight size={16} aria-hidden="true" /></Link>
        </Reveal>
        <Reveal className="neighbourhood-map-wrap" delay={0.08}><MapPreview complaints={dataError ? [] : complaints} /></Reveal>
        <Reveal className="insights-panel" delay={0.16}>
          <div className="insights-heading"><span>This view</span><span>{dataError ? "Unavailable" : dataReady ? "Local data" : "Loading"}</span></div>
          <div className="insight-row"><AudioLines size={21} strokeWidth={1.5} aria-hidden="true" /><div><strong><AnimatedValue value={shownTotal} /></strong><span>Neighbour reports</span></div><Sparkline values={counts.categoryCounts.map((item) => item.count)} /></div>
          <div className="insight-row"><Check size={21} strokeWidth={1.5} aria-hidden="true" /><div><strong><AnimatedValue value={shownVerified} /></strong><span>Verified by neighbours</span></div><Sparkline values={[counts.open, counts.awaiting, counts.verified]} /></div>
          <div className="insight-row"><Flag size={21} strokeWidth={1.5} aria-hidden="true" /><div><strong><AnimatedValue value={shownOpen} /></strong><span>Open and in progress</span></div><Sparkline values={[counts.verified, counts.open, counts.awaiting]} /></div>
          <div className="insight-row insight-row-last"><ShieldCheck size={21} strokeWidth={1.5} aria-hidden="true" /><div><strong><AnimatedValue value={shownAwaiting} /></strong><span>Awaiting verification</span></div><Sparkline values={[counts.open, counts.awaiting, counts.verified]} /></div>
          {dataError && <p className="insights-error" role="status">Could not read local reports.</p>}
        </Reveal>
      </section>

      <section id="about" className="about-strip" aria-labelledby="about-heading">
        <Reveal className="about-inner">
          <span className="about-mark"><ShieldCheck size={23} aria-hidden="true" /></span>
          <div><p className="section-label">About Mohalla Mic</p><h2 id="about-heading">A voice-first neighbourhood network for clearer, safer, better streets.</h2><p>Speech recognition support varies by browser and device. You can always type, and nothing is saved until you confirm. Audio is never stored.</p></div>
          <Link href="/app/report" className="about-cta">Make a report <ArrowDownRight size={17} aria-hidden="true" /></Link>
        </Reveal>
      </section>
    </main>

    <footer className="landing-footer">
      <div className="footer-main">
        <Link href="/" className="landing-brand footer-brand" aria-label="Mohalla Mic home"><span className="brand-bars" aria-hidden="true"><i /><i /><i /><i /></span><span>Mohalla Mic</span></Link>
        <p>A voice-first neighbourhood network<br />for cleaner, safer, better streets.</p>
        <nav aria-label="Footer navigation"><Link href="#about">About</Link><Link href="#how-it-works">How it works</Link><Link href="#neighbourhood">Neighbourhood</Link></nav>
        <nav aria-label="Reporting navigation"><Link href="/app/report">Report</Link><Link href="/brief">Weekly brief</Link><Link href="/app">Help &amp; reports</Link></nav>
        <svg className="footer-homes" viewBox="0 0 290 100" aria-hidden="true"><path d="M6 98V50l24-18 25 18v48M45 52h40v46M78 98V40l28-22 34 24v56M123 98V59l22-16 23 16v39M155 98V32h50v66m-39-66V18h22v14M197 98V55l25-20 28 20v43M235 98V69l22-15 24 15v29M15 64h11v16H15zm51 4h11v14H66zm48-25h12v16h-12zm52 23h11v16h-11zm31-20h12v14h-12zm38 29h11v13h-11zm36-4h11v14h-11z" /></svg>
      </div>
      <div className="footer-bottom"><span>Made for neighbours, with care.</span><a href="#landing-title">Back to top <ChevronRight size={14} className="footer-up" aria-hidden="true" /></a></div>
    </footer>
  </div>;
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const points = values.map((value, index) => `${index * 24},${25 - (value / max) * 20}`).join(" ");
  return <svg className="insight-sparkline" viewBox="0 0 48 28" aria-hidden="true"><polyline points={points} /></svg>;
}
