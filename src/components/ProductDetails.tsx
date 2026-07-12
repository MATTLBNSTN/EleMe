import type { ProductDetails as ProductDetailsData } from "@/lib/products";
import type { ProductReport } from "@/lib/types";
import ProductImage from "@/components/ProductImage";

interface Props {
  data: ProductDetailsData;
  report: ProductReport | null;
}

function csv(s: string | null): string[] {
  if (!s) return [];
  return s.split("|").map((x) => x.trim()).filter(Boolean);
}

export default function ProductDetails({ data, report }: Props) {
  const { product, ingredients, social, pricing, sources } = data;
  const claims = csv(product.short_description);
  const praiseThemes = csv(product.praise_themes);
  const complaintThemes = csv(product.complaint_themes);
  const gaps = csv(product.confidence_gaps);

  const notable = ingredients.filter((i) => i.is_notable);
  const positives = notable.filter((i) => i.role === "active");
  const risks = notable.filter(
    (i) => i.role === "irritant" || i.role === "comedogenic",
  );

  const spotlight = social[0];
  const verdict = product.verdict ?? report?.verdict;
  const flags = report?.ingredients;
  const ethicalBadges = [
    { on: flags?.cruelty_free === true, icon: "cruelty_free", label: "Cruelty-Free" },
    { on: flags?.vegan === true, icon: "forest", label: "Vegan" },
    {
      on: flags?.contains_fragrance === false,
      icon: "air_freshener",
      label: "Fragrance-Free",
    },
  ].filter((b) => b.on);

  return (
    <main id="main" className="max-w-container-max mx-auto px-md md:px-gutter py-2xl pb-gutter">
      <div className="mb-3xl">
        <span className="font-label-md text-label-md text-primary uppercase tracking-widest">
          {product.category ?? "Product"}
        </span>
        <h1 className="font-display-lg text-display-lg text-on-surface mt-sm">
          {[product.brand, product.product_name].filter(Boolean).join(" — ") || product.slug}
        </h1>
        {(product.variant || product.size) && (
          <p className="font-body-lg text-body-lg text-on-surface-variant mt-xs">
            {[product.variant, product.size].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-xl">
        {/* 1. Product Details Card */}
        <div className="bg-surface-container-lowest rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col">
          <div className="relative">
            <ProductImage
              src={product.image_url}
              alt={[product.brand, product.product_name].filter(Boolean).join(" — ") || "Product"}
            />
            <div className="absolute top-md right-md bg-surface/90 backdrop-blur-md px-md py-xs rounded-full flex items-center gap-xs shadow-sm">
              <span className="material-symbols-outlined text-primary text-icon-xs icon-fill">verified</span>
              <span className="font-label-sm text-label-sm text-on-surface tracking-wide uppercase">Verified</span>
            </div>
          </div>
          <div className="p-xl flex flex-col flex-grow items-center text-center">
            <h2 className="font-headline-md text-headline-md text-on-surface mb-md">
              {product.product_name ?? "Product"}
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant mb-xl flex-grow px-2">
              {verdict ?? product.long_description ?? ""}
            </p>
            {claims.length > 0 && (
              <ul className="space-y-md mb-xl flex flex-col items-center">
                {claims.slice(0, 4).map((c, i) => (
                  <li key={i} className="flex items-center gap-sm font-body-sm text-body-sm text-on-surface bg-surface-container-low px-md py-xs rounded-full">
                    <span className="material-symbols-outlined text-primary text-icon-sm">check_circle</span> {c}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* 2. Formula Breakdown */}
        <div className="bg-surface-container-lowest rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.03)] p-xl flex flex-col">
          <div className="flex items-center justify-center gap-sm mb-lg pb-md border-b border-surface-variant">
            <span className="material-symbols-outlined text-primary text-icon-md">science</span>
            <h3 className="font-headline-md text-headline-md text-on-surface">Formula Breakdown</h3>
          </div>
          {notable.length === 0 ? (
            <p className="font-body-sm text-body-sm text-on-surface-variant text-center py-xl">
              No notable ingredients flagged.
            </p>
          ) : (
            <div className="space-y-xl flex-grow mt-sm">
              {notable.slice(0, 5).map((i) => {
                const isRisk = i.role === "irritant" || i.role === "comedogenic";
                return (
                  <div key={i.id} className="flex flex-col items-center text-center gap-sm">
                    <div className={`${isRisk ? "bg-secondary-container text-on-secondary-container" : "bg-primary-container text-on-primary-container"} rounded-full p-sm shadow-sm`}>
                       <span className="material-symbols-outlined text-icon-sm">{isRisk ? "warning" : "water_drop"}</span>
                    </div>
                    <div>
                      <h4 className="font-label-md text-label-md text-on-surface mb-xs">{i.display_name}</h4>
                      <p className="font-body-sm text-body-sm text-on-surface-variant max-w-[250px] mx-auto">
                        {i.info_text ?? i.description ?? `${i.role}`}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <details className="flex mt-xl pt-md border-t border-surface-variant group">
            <summary className="cursor-pointer list-none w-full text-primary bg-primary/10 rounded-full py-md px-lg font-label-md text-label-md uppercase tracking-wider hover:bg-primary/20 transition-colors flex items-center justify-center gap-sm [&::-webkit-details-marker]:hidden">
              <span className="material-symbols-outlined text-icon-sm transition-transform group-open:rotate-180" aria-hidden="true">expand_more</span>
              Full INCI List ({ingredients.length})
            </summary>
            <ol className="mt-md flex flex-col gap-xs max-h-64 overflow-y-auto pr-sm">
              {ingredients.map((i, idx) => (
                <li key={i.id} className="flex items-baseline gap-sm font-body-sm text-body-sm text-on-surface-variant">
                  <span className="text-on-surface-variant font-label-sm tabular-nums">{idx + 1}.</span>
                  <span className="text-on-surface">{i.display_name}</span>
                  {i.is_notable && (
                    <span className="material-symbols-outlined text-primary text-icon-xs ml-xs" aria-hidden="true" style={{ fontVariationSettings: "'FILL' 1" }}>star</span>
                  )}
                </li>
              ))}
            </ol>
          </details>
        </div>

        {/* 3. Ingredient Highlights (Positive vs Risk) */}
        <div className="space-y-lg flex flex-col justify-center">
          {positives[0] ? (
            <HighlightCard kind="positive" name={positives[0].display_name ?? ""} text={positives[0].info_text ?? "Active ingredient."} />
          ) : (
            <HighlightCard kind="positive" name="No actives flagged" text="No notable active ingredients were identified in the research." />
          )}
          {risks[0] ? (
            <HighlightCard kind="risk" name={risks[0].display_name ?? ""} text={risks[0].info_text ?? `${risks[0].role}.`} />
          ) : (
            <HighlightCard kind="risk" name="No major risks" text="No common irritants or comedogenic ingredients were flagged." />
          )}
        </div>

        {/* 4. Pricing */}
        <div className="bg-surface-container-lowest rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.03)] p-xl md:col-span-2 lg:col-span-2">
          <div className="flex items-center justify-between mb-xl">
            <h3 className="font-headline-md text-headline-md text-on-surface">Pricing</h3>
          </div>
          {pricing.length === 0 ? (
            <p className="font-body-sm text-body-sm text-on-surface-variant">No pricing data collected.</p>
          ) : (
            <>
              {/* Mobile: stacked cards */}
              <ul className="sm:hidden flex flex-col gap-md">
                {pricing.map((p) => (
                  <li key={p.id} className="bg-surface-container-low rounded-2xl p-md flex flex-col gap-xs">
                    <div className="flex items-center justify-between gap-sm">
                      {p.url ? (
                        <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:opacity-80 font-label-md text-label-md">{p.retailer}</a>
                      ) : (
                        <span className="font-label-md text-label-md text-on-surface">{p.retailer}</span>
                      )}
                      <span className="font-headline-md text-headline-md text-on-surface">
                        {p.price != null ? `${p.currency} ${p.price.toFixed(2)}` : "—"}
                      </span>
                    </div>
                    <dl className="grid grid-cols-2 gap-xs font-body-sm text-body-sm">
                      <div><dt className="text-on-surface-variant">Size</dt><dd className="text-on-surface">{p.size ?? "—"}</dd></div>
                      <div><dt className="text-on-surface-variant">Per ml</dt><dd className="text-on-surface">{p.price_per_ml != null ? p.price_per_ml.toFixed(2) : "—"}</dd></div>
                      <div><dt className="text-on-surface-variant">Stock</dt><dd className="text-on-surface">{p.in_stock == null ? "—" : p.in_stock ? "In stock" : "Out"}</dd></div>
                      <div><dt className="text-on-surface-variant">Checked</dt><dd className="text-on-surface">{p.checked?.slice(0, 10) ?? "—"}</dd></div>
                    </dl>
                  </li>
                ))}
              </ul>
              {/* sm+: table */}
              <div className="hidden sm:block overflow-x-auto relative after:absolute after:top-0 after:right-0 after:h-full after:w-8 after:bg-gradient-to-l after:from-surface-container-lowest after:to-transparent after:pointer-events-none">
                <table className="w-full text-left font-body-sm text-body-sm">
                  <caption className="visually-hidden">Pricing by retailer</caption>
                  <thead>
                    <tr className="text-on-surface-variant border-b border-surface-variant">
                      <th scope="col" className="py-xs pr-md">Retailer</th>
                      <th scope="col" className="py-xs pr-md">Size</th>
                      <th scope="col" className="py-xs pr-md">Price</th>
                      <th scope="col" className="py-xs pr-md">Per ml</th>
                      <th scope="col" className="py-xs pr-md">Stock</th>
                      <th scope="col" className="py-xs">Checked</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pricing.map((p) => (
                      <tr key={p.id} className="border-b border-outline-variant">
                        <td className="py-xs pr-md">
                          {p.url ? (
                            <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:opacity-80">{p.retailer}</a>
                          ) : p.retailer}
                        </td>
                        <td className="py-xs pr-md text-on-surface-variant">{p.size ?? "—"}</td>
                        <td className="py-xs pr-md">
                          {p.price != null ? `${p.currency} ${p.price.toFixed(2)}` : "—"}
                        </td>
                        <td className="py-xs pr-md text-on-surface-variant">
                          {p.price_per_ml != null ? `${p.price_per_ml.toFixed(2)}` : "—"}
                        </td>
                        <td className="py-xs pr-md">
                          {p.in_stock == null ? "—" : p.in_stock ? "In stock" : "Out"}
                        </td>
                        <td className="py-xs text-on-surface-variant">{p.checked?.slice(0, 10) ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* 5. Social Sentiment */}
        <div className="bg-surface-container-lowest rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.03)] p-xl flex flex-col items-center text-center">
          <div className="flex flex-col items-center gap-md mb-md">
            <span className="material-symbols-outlined text-primary text-icon-lg">forum</span>
            <h3 className="font-headline-md text-headline-md text-on-surface">Social Sentiment</h3>
          </div>
          <p className="font-body-sm text-body-sm text-on-surface-variant mb-xl max-w-[400px]">
            {product.sentiment_consensus ?? "No sentiment summary available."}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-lg w-full bg-surface-container-low rounded-2xl p-lg">
            <div>
              <h4 className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider mb-md border-b border-surface-variant pb-2 inline-block">Consensus Pros</h4>
              <ul className="space-y-md">
                {praiseThemes.length ? praiseThemes.map((t, i) => (
                  <li key={i} className="font-body-sm text-body-sm text-on-surface-variant flex items-center justify-center gap-xs">
                    <span className="material-symbols-outlined text-primary text-icon-sm">add_circle</span> {t}
                  </li>
                )) : <li className="font-body-sm text-on-surface-variant">—</li>}
              </ul>
            </div>
            <div>
              <h4 className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider mb-md border-b border-surface-variant pb-2 inline-block">Consensus Cons</h4>
              <ul className="space-y-md">
                {complaintThemes.length ? complaintThemes.map((t, i) => (
                  <li key={i} className="font-body-sm text-body-sm text-on-surface-variant flex items-center justify-center gap-xs">
                    <span className="material-symbols-outlined text-secondary text-icon-sm">remove_circle</span> {t}
                  </li>
                )) : <li className="font-body-sm text-on-surface-variant">—</li>}
              </ul>
            </div>
          </div>
        </div>

        {/* 6. Review Spotlight */}
        {spotlight && (
          <div className="bg-primary-container text-on-primary-container rounded-3xl p-xl relative overflow-hidden flex flex-col justify-center text-center items-center shadow-[0_8px_32px_rgba(0,0,0,0.03)] min-h-[300px]">
            <div className="absolute top-0 right-0 w-64 h-64 bg-white/40 rounded-full blur-3xl -mr-20 -mt-20"></div>
            <p className="font-headline-md text-headline-md font-medium mb-xl relative z-10 max-w-[500px]">
              &ldquo;{spotlight.text}&rdquo;
            </p>
            <div className="flex flex-col items-center gap-md mt-auto relative z-10">
              <div className="w-14 h-14 bg-white rounded-full flex items-center justify-center font-bold text-primary shadow-sm text-lg">
                {(spotlight.user_id ?? "?").slice(0, 2).toUpperCase()}
              </div>
              <div>
                <h4 className="font-label-md text-label-md text-lg">{spotlight.user_id ?? "Anonymous"}</h4>
                <span className="font-label-sm text-label-sm opacity-70 flex items-center justify-center gap-1 mt-1 uppercase tracking-widest">
                  <span className="material-symbols-outlined text-icon-xs icon-fill">verified</span> {spotlight.source ?? "review"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 7. Sustainability & Ethics */}
        {ethicalBadges.length > 0 && (
          <div className="bg-surface-container-lowest rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.03)] p-xl flex flex-col justify-center items-center md:col-span-2 lg:col-span-3">
            <div className="text-center mb-xl">
              <h3 className="font-headline-md text-headline-md text-on-surface mb-sm">Ethical Profile</h3>
              <p className="font-body-sm text-body-sm text-on-surface-variant max-w-[36rem] mx-auto">
                Flags reported from the brand page or retailer listings.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-xl md:gap-3xl">
              {ethicalBadges.map((b) => (
                <div key={b.label} className="flex flex-col items-center gap-sm group">
                  <div className="w-20 h-20 rounded-full bg-surface-container-low flex items-center justify-center group-hover:bg-primary/10 transition-colors duration-300">
                    <span className="material-symbols-outlined text-primary text-icon-lg">{b.icon}</span>
                  </div>
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-widest">{b.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 8. Verdict + Confidence */}
        {verdict && (
          <div className="bg-surface-container-low rounded-3xl p-xl md:col-span-2 lg:col-span-3">
            <h3 className="font-headline-md text-headline-md text-on-surface mb-md">Verdict</h3>
            <p className="font-body-md text-body-md text-on-surface-variant mb-lg">{verdict}</p>
            {gaps.length > 0 && (
              <div>
                <h4 className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-sm">Confidence ({product.confidence_overall ?? "—"})</h4>
                <ul className="space-y-xs">
                  {gaps.map((g, i) => (
                    <li key={i} className="font-body-sm text-body-sm text-on-surface-variant flex items-start gap-xs">
                      <span className="material-symbols-outlined text-on-surface-variant text-icon-xs">info</span> {g}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* 9. Sources */}
        {sources.length > 0 && (
          <div className="bg-surface-container-lowest rounded-3xl p-xl md:col-span-2 lg:col-span-3">
            <h3 className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-md">Sources</h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-sm">
              {sources.filter((s) => s.url).map((s) => (
                <li key={s.id}>
                  <a href={s.url as string} target="_blank" rel="noopener noreferrer" className="font-body-sm text-body-sm text-primary hover:opacity-80 break-all">
                    {s.title || s.url}
                  </a>
                  <span className="font-label-sm text-label-sm text-on-surface-variant ml-xs">· {s.kind}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </main>
  );
}

function HighlightCard({
  kind,
  name,
  text,
}: {
  kind: "positive" | "risk";
  name: string;
  text: string;
}) {
  const positive = kind === "positive";
  return (
    <div className="bg-surface-container-lowest rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.03)] p-lg flex flex-col items-center text-center relative overflow-hidden">
      <div className={`absolute top-0 left-0 w-full h-2 ${positive ? "bg-primary" : "bg-secondary"}`}></div>
      <div className={`${positive ? "bg-primary-container" : "bg-secondary-container"} rounded-full p-md mb-md mt-sm`}>
        <span className={`material-symbols-outlined ${positive ? "text-primary" : "text-secondary"} text-icon-lg icon-fill`}>
          {positive ? "eco" : "dangerous"}
        </span>
      </div>
      <div className="mb-sm">
        <h4 className="font-label-md text-label-md text-on-surface text-lg">{name}</h4>
        <span className={`${positive ? "bg-primary/10 text-primary" : "bg-secondary/10 text-secondary"} font-label-sm text-[11px] px-3 py-1 rounded-full uppercase tracking-wider`}>
          {positive ? "Beneficial" : "High Risk"}
        </span>
      </div>
      <p className="font-body-sm text-body-sm text-on-surface-variant">{text}</p>
    </div>
  );
}
