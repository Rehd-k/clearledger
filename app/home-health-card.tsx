import { io } from "next/cache";

import { checkDatabaseHealth } from "@/app/actions/health";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export async function HomeHealthCard() {
  await io();
  const health = await checkDatabaseHealth();

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Database health check</CardTitle>
          <CardDescription>
            Server Action `checkDatabaseHealth` runs `SELECT 1` through Prisma.
          </CardDescription>
        </div>
        <Badge variant={health.ok ? "default" : "destructive"}>
          {health.ok ? "Connected" : "Error"}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>
          <span className="text-muted-foreground">Status:</span> {health.database}
        </p>
        <p>
          <span className="text-muted-foreground">Latency:</span> {health.latencyMs} ms
        </p>
        <p className="break-words text-muted-foreground">{health.message}</p>
      </CardContent>
    </Card>
  );
}
