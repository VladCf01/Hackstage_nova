import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { Unbounded } from "next/font/google";

const unbounded = Unbounded({ subsets: ["latin", "latin-ext"], variable: "--font-unbounded", display: "swap" });

export const fanMetadata: Metadata = {
  title: "Superurzi",
  description: "Camera artistului tău: puncte, clipuri, acces real.",
};

export const fanViewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0a0a0a" };

/** Font + Romanian language + the fan app's root class. Shared by the lobby (/) and the rooms (/[slug]). */
export function FanShell({ children }: { children: ReactNode }) {
  return (
    <div lang="ro" className={`${unbounded.variable} fan-root flex min-h-dvh flex-1 flex-col`}>
      {children}
    </div>
  );
}
