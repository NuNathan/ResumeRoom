import { CURRENCY, PACKS } from "@/convex/packs";

/** "$5 CAD" */
export const money = (cents: number) =>
  `${new Intl.NumberFormat("en-CA", { style: "currency", currency: CURRENCY.toUpperCase(), currencyDisplay: "narrowSymbol", minimumFractionDigits: 0 }).format(cents / 100)} ${CURRENCY.toUpperCase()}`;

/** The free tier and every pack, as the home and pricing pages show them. */
export function PackTable({ className = "" }: { className?: string }) {
  return (
    <table className={`w-full text-left ${className}`}>
      <caption className="sr-only">Packs of AI applications, each paid once</caption>
      <thead>
        <tr className="border-b-2 border-ink text-sm text-ink-2">
          <th scope="col" className="pb-2 font-medium">Pack</th>
          <th scope="col" className="pb-2 font-medium">AI applications</th>
          <th scope="col" className="pb-2 text-right font-medium">Price, once</th>
        </tr>
      </thead>
      <tbody>
        <tr className="border-b border-rule">
          <th scope="row" className="py-4 font-semibold">Free</th>
          <td className="py-4 text-ink-2">0</td>
          <td className="tnum py-4 text-right font-semibold">$0</td>
        </tr>
        {PACKS.map((p) => (
          <tr key={p.key} className="border-b border-rule">
            <th scope="row" className="py-4 font-semibold">{p.name}</th>
            <td className="py-4 text-ink-2">{p.credits}</td>
            <td className="tnum py-4 text-right font-semibold">{money(p.priceCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
