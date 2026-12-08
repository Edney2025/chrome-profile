import { createFileRoute } from "@tanstack/react-router";
import { buildInstaller, INSTALLER_FILENAME } from "@/lib/installer.server";

export const Route = createFileRoute("/api/public-routes/instalador")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const { bat, stats } = buildInstaller();

        if (url.searchParams.has("diagnostico")) {
          return Response.json(stats, { headers: { "cache-control": "no-store" } });
        }

        return new Response(bat, {
          headers: {
            "content-type": "application/octet-stream",
            "content-disposition": `attachment; filename="${INSTALLER_FILENAME}"`,
            "cache-control": "no-store",
          },
        });
      },
    },
  },
});