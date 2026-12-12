"use client";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/** App-wide motion settings: honours the device's "reduce motion" switch everywhere. */
export function Providers({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
