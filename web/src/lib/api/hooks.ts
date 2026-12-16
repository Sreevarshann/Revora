"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery as useTanstackQuery,
  useQueryClient,
  type DefaultError,
  type QueryKey,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query";

import { useHydrated } from "@/lib/ui/useHydrated";

import { apiGet, apiGetText, apiPost } from "./client";
import type * as T from "./types";

/* Every query passes React Query's AbortSignal, so stale requests are cancelled. */

/**
 * useQuery that renders the server's view first. The server never has query data, so it renders
 * every query as loading. The client's cache is shared across the page, and parts of the page
 * hydrate at different times: the shell hydrates first, while a Suspense-streamed page body
 * hydrates later. By then a query the shell started (who am I, readiness) can already hold data,
 * and rendering it during hydration mismatches the server HTML. So while a component hydrates it
 * sees the loading state, and it renders the cached data straight afterwards. Client-side
 * navigation is not hydration and shows cached data at once.
 */
function useQuery<TQueryFnData = unknown, TError = DefaultError, TData = TQueryFnData, TQueryKey extends QueryKey = QueryKey>(
  options: UseQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): UseQueryResult<TData, TError> {
  const result = useTanstackQuery(options);
  const hydrated = useHydrated();
  if (hydrated || result.status === "pending") return result;
  // Exactly what the server rendered: an enabled query is loading, a disabled one is idle.
  const fetching = options.enabled !== false;
  return {
    ...result,
    data: undefined,
    error: null,
    status: "pending",
    isPending: true,
    isLoading: fetching,
    isFetching: fetching,
    fetchStatus: fetching ? "fetching" : "idle",
    isSuccess: false,
    isError: false,
    isLoadingError: false,
    isRefetchError: false,
    isPlaceholderData: false,
  } as UseQueryResult<TData, TError>;
}

export const useSystemInfo = () =>
  useQuery({ queryKey: ["system", "info"], queryFn: ({ signal }) => apiGet<T.SystemInfo>("api/v1/system/info", { signal }) });

export const useReadiness = () =>
  useQuery({
    queryKey: ["system", "ready"],
    queryFn: ({ signal }) => apiGet<T.Readiness>("health/ready", { signal }),
    retry: false,
  });

export const useContract = () =>
  useQuery({ queryKey: ["system", "contract"], queryFn: ({ signal }) => apiGet<T.ContractReport>("api/v1/system/contract", { signal }), retry: false });

export const useOntology = () =>
  useQuery({ queryKey: ["ontology"], queryFn: ({ signal }) => apiGet<T.OntologyOut>("api/v1/ontology", { signal }) });

export const useShacl = () =>
  useQuery({
    queryKey: ["ontology", "shacl"],
    queryFn: ({ signal }) => apiGet<T.ShaclReport>("api/v1/ontology/shacl", { signal }),
    retry: false,
  });

export const useBridge = () =>
  useQuery({ queryKey: ["ontology", "bridge"], queryFn: ({ signal }) => apiGet<T.Bridge>("api/v1/ontology/bridge", { signal }) });

export const useRelationshipTypes = () =>
  useQuery({
    queryKey: ["ontology", "relationships"],
    queryFn: ({ signal }) => apiGet<T.RelationshipTypes>("api/v1/ontology/relationships", { signal }),
    retry: false,
  });

export const useGraph = (limit = 200) =>
  useQuery({
    queryKey: ["graph", limit],
    queryFn: ({ signal }) => apiGet<T.GraphOut>("api/v1/graph", { query: { limit }, signal }),
    retry: false,
  });

export const useEntitySearch = (q: string, className?: string) =>
  useQuery({
    queryKey: ["graph", "search", q, className],
    queryFn: ({ signal }) =>
      apiGet<T.NodeOut[]>("api/v1/graph/entities", { query: { q, class_name: className, limit: 12 }, signal }),
    enabled: q.trim().length > 0,
    placeholderData: keepPreviousData,
    retry: false,
  });

export const useEntity = (id: string | null) =>
  useQuery({
    queryKey: ["graph", "entity", id],
    queryFn: ({ signal }) => apiGet<T.EntityDetail>(`api/v1/graph/entities/${encodeURIComponent(id ?? "")}`, { signal }),
    enabled: Boolean(id),
    retry: false,
  });

export const fetchNeighborhood = (id: string, depth: number, signal?: AbortSignal) =>
  apiGet<T.GraphOut>(`api/v1/graph/neighborhood/${encodeURIComponent(id)}`, { query: { depth }, signal });

export const fetchPath = (from: string, to: string, signal?: AbortSignal) =>
  apiGet<T.PathOut>("api/v1/graph/path", { query: { from, to }, signal });

export const useIncidentSummary = () =>
  useQuery({
    queryKey: ["incidents", "summary"],
    queryFn: ({ signal }) => apiGet<T.IncidentSummary>("api/v1/incidents/summary", { signal }),
    retry: false,
  });

export const useWhoAmI = () =>
  useQuery({ queryKey: ["system", "whoami"], queryFn: ({ signal }) => apiGet<T.WhoAmI>("api/v1/system/whoami", { signal }), retry: false });

export const useNativeSummary = (enabled: boolean) =>
  useQuery({
    queryKey: ["incidents", "summary", "native"],
    queryFn: ({ signal }) => apiGet<T.NativeMetrics>("api/v1/incidents/summary/native", { signal }),
    retry: false,
    enabled,
  });

export const useIncidents = (enabled = true) =>
  useQuery({ queryKey: ["incidents"], queryFn: ({ signal }) => apiGet<T.IncidentList>("api/v1/incidents", { signal }), retry: false, enabled });

export const useModelLibrary = () =>
  useQuery({ queryKey: ["semantic", "models"], queryFn: ({ signal }) => apiGet<T.ModelLibrary>("api/v1/semantic/models", { signal }) });

export const useModel = (id: string | null) =>
  useQuery({
    queryKey: ["semantic", "model", id],
    queryFn: ({ signal }) => apiGet<T.ModelDetail>(`api/v1/semantic/models/${id}`, { signal }),
    enabled: Boolean(id),
  });

export const useRoundTrip = () =>
  useQuery({ queryKey: ["semantic", "roundtrip"], queryFn: ({ signal }) => apiGet<T.RoundTrip>("api/v1/semantic/roundtrip", { signal }) });

export const useSemanticViews = () =>
  useQuery({
    queryKey: ["semantic", "views"],
    queryFn: ({ signal }) => apiGet<T.SemanticViews>("api/v1/semantic/views", { signal }),
    retry: false,
  });

export const useSemanticView = (schema: string | null, name: string | null) =>
  useQuery({
    queryKey: ["semantic", "view", schema, name],
    queryFn: ({ signal }) => apiGet<T.SemanticViewDetail>(`api/v1/semantic/views/${schema}/${name}`, { signal }),
    enabled: Boolean(schema && name),
    retry: false,
  });

export const useCompare = () =>
  useMutation({ mutationFn: (body: T.CompareRequest) => apiPost<T.CompareOut>("api/v1/semantic/compare", body) });

export const useValidate = () =>
  useMutation({ mutationFn: (yaml: string) => apiPost<T.Validation>("api/v1/semantic/validate", { yaml }) });

type InsightKind = "incident" | "application" | "department";
const INSIGHT_PATH: Record<InsightKind, (id: string) => string> = {
  incident: (id) => `api/v1/intelligence/incidents/${encodeURIComponent(id)}/impact`,
  application: (id) => `api/v1/intelligence/applications/${encodeURIComponent(id)}/health`,
  department: (id) => `api/v1/intelligence/departments/${encodeURIComponent(id)}/exposure`,
};

export function insightKind(className: string): InsightKind | null {
  return className === "Incident" ? "incident" : className === "Application" ? "application" : className === "Department" ? "department" : null;
}

export const useInsight = <R,>(kind: InsightKind | null, id: string | null) =>
  useQuery({
    queryKey: ["insight", kind, id],
    queryFn: ({ signal }) => apiGet<R>(INSIGHT_PATH[kind as InsightKind](id as string), { signal }),
    enabled: Boolean(kind && id),
    retry: false,
  });

/** Proposed versions of one library model (immutable, validated, never applied). */
export const useProposals = (model: string | null) =>
  useQuery({
    queryKey: ["semantic", "proposals", model],
    queryFn: ({ signal }) => apiGet<T.ProposalHistory>("api/v1/semantic/proposals", { query: { model: model ?? "" }, signal }),
    enabled: Boolean(model),
    retry: false,
  });

export const useProposalDiff = (id: string | null) =>
  useQuery({
    queryKey: ["semantic", "proposal-diff", id],
    queryFn: ({ signal }) => apiGet<T.ProposalDiff>(`api/v1/semantic/proposals/${encodeURIComponent(id ?? "")}/diff`, { signal }),
    enabled: Boolean(id),
    retry: false,
  });

export const useCreateProposal = () =>
  useMutation({ mutationFn: (body: T.ProposalRequest) => apiPost<T.Proposal>("api/v1/semantic/proposals", body) });

export const useReviews = (proposalId: string | null) =>
  useQuery({
    queryKey: ["semantic", "proposals", proposalId, "reviews"],
    queryFn: ({ signal }) => apiGet<T.ReviewHistory>(`api/v1/semantic/proposals/${encodeURIComponent(proposalId!)}/reviews`, { signal }),
    enabled: proposalId !== null,
  });

export const useReviewProposal = (proposalId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: T.ReviewRequest) => apiPost<T.Review>(`api/v1/semantic/proposals/${encodeURIComponent(proposalId)}/reviews`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["semantic", "proposals", proposalId, "reviews"] }),
  });
};

/** The signed-in user's display preferences (stored per user under row-level security). */
export const usePreferences = (enabled: boolean) =>
  useQuery({
    queryKey: ["me", "preferences"],
    queryFn: ({ signal }) => apiGet<T.Preferences>("api/v1/me/preferences", { signal }),
    enabled,
    retry: false,
  });

export const useSavePreferences = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: T.Preferences) => apiPost<T.Preferences>("api/v1/me/preferences", body),
    onSuccess: (saved) => qc.setQueryData(["me", "preferences"], saved),
  });
};

/** Facts the ontology rules infer (inverse relationships, superclass memberships), each with its proof. */
export const useInferences = (opts: { entity?: string | null; includeTypes?: boolean; limit?: number } = {}) =>
  useQuery({
    queryKey: ["ontology", "inferences", opts.entity ?? null, opts.includeTypes ?? true, opts.limit ?? 500],
    queryFn: ({ signal }) =>
      apiGet<T.Inferences>("api/v1/ontology/inferences", {
        query: { ...(opts.entity ? { entity: opts.entity } : {}), include_types: opts.includeTypes ?? true, limit: opts.limit ?? 500 },
        signal,
      }),
    retry: false,
  });

/** The RDF triples about one entity: the same RDF view SHACL validates. */
export const useTriples = (entity: string | null) =>
  useQuery({
    queryKey: ["ontology", "triples", entity],
    queryFn: ({ signal }) => apiGet<T.EntityTriples>("api/v1/ontology/triples", { query: { entity: entity ?? "" }, signal }),
    enabled: Boolean(entity),
    placeholderData: keepPreviousData,
    retry: false,
  });

/** Ontology source files served by the API: the OWL ontology, the SHACL shapes, the R2RML mapping. */
export const useSource = (file: "turtle" | "shapes" | "mappings") =>
  useQuery({ queryKey: ["ontology", "source", file], queryFn: ({ signal }) => apiGetText(`api/v1/ontology/${file}`, { signal }), staleTime: Infinity });

export const useShaclScenarios = () =>
  useQuery({ queryKey: ["ontology", "shacl", "scenarios"], queryFn: ({ signal }) => apiGet<T.ShaclScenario[]>("api/v1/ontology/shacl/scenarios", { signal }) });

/** Runs one fixed SHACL Lab scenario on an in-memory copy of the live graph. Writes nothing. */
export const useShaclExperiment = () =>
  useMutation({ mutationFn: (scenario: string) => apiPost<T.ShaclExperiment>("api/v1/ontology/shacl/experiment", { scenario }) });

/** Row-level data-quality checks on the live tables (ids present, unique, referential). */
export const useDataQuality = () =>
  useQuery({ queryKey: ["data", "quality"], queryFn: ({ signal }) => apiGet<T.DataQuality>("api/v1/data/quality", { signal }), retry: false });

/** Whether an AI provider is configured. Revora reports this honestly; none is enabled by default. */
export const useAiStatus = () =>
  useQuery({ queryKey: ["ai", "status"], queryFn: ({ signal }) => apiGet<T.AiStatus>("api/v1/ai/status", { signal }), retry: false });
