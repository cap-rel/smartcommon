// Page of the browser tests: /?case=client or /?case=server.
import { createRoot } from "react-dom/client";

import { ClientList, ServerList } from "./pages";

const which = new URLSearchParams(window.location.search).get("case");
createRoot(document.getElementById("root")).render(which === "server" ? <ServerList /> : <ClientList />);
