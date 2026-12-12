"use client";
import { Sheet } from "./Sheet";
import { num, signed } from "./ro";
import type { MemberData } from "./FanApp";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="font-display text-[14px] font-bold uppercase tracking-wide text-accent">{title}</h3>
      <div className="mt-1.5 flex flex-col gap-1.5 text-[15px] leading-snug text-foreground">{children}</div>
    </section>
  );
}

/** The one place with the rules in words. Every number comes from data the app already has. */
export function HowItWorks({ data, open, onClose }: { data: MemberData; open: boolean; onClose: () => void }) {
  const { room, tier, rewards } = data;
  const bonus = room.rules.find((r) => r.action === "clip_bonus")?.points ?? 0;
  const stages = room.releaseStages;
  const stageText = stages.map((s) => `ziua ${s}`).join(" și ");
  const months = tier.months === 1 ? "lună" : `${tier.months} luni`;
  const roomMonth = rewards.rewards.find((r) => r.kind === "room_month");

  return (
    <Sheet open={open} onClose={onClose} title="Cum funcționează">
      <div className="flex flex-col gap-6">
        <Block title="Dacă urmărești">
          <p>Vezi postările publice ale artistului și datele de drop. E gratis.</p>
        </Block>

        <Block title="Membru">
          <p><b className="font-display">{num(tier.priceLei)} lei</b> pe {months}.</p>
          <ul className="ml-5 list-disc space-y-0.5 marker:text-pink">
            <li>chat</li>
            <li>postări și mesaje vocale de la artist</li>
            <li>sondaje</li>
            <li>Q&amp;A</li>
            <li>pre-sale la bilete</li>
            <li>„Acces în avans”</li>
            <li>giveaway-uri</li>
          </ul>
        </Block>

        <Block title="Clipuri">
          <p>Clip Studio e singura sursă de puncte. Sub {num(room.clipMinViews)} de vizualizări un clip nu aduce nimic.</p>
          <ol className="ml-5 list-decimal space-y-0.5 marker:text-accent">
            <li>alegi un moment din material</li>
            <li>îl faci al tău: text și versuri</li>
            <li>descarci clipul vertical</li>
            <li>îl postezi cu codul tău personal în descriere</li>
            <li>lipești linkul</li>
          </ol>
          <p className="text-dim">Vizualizările se citesc din contul conectat.</p>
          <p>La {num(room.clipMinViews)}: bonus de <b className="font-display">{signed(bonus)}</b> puncte, plus puncte din vizualizări:</p>
          <div className="mt-1 divide-y divide-line rounded-xl border border-line bg-black">
            {room.bands.map((b) => (
              <div key={b.from_views} className="flex items-center justify-between px-3.5 py-2.5 text-[14px]">
                <span className="text-dim">{num(b.from_views)} – {b.to_views === null ? "+" : num(b.to_views)}</span>
                <span className="font-display text-[14px] font-bold">{num(b.points_per_1000)} pct / 1.000</span>
              </div>
            ))}
          </div>
          {stages.length > 0 && (
            <p className="text-dim">
              Punctele se confirmă în {stages.length === 1 ? "o tranșă" : `${stages.length} tranșe`}: {stageText}. Până atunci sunt în așteptare.
            </p>
          )}
          {data.artist.pool && (
            <p className="text-dim">
              Fiecare campanie are un pool de puncte ({num(data.artist.pool.budget_points)} pentru {data.artist.pool.name}). Punctele din clipuri vin din pool; când se apropie de final, campania nu mai primește clipuri noi.
            </p>
          )}
          <p className="text-dim">Punctele nu se cumpără, nu se trimit și nu se scot în bani.</p>
        </Block>

        <Block title="Recompense">
          <p>Le iei cu puncte.{roomMonth ? <> „{roomMonth.title}” ({num(roomMonth.cost_points)} puncte) te face membru pentru o lună.</> : null}</p>
        </Block>

        <Block title="Bilete">
          <p>Un cod de bilet adaugă o ștampilă în colecția ta.</p>
        </Block>
      </div>
    </Sheet>
  );
}
