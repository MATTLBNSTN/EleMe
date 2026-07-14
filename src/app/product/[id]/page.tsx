import { notFound } from "next/navigation";
import { getProductDetails } from "@/lib/products";
import type { ProductReport } from "@/lib/types";
import ProductDetails from "@/components/ProductDetails";
import TopNav from "@/components/TopNav";
import AgentProcess from "@/components/AgentProcess";
import ProductPageV8 from "@/components/product-v8/ProductPageV8";
import {
  getAgentRunByProductId,
  getAgentLogs,
  getAgentObjectives,
  getAgentResources,
} from "@/lib/agent/db";
import { getV8Document, getMatchScore } from "@/lib/product-v8";
import { getUserRecs } from "@/lib/agent/userRecs";
import { getProfile } from "@/lib/users";
import { parseProfile, isEmptyProfile } from "@/lib/agent/matchScore";
import { getSession } from "@/lib/session";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = Number(id);
  if (!Number.isInteger(productId) || productId <= 0) notFound();

  const data = getProductDetails(productId);
  if (!data) notFound();

  // v8 path: if a v8 document exists for this product, render the Swiss-
  // Minimalism page from it. Otherwise fall back to the legacy v1 page so
  // older products keep rendering unchanged.
  const v8Doc = getV8Document(productId);
  const agentRun = getAgentRunByProductId(productId);

  if (v8Doc) {
    const session = await getSession();
    const userId = session?.userId ?? null;
    const matchScore = getMatchScore(productId, userId);

    // Personalized recommendations: if the user is logged in with a profile,
    // check the per-user cache (populated by /api/recommendations/[productId]).
    // A cache miss returns null here and the client island fetches + swaps.
    let personalizedRecs = null;
    let hasProfile = false;
    if (userId) {
      const profileRow = getProfile(userId);
      hasProfile = !!profileRow && !isEmptyProfile(parseProfile(profileRow));
      if (hasProfile) {
        const cached = getUserRecs(productId, userId);
        if (cached?.status === "done") personalizedRecs = cached.recs;
      }
    }
    return (
      <>
        <TopNav />
        <ProductPageV8
          product={data.product}
          doc={v8Doc}
          matchScore={matchScore}
          personalizedRecs={personalizedRecs}
          hasProfile={hasProfile}
        />
        {agentRun && (
          <div className="max-w-container-max mx-auto px-md md:px-gutter pb-gutter">
            <AgentProcess
              run={agentRun}
              logs={getAgentLogs(agentRun.id)}
              objectives={getAgentObjectives(agentRun.id)}
              resources={getAgentResources(agentRun.id)}
            />
          </div>
        )}
      </>
    );
  }

  // Legacy v1 path (Material-3 ProductDetails).
  let report: ProductReport | null = null;
  if (data.product.report_json) {
    try {
      report = JSON.parse(data.product.report_json) as ProductReport;
    } catch {
      report = null;
    }
  }

  return (
    <>
      <TopNav />
      <ProductDetails data={data} report={report} />
      {agentRun && (
        <div className="max-w-container-max mx-auto px-md md:px-gutter pb-gutter">
          <AgentProcess
            run={agentRun}
            logs={getAgentLogs(agentRun.id)}
            objectives={getAgentObjectives(agentRun.id)}
            resources={getAgentResources(agentRun.id)}
          />
        </div>
      )}
    </>
  );
}
