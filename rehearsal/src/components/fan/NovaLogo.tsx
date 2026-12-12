"use client";
import { useId } from "react";

/** The Nova wordmark: italic Inter Tight, white fading to pink from the "v", with a four-point star. */
export function NovaLogo({ size = 22 }: { size?: number }) {
  const id = useId();
  const star = Math.round(size * 0.5);
  return (
    <span className="inline-flex items-start leading-none" aria-label="Nova">
      <span
        aria-hidden
        className="font-display font-extrabold italic"
        style={{
          fontSize: size,
          letterSpacing: "-0.04em",
          paddingRight: "0.08em",
          backgroundImage: "linear-gradient(90deg, #fff 0%, #fff 35%, #ff9fd0 75%)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
        }}
      >
        Nova
      </span>
      <svg aria-hidden width={star} height={star} viewBox="0 0 24 24" style={{ marginLeft: 1 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffd1ea" />
            <stop offset="1" stopColor="#fb94db" />
          </linearGradient>
        </defs>
        <path fill={`url(#${id})`} d="M12 0C12.8 6.4 17.6 11.2 24 12C17.6 12.8 12.8 17.6 12 24C11.2 17.6 6.4 12.8 0 12C6.4 11.2 11.2 6.4 12 0Z" />
      </svg>
    </span>
  );
}
