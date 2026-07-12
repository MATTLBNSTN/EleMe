// ResourcePool — in-memory tracker of URLs found and visited during a research
// run. Ports blockagi/resource_pool.py. Tools add URLs to the pool; the Plan
// step sees unvisited URLs and prioritizes visiting them over new searches.

import type { Resource } from "@/lib/agent/schema";

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    // Canonicalize: lowercase host, strip default port, strip trailing slash
    // on pathname (but keep "/" for root).
    let path = u.pathname;
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
  } catch {
    return url.trim();
  }
}

export class ResourcePool {
  private resources: Map<string, Resource> = new Map();

  find(url: string): Resource | undefined {
    return this.resources.get(normalizeUrl(url));
  }

  add(
    url: string,
    description: string | null = null,
    visited = false,
    content: string | null = null,
  ): void {
    const norm = normalizeUrl(url);
    if (this.resources.has(norm)) return;
    this.resources.set(norm, {
      url: norm,
      description,
      visited,
      content,
    });
  }

  visit(url: string, content = ""): void {
    const norm = normalizeUrl(url);
    const r = this.resources.get(norm);
    if (r) {
      r.visited = true;
      r.content = content;
    }
  }

  getAll(): Resource[] {
    return Array.from(this.resources.values());
  }

  getUnvisited(): Resource[] {
    return this.getAll().filter((r) => !r.visited);
  }
}
