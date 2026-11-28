import { Suspense } from "react";
import { ComplaintDetailRoute } from "@/components/complaints/ComplaintDetail";

export default function ComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p className="complaint-message" role="status">Loading report…</p>}><ComplaintDetailRoute params={params} /></Suspense>;
}
