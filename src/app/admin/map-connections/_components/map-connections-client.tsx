"use client";

import { TrashIcon } from "lucide-react";
import { toast } from "sonner";

import { SHOP_CONNECTION_KIND_COPY } from "~/lib/constants/shop-connections";
import { api } from "~/trpc/react";
import { Badge } from "~/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { SingleActionDialog } from "~/app/admin/_components/single-action-dialog";

import { ConnectionDialog } from "./connection-dialog";
import { PlaceDialog } from "./place-dialog";

export function MapConnectionsClient() {
  const apiUtils = api.useUtils();
  const connectionsQuery = api.mapConnection.listConnections.useQuery();
  const placesQuery = api.mapConnection.listPlaces.useQuery();
  const shopsQuery = api.shop.getOptions.useQuery();

  const connections = connectionsQuery.data ?? [];
  const places = placesQuery.data ?? [];
  const shops = shopsQuery.data ?? [];

  const refresh = () => void apiUtils.mapConnection.invalidate();

  const deleteConnection = api.mapConnection.deleteConnection.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const deletePlace = api.mapConnection.deletePlace.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Tabs defaultValue="connections" className="py-4">
      <TabsList>
        <TabsTrigger value="connections">
          Connections ({connections.length})
        </TabsTrigger>
        <TabsTrigger value="places">Places ({places.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="connections" className="space-y-3">
        <div className="flex justify-end">
          <ConnectionDialog shops={shops} places={places} />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>From</TableHead>
              <TableHead>Kind</TableHead>
              <TableHead>To</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="w-48" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {connections.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  {connectionsQuery.isLoading
                    ? "Loading..."
                    : "No connections yet."}
                </TableCell>
              </TableRow>
            )}
            {connections.map((connection) => (
              <TableRow key={connection.id}>
                <TableCell className="font-medium">
                  {connection.fromShop.name}
                </TableCell>
                <TableCell>
                  {SHOP_CONNECTION_KIND_COPY[connection.kind].forward}
                </TableCell>
                <TableCell>
                  {connection.toShop?.name ?? connection.toPlace?.name}
                  {connection.toPlace && (
                    <Badge variant="outline" className="ml-2">
                      Place
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground max-w-xs truncate">
                  {connection.note}
                </TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <ConnectionDialog
                      connection={connection}
                      shops={shops}
                      places={places}
                    />
                    <SingleActionDialog
                      onSubmit={() =>
                        deleteConnection.mutate({ id: connection.id })
                      }
                      color="red"
                      actionText="Delete"
                      title="Delete this connection?"
                      description="It will disappear from the Artisan Map. This action cannot be undone."
                      icon={TrashIcon}
                      isLoading={deleteConnection.isPending}
                    />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TabsContent>

      <TabsContent value="places" className="space-y-3">
        <div className="flex justify-end">
          <PlaceDialog />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Address</TableHead>
              <TableHead>Opening soon</TableHead>
              <TableHead>Connections</TableHead>
              <TableHead className="w-48" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {places.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  {placesQuery.isLoading ? "Loading..." : "No places yet."}
                </TableCell>
              </TableRow>
            )}
            {places.map((place) => {
              const count = place._count.connections;
              const address = [place.street, place.city, place.state, place.zip]
                .filter(Boolean)
                .join(", ");
              return (
                <TableRow key={place.id}>
                  <TableCell className="font-medium">{place.name}</TableCell>
                  <TableCell>
                    {address || (
                      <span className="text-muted-foreground">None</span>
                    )}
                    {place.latitude === null && address && (
                      <Badge variant="outline" className="ml-2">
                        Not located
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{place.upcoming ? "Yes" : "No"}</TableCell>
                  <TableCell className="tabular-nums">{count}</TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <PlaceDialog place={place} />
                      <SingleActionDialog
                        onSubmit={() => deletePlace.mutate({ id: place.id })}
                        color="red"
                        actionText="Delete"
                        title={`Delete "${place.name}"?`}
                        description={`${
                          count === 0
                            ? "No connections use it."
                            : count === 1
                              ? "1 connection will be deleted with it."
                              : `${count} connections will be deleted with it.`
                        } This action cannot be undone.`}
                        icon={TrashIcon}
                        isLoading={deletePlace.isPending}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TabsContent>
    </Tabs>
  );
}
