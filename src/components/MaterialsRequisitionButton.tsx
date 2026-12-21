import { useState } from "react";
import { Package } from "lucide-react";
import { apiFetch } from "../lib/apiClient";

/**
 * Opens the marketing-materials requisition portal in Agency Care as this agency account.
 *
 * It asks the server for a one-time sign-in ticket (valid for about a minute, usable once) and sends the
 * browser to the address the server built, which carries the ticket in the part of the URL that is never sent
 * to a server. Nothing about the ticket is kept here. If single sign-on is not switched on, or the account is
 * not linked to an agency, the server says so and this shows its words.
 */
export default function MaterialsRequisitionButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const open = async () => {
    setBusy(true);
    setError("");
    try {
      const out = await apiFetch<{ redirectUrl: string }>("/api/sso/agency-care/ticket", { method: "POST" });
      window.location.assign(out.redirectUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the requisition portal");
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={open}
        disabled={busy}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#c9a84c]/10 text-[#c9a84c] border border-[#c9a84c]/30 rounded-xl font-bold text-xs hover:bg-[#c9a84c] hover:text-slate-950 transition-all shadow-xs disabled:opacity-60"
        title="Request marketing materials"
      >
        <Package size={14} />
        <span>{busy ? "Opening…" : "Marketing Materials"}</span>
      </button>
      {error && (
        <div role="alert" className="absolute right-0 top-full mt-1 z-50 w-64 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs p-2 shadow-sm">
          {error}
        </div>
      )}
    </div>
  );
}
