import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createBrowserRouter } from "react-router";
import { WorldPicker } from "./pages/WorldPicker.js";
import { WorldLayout } from "./pages/WorldLayout.js";
import { WorldHome } from "./pages/WorldHome.js";
import { EntryList } from "./pages/EntryList.js";
import { EntryPage } from "./pages/EntryPage.js";
import { EntryEdit } from "./pages/EntryEdit.js";
import { History } from "./pages/History.js";
import { Calendars } from "./pages/Calendars.js";
import { Library } from "./pages/Library.js";
import { Compare } from "./pages/Compare.js";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, retry: false, refetchOnWindowFocus: false } },
});

const router = createBrowserRouter([
  { path: "/", element: <WorldPicker /> },
  {
    path: "/w/:world",
    element: <WorldLayout />,
    children: [
      { index: true, element: <WorldHome /> },
      { path: "list", element: <EntryList /> },
      { path: "new", element: <EntryEdit /> },
      { path: "e/:id", element: <EntryPage /> },
      { path: "e/:id/edit", element: <EntryEdit /> },
      { path: "e/:id/history", element: <History /> },
      { path: "calendars", element: <Calendars /> },
      { path: "library", element: <Library /> },
      { path: "compare", element: <Compare /> },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
