import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight } from "next/font/google";

const head = Inter_Tight({ subsets: ["latin", "latin-ext"], style: ["normal", "italic"], variable: "--font-head", display: "swap" });
const body = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-body", display: "swap" });

export const fanMetadata: Metadata = {
  title: "Nova",
  description: "Camera artistului tău: puncte, clipuri, acces real.",
};

export const fanViewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#000000" };

/** Font + Romanian language + the fan app's root class. Shared by the lobby (/) and the rooms (/[slug]). */
export function FanShell({ children }: { children: ReactNode }) {
  return (
    <div lang="ro" className={`${head.variable} ${body.variable} fan-root flex min-h-dvh flex-1 flex-col`}>
      {children}
    </div>
  );
}
