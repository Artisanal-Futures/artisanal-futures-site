import { TrailHeader } from "../_components/trail-header";
import { MapConnectionsClient } from "./_components/map-connections-client";

export default function AdminMapConnectionsPage() {
  return (
    <>
      <TrailHeader breadcrumbs={[{ label: "Map connections" }]} />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Map connections</h1>
            <p>
              Record how shops are tied to each other and to places like co-ops
              and markets. They show on the Artisan Map as solid links, ranked
              above the connections it infers from shared tags.
            </p>
          </div>
        </div>
        <MapConnectionsClient />
      </div>
    </>
  );
}

export const metadata = {
  title: "Map connections",
};
