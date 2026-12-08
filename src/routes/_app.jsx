import { createFileRoute, Outlet } from "@tanstack/react-router";
import Sidebar from "@/components/Sidebar";
import MobileBar from "@/components/MobileBar";

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

function AppLayout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <MobileBar />
      <div className="flex">
        <Sidebar />
        <main className="min-w-0 flex-1 px-5 py-8 md:px-10 md:py-10 lg:px-14">
          <div className="mx-auto w-full max-w-5xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}