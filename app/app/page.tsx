import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui";
import { LanguageSelector } from "@/components/layout/language-selector";
import { ComplaintDashboard } from "@/components/complaints/ComplaintDashboard";

export default function DashboardPage() {
  return <div className="overview-page">
    <header className="overview-heading">
      <p className="page-kicker">Your neighbourhood, heard</p>
      <h1 className="page-title">Small signals.<br />Stronger streets.</h1>
      <p className="page-lede">A calm, community-led way to bring local issues into focus and follow them through together.</p>
    </header>
    <Card as="section" className="hero-card overview-hero" aria-labelledby="report-invite-title">
      <div className="overview-hero-copy">
        <span className="page-kicker">One clear next step</span>
        <h2 id="report-invite-title">Notice something that needs care?</h2>
        <p>Share what you see in your own words. Your neighbours can help build a clearer picture.</p>
        <Link href="/app/report" className="ui-button ui-button-primary"><span>Start a report</span><ArrowUpRight size={18} aria-hidden="true" /></Link>
      </div>
      <div className="overview-promise"><ShieldCheck size={19} aria-hidden="true" /><span>You review before anything is saved</span></div>
    </Card>
    <Card as="section" className="overview-language" aria-labelledby="language-heading">
      <div><p className="page-kicker">Speak naturally</p><h2 id="language-heading">Your language</h2><p className="quiet-note">Choose the language that feels most natural.</p></div>
      <LanguageSelector />
    </Card>
    <ComplaintDashboard />
  </div>;
}
