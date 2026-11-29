import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { VoiceReportIntegration } from "@/components/complaints/VoiceReportIntegration";

export default function ReportPage() {
  return <div className="report-page">
    <Link href="/app" className="report-back-link"><ArrowLeft size={16} aria-hidden="true" />Back to overview</Link>
    <header className="report-heading">
      <p className="page-kicker">A neighbourly first step</p>
      <h1 className="page-title">Start with what<br />you noticed.</h1>
      <p className="page-lede">Speak or type a neighbourhood concern, review the factual summary, and confirm before it is saved. Audio is never stored.</p>
    </header>
    <div className="report-flow"><VoiceReportIntegration /></div>
  </div>;
}
