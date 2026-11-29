import type { Metadata } from "next";
import { Fraunces, IBM_Plex_Mono, Manrope, Noto_Sans_Devanagari, Noto_Sans_Kannada, Space_Grotesk } from "next/font/google";
import { PreferencesProvider } from "@/components/layout/preferences-provider";
import "./globals.css";

const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], display: "swap" });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], display: "swap" });
const devanagari = Noto_Sans_Devanagari({ variable: "--font-devanagari", subsets: ["devanagari"], display: "swap" });
const kannada = Noto_Sans_Kannada({ variable: "--font-kannada", subsets: ["kannada"], display: "swap" });
const space = Space_Grotesk({ variable: "--font-space", subsets: ["latin"], display: "swap" });
const plex = IBM_Plex_Mono({ variable: "--font-plex", subsets: ["latin"], weight: ["400", "500", "600"], display: "swap" });

export const metadata: Metadata = {
  title: "Mohalla Mic | Neighbourhood, heard.",
  description: "A clear, community-led way to report neighbourhood issues.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en" className={`${fraunces.variable} ${manrope.variable} ${devanagari.variable} ${kannada.variable} ${space.variable} ${plex.variable}`} suppressHydrationWarning>
    <body><PreferencesProvider>{children}</PreferencesProvider></body>
  </html>;
}
