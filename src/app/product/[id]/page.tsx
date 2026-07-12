import { notFound } from "next/navigation";
import { getProductDetails } from "@/lib/products";
import type { ProductReport } from "@/lib/types";
import ProductDetails from "@/components/ProductDetails";
import TopNav from "@/components/TopNav";
import AgentProcess from "@/components/AgentProcess";
import {
  getAgentRunByProductId,
  getAgentLogs,
  getAgentObjectives,
  getAgentResources,
} from "@/lib/agent/db";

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

  let report: ProductReport | null = null;
  if (data.product.report_json) {
    try {
      report = JSON.parse(data.product.report_json) as ProductReport;
    } catch {
      report = null;
    }
  }

  const agentRun = getAgentRunByProductId(productId);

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
