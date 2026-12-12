import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-sm p-8 flex flex-col gap-3 text-sm">
      <h1 className="text-lg font-semibold">Superurzi rehearsal</h1>
      <Link className="text-accent underline" href="/">/ (lobby)</Link>
      <Link className="text-accent underline" href="/antonia">/antonia (fan app)</Link>
      <Link className="text-accent underline" href="/staff">/staff</Link>
      <Link className="text-accent underline" href="/label">/label (Global: material pentru clipperi)</Link>
      <Link className="text-accent underline" href="/dev/captions">/dev/captions</Link>
      <Link className="text-accent underline" href="/try">/try</Link>
    </main>
  );
}
