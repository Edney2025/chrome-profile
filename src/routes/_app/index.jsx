import { createFileRoute } from "@tanstack/react-router";
import DashboardWorkspace from "@/components/DashboardWorkspace";
import { DASHBOARD_VIEWS } from "@/lib/nav";

const VALID_VIEWS = new Set(DASHBOARD_VIEWS.map((item) => item.id));

export const Route = createFileRoute("/_app/")({
  validateSearch: (search) => {
    const out = {};
    if (typeof search?.view === "string" && VALID_VIEWS.has(search.view)) {
      out.view = search.view;
    }
    if (typeof search?.q === "string" && search.q.length > 0) {
      out.q = search.q;
    }
    return out;
  },
  component: DashboardRoutePage,
});

function DashboardRoutePage() {
  const search = Route.useSearch();
  const view = search.view || "dashboard";
  const q = search.q || "";
  const navigate = Route.useNavigate();

  const handleNavigateView = (nextView) => {
    const valid = VALID_VIEWS.has(nextView) ? nextView : "dashboard";
    navigate({
      to: "/",
      search: {
        ...(valid !== "dashboard" ? { view: valid } : {}),
        ...(q ? { q } : {}),
      },
    });
  };

  const handleSearchChange = (nextQuery) => {
    navigate({
      to: "/",
      search: {
        ...(view !== "dashboard" ? { view } : {}),
        ...(nextQuery ? { q: nextQuery } : {}),
      },
      replace: true,
    });
  };

  return (
    <DashboardWorkspace
      activeView={view}
      searchQuery={q}
      onSearchChange={handleSearchChange}
      onNavigateView={handleNavigateView}
    />
  );
}