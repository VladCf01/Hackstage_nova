import { FanShell, fanMetadata, fanViewport } from "@/components/fan/shell";

export const metadata = fanMetadata;
export const viewport = fanViewport;

export default function FanLayout({ children }: LayoutProps<"/[slug]">) {
  return <FanShell>{children}</FanShell>;
}
