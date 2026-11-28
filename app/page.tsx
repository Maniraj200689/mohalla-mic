import { IBM_Plex_Mono, Space_Grotesk } from "next/font/google";
import { LandingPage } from "@/components/landing/LandingPage";

const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--landing-space", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--landing-mono", display: "swap" });

export default function HomePage() {
  return <div className={`${spaceGrotesk.variable} ${plexMono.variable} landing-fonts`}><LandingPage /></div>;
}
