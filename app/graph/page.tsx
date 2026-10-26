import { ClusterGraphLazy } from "@/components/cluster-graph-lazy";
import { getDb } from "@/lib/db";
import { listDismissedIntros, listRelationships } from "@/lib/relationships";

export default function GraphPage() {
  const db = getDb();
  return <ClusterGraphLazy edges={listRelationships(db)} dismissed={listDismissedIntros(db)} />;
}
