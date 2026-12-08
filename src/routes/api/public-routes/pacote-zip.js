import { createFileRoute } from "@tanstack/react-router";
import { buildProjectZip, ZIP_FILENAME } from "@/lib/zip.server";

export const Route = createFileRoute("/api/public-routes/pacote-zip")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const { zipBytes, stats } = buildProjectZip();

        if (url.searchParams.has("diagnostico")) {
          return Response.json(stats, { headers: { "cache-control": "no-store" } });
        }

        return new Response(zipBytes, {
          headers: {
            "content-type": "application/zip",
            "content-disposition": `attachment; filename="${ZIP_FILENAME}"`,
            "cache-control": "no-store",
          },
        });
      },
    },
  },
});
