import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { FanApp } from "@/components/fan/FanApp";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

export default async function ArtistRoom({ params }: PageProps<"/[slug]">) {
  const { slug } = await params;
  const db = await getDb();
  const artist = await db.one<{ name: string; room_open: boolean }>("select name, room_open from artists where slug=$1", [slug]);
  if (!artist) notFound();
  if (!artist.room_open) {
    return (
      <main className="mx-auto flex w-full max-w-[430px] flex-1 flex-col justify-center px-6">
        <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-pink">În curând</p>
        <p className="mt-3 font-display text-[28px] font-extrabold uppercase leading-tight">Camera lui {artist.name} se deschide în curând</p>
        <p className="mt-3 text-[16px] text-dim">Până atunci, intră într-o cameră deschisă.</p>
        <Link href="/" className="-ml-2 mt-6 flex min-h-11 w-fit items-center gap-1.5 px-2 text-[14px] font-semibold text-accent hover:text-foreground">
          <ArrowLeft size={16} /> Toate camerele
        </Link>
      </main>
    );
  }
  return <FanApp slug={slug} />;
}
