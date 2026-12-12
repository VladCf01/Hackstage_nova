import { Lobby } from "@/components/fan/Lobby";
import { FanShell, fanMetadata, fanViewport } from "@/components/fan/shell";

export const metadata = fanMetadata;
export const viewport = fanViewport;

export default function Home() {
  return (
    <FanShell>
      <Lobby />
    </FanShell>
  );
}
