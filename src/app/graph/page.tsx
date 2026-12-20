import { ClusterGraphLazy } from "@/components/graph/cluster-graph-lazy";
import { getDb } from "@/server/db";
import { listDismissedIntros, listRelationships } from "@/server/repositories/relationships";

export default function GraphPage() {
  const db = getDb();
  return <ClusterGraphLazy edges={listRelationships(db)} dismissed={listDismissedIntros(db)} />;
}
