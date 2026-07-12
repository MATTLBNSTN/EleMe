// AgentProcess — server component rendering the agent's research narrative,
// objectives with expertise bars, log timeline, and resource pool.
// Shown on the product page in a collapsible <details> section.

import { marked } from "marked";
import type {
  AgentRunRow,
  AgentLogRow,
  AgentObjectiveRow,
  AgentResourceRow,
} from "@/lib/agent/db";

interface Props {
  run: AgentRunRow;
  logs: AgentLogRow[];
  objectives: AgentObjectiveRow[];
  resources: AgentResourceRow[];
}

/** Convert BlockAGI's [^1^] footnote syntax to standard [^1] for marked. */
function normalizeFootnotes(markdown: string): string {
  return markdown.replace(/\[\^(\d+)\^\]/g, "[^$1]");
}

/** Basic sanitization: strip script/iframe/object/embed tags and on* attributes. */
function sanitizeHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[\s\S]*?<\/embed>/gi, "")
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son\w+\s*=\s*'[^']*'/gi, "")
    .replace(/\son\w+\s*=\s*[^\s>]+/gi, "");
}

function renderMarkdown(markdown: string): string {
  const normalized = normalizeFootnotes(markdown);
  const html = marked.parse(normalized, { async: false }) as string;
  return sanitizeHtml(html);
}

function formatTime(ts: string): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return ts;
  }
}

function expertiseColor(expertise: number): string {
  if (expertise >= 0.7) return "bg-primary";
  if (expertise >= 0.4) return "bg-tertiary";
  return "bg-secondary";
}

export default function AgentProcess({ run, logs, objectives, resources }: Props) {
  const narrativeHtml = run.narrative_markdown
    ? renderMarkdown(run.narrative_markdown)
    : "";

  const userObjectives = objectives.filter((o) => o.is_user_objective === 1);
  const generatedObjectives = objectives.filter((o) => o.is_user_objective === 0);
  const visitedResources = resources.filter((r) => r.visited === 1);
  const unvisitedResources = resources.filter((r) => r.visited === 0);

  return (
    <details className="mt-3xl bg-surface-container-lowest rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.03)] overflow-hidden group">
      <summary className="cursor-pointer list-none w-full px-xl py-xl flex items-center justify-between hover:bg-surface-container-low transition-colors [&::-webkit-details-marker]:hidden">
        <div className="flex items-center gap-md">
          <span className="material-symbols-outlined text-primary text-icon-lg icon-fill">smart_toy</span>
          <div>
            <h3 className="font-headline-md text-headline-md text-on-surface">Research Process</h3>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-xs">
              {run.iteration_count} rounds · {resources.length} sources found · {visitedResources.length} visited · {logs.length} log entries
            </p>
          </div>
        </div>
        <span className="material-symbols-outlined text-icon-md text-on-surface-variant transition-transform group-open:rotate-180" aria-hidden="true">expand_more</span>
      </summary>

      <div className="px-xl pb-xl space-y-2xl border-t border-outline-variant">
        {/* 1. Research Narrative */}
        {narrativeHtml && (
          <div className="pt-xl">
            <div className="flex items-center gap-sm mb-lg">
              <span className="material-symbols-outlined text-primary text-icon-md">article</span>
              <h4 className="font-label-lg text-label-lg text-on-surface uppercase tracking-wider">Research Narrative</h4>
            </div>
            <div
              className="agent-prose font-body-md text-body-md text-on-surface-variant max-w-none prose-headings:text-on-surface prose-headings:font-headline-md prose-a:text-primary prose-li:my-xs"
              dangerouslySetInnerHTML={{ __html: narrativeHtml }}
            />
          </div>
        )}

        {/* 2. Objectives & Expertise */}
        {objectives.length > 0 && (
          <div className="pt-xl">
            <div className="flex items-center gap-sm mb-lg">
              <span className="material-symbols-outlined text-primary text-icon-md">flag</span>
              <h4 className="font-label-lg text-label-lg text-on-surface uppercase tracking-wider">Objectives & Expertise</h4>
            </div>
            <div className="space-y-md">
              {userObjectives.map((obj) => (
                <div key={obj.id}>
                  <div className="flex items-center justify-between mb-xs">
                    <span className="font-body-sm text-body-sm text-on-surface">{obj.topic}</span>
                    <span className="font-label-sm text-label-sm text-on-surface-variant tabular-nums">
                      {Math.round(obj.expertise * 100)}%
                    </span>
                  </div>
                  <div className="h-2 bg-surface-container-high rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${expertiseColor(obj.expertise)}`}
                      style={{ width: `${Math.max(2, obj.expertise * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
              {generatedObjectives.length > 0 && (
                <div className="pt-md">
                  <p className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-sm">Agent-Generated Sub-Objectives</p>
                  <div className="space-y-md">
                    {generatedObjectives.map((obj) => (
                      <div key={obj.id}>
                        <div className="flex items-center justify-between mb-xs">
                          <span className="font-body-sm text-body-sm text-on-surface-variant">{obj.topic}</span>
                          <span className="font-label-sm text-label-sm text-on-surface-variant tabular-nums">
                            {Math.round(obj.expertise * 100)}%
                          </span>
                        </div>
                        <div className="h-2 bg-surface-container-high rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${expertiseColor(obj.expertise)}`}
                            style={{ width: `${Math.max(2, obj.expertise * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. Agent Timeline */}
        {logs.length > 0 && (
          <div className="pt-xl">
            <div className="flex items-center gap-sm mb-lg">
              <span className="material-symbols-outlined text-primary text-icon-md">timeline</span>
              <h4 className="font-label-lg text-label-lg text-on-surface uppercase tracking-wider">Agent Timeline</h4>
            </div>
            <div className="max-h-96 overflow-y-auto space-y-xs bg-surface-container-low rounded-2xl p-md">
              {logs.map((log) => (
                <div key={log.id} className="flex items-start gap-sm font-body-sm text-body-sm">
                  <span className="font-label-sm text-label-sm text-on-surface-variant tabular-nums whitespace-nowrap pt-xs">
                    {formatTime(log.timestamp)}
                  </span>
                  <span className="inline-flex items-center justify-center bg-primary-container text-on-primary-container rounded-full px-xs py-xs font-label-sm text-label-sm whitespace-nowrap">
                    R{log.round}
                  </span>
                  <span className="text-on-surface-variant break-words">{log.message}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. Resource Pool */}
        {resources.length > 0 && (
          <div className="pt-xl pb-md">
            <div className="flex items-center gap-sm mb-lg">
              <span className="material-symbols-outlined text-primary text-icon-md">link</span>
              <h4 className="font-label-lg text-label-lg text-on-surface uppercase tracking-wider">Resource Pool</h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-sm">
              {visitedResources.map((r) => (
                <a
                  key={r.id}
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-xs p-sm bg-surface-container-low rounded-xl hover:bg-surface-container-high transition-colors"
                >
                  <span className="material-symbols-outlined text-primary text-icon-sm icon-fill">check_circle</span>
                  <span className="font-body-sm text-body-sm text-primary truncate flex-1">
                    {r.description || r.url}
                  </span>
                </a>
              ))}
              {unvisitedResources.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-xs p-sm bg-surface-container-low rounded-xl opacity-60"
                >
                  <span className="material-symbols-outlined text-on-surface-variant text-icon-sm">schedule</span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant truncate flex-1">
                    {r.description || r.url}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
