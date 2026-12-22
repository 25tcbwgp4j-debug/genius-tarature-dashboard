"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  searchCustomers,
  listCustomers,
  updateCustomer,
  deleteCustomer,
  markCustomerDoNotContact,
  getCustomerStats,
} from "@/lib/api";
import {
  Search,
  Loader2,
  Phone,
  Mail,
  MapPin,
  Pencil,
  Save,
  X,
  ChevronLeft,
  ChevronRight,
  Users,
  AlertCircle,
  Filter,
  Trash2,
  Sparkles,
  Ban,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { ParseCustomerModal } from "./ParseCustomerModal";
import { ReconcileModal } from "./ReconcileModal";
import { SimplyfattSyncModal } from "./SimplyfattSyncModal";
import { usePermessi } from "@/components/permessi";
import { GitMerge, RefreshCw } from "lucide-react";

export default function ClientiPage() {
  // riconciliazione e sync SimplyFatt sono del titolare (02/10/2026); eliminare un cliente era già solo admin
  const { admin } = usePermessi();
  const [query, setQuery] = useState("");
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"search" | "list">("list");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState<string>("all");
  const [stats, setStats] = useState<any>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editData, setEditData] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [parseOpen, setParseOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [sfSyncOpen, setSfSyncOpen] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("riconciliazione") === "1") {
        setReconcileOpen(true);
      }
    }
  }, []);

  // Carica lista paginata
  const loadList = async (p: number, f: string) => {
    setLoading(true);
    setError(null);
    try {
      const filterParam = f === "all" ? undefined : f;
      const data = await listCustomers(p, 30, filterParam);
      setCustomers(data.customers || []);
      setTotalPages(data.pages || 0);
      setTotal(data.total || 0);
      setMode("list");
    } catch (e) {
      // Il catch era vuoto. Al primo caricamento fallito la pagina diceva
      // "Nessun cliente trovato" (indistinguibile da un archivio vuoto); a
      // filtro cambiato restava in video la lista PRECEDENTE con total/
      // totalPages del filtro vecchio, spacciata per il risultato corrente.
      // Si azzera tutto e si dichiara l'errore. Audit 17/07.
      setCustomers([]);
      setTotalPages(0);
      setTotal(0);
      setMode("list");
      setError(e instanceof Error ? e.message : "Errore caricamento clienti");
    } finally {
      setLoading(false);
    }
  };

  // Carica la lista
  useEffect(() => {
    loadList(1, "all");
  }, []);
  // Stats non critiche e riservate al titolare (all'operatore il backend risponde 403: audit 02/10/2026)
  useEffect(() => {
    if (!admin) return;
    getCustomerStats().then(setStats).catch(() => setStats(null));
  }, [admin]);

  const handleSearch = async () => {
    if (query.length < 2) return;
    setLoading(true);
    setError(null);
    setMode("search");
    try {
      const data = await searchCustomers(query, 50);
      setCustomers(data.customers || []);
    } catch (e) {
      // Stessa guardia di loadList: senza svuotare, i risultati della ricerca
      // precedente restavano a schermo come se fossero quelli nuovi.
      setCustomers([]);
      setError(e instanceof Error ? e.message : "Errore ricerca clienti");
    } finally {
      setLoading(false);
    }
  };

  const handleFilter = (f: string) => {
    setFilter(f);
    setPage(1);
    loadList(1, f);
  };

  const handlePage = (p: number) => {
    setPage(p);
    loadList(p, filter);
  };

  const startEdit = (customer: any) => {
    setEditingId(customer.id);
    setEditData({ ...customer });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditData(null);
  };

  const saveEdit = async () => {
    if (!editingId || !editData) return;
    setSaving(true);
    try {
      await updateCustomer(editingId, editData);
      // Aggiorna nella lista locale
      setCustomers((prev) =>
        prev.map((c) => (c.id === editingId ? { ...c, ...editData } : c))
      );
      setEditingId(null);
      setEditData(null);
      toast.success("Cliente aggiornato");
    } catch {
      toast.error("Errore aggiornamento");
    }
    setSaving(false);
  };

  const clearSearch = () => {
    setQuery("");
    setMode("list");
    loadList(page, filter);
  };

  return (
    <div className="space-y-6">
      {/* 13/11/2026 (revisione iPhone): i pulsanti dell'intestazione vanno a capo invece di uscire dallo schermo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Clienti</h2>
        <div className="flex flex-wrap gap-2">
          {admin && <Button
            onClick={() => setReconcileOpen(true)}
            className="bg-amber-600 hover:bg-amber-700 text-white"
          >
            <GitMerge className="w-4 h-4 mr-2" />
            Riconciliazione clienti
          </Button>}
          <Button
            onClick={() => setParseOpen(true)}
            className="bg-purple-600 hover:bg-purple-700 text-white"
          >
            <Sparkles className="w-4 h-4 mr-2" />
            Incolla dati (AI)
          </Button>
          {admin && <Button
            onClick={() => setSfSyncOpen(true)}
            className="bg-teal-600 hover:bg-teal-700 text-white"
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            Sync SimplyFatt
          </Button>}
        </div>
      </div>
      <ParseCustomerModal
        open={parseOpen}
        onClose={() => setParseOpen(false)}
        onCreated={() => loadList(page, filter)}
        onUpdated={() => loadList(page, filter)}
      />
      <ReconcileModal
        open={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        onMerged={() => loadList(page, filter)}
      />
      <SimplyfattSyncModal
        open={sfSyncOpen}
        onClose={() => setSfSyncOpen(false)}
        onSynced={() => loadList(page, filter)}
      />

      {/* Banner errore: senza, una lista vuota per errore era identica a
          "nessun cliente". Audit 17/07. */}
      {error && (
        <Card className="p-4 border-red-300 bg-red-50">
          <div className="flex items-center gap-3 flex-wrap">
            <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
            <div className="flex-1 min-w-[200px]">
              <p className="font-semibold text-red-900">Clienti non caricati</p>
              <p className="text-sm text-red-800">
                {error} · L&apos;elenco qui sotto e&apos; vuoto per un errore, non perche&apos;
                non ci siano clienti.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => (mode === "search" ? handleSearch() : loadList(page, filter))}
              disabled={loading}
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              Riprova
            </Button>
          </div>
        </Card>
      )}

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <Users className="w-5 h-5 text-blue-600" />
              <div>
                <p className="text-2xl font-bold">{stats.totale}</p>
                <p className="text-sm text-gray-500">Totale clienti</p>
              </div>
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <Mail className="w-5 h-5 text-green-600" />
              <div>
                <p className="text-2xl font-bold">{stats.con_email}</p>
                <p className="text-sm text-gray-500">Con email</p>
              </div>
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-600" />
              <div>
                <p className="text-2xl font-bold">{stats.senza_email}</p>
                <p className="text-sm text-gray-500">Senza email</p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Ricerca */}
      <div className="flex gap-2 max-w-lg">
        <Input
          placeholder="Cerca per nome, P.IVA..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSearch()}
        />
        <Button onClick={handleSearch} disabled={loading}>
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
        </Button>
        {mode === "search" && (
          <Button variant="outline" onClick={clearSearch}>
            <X className="w-4 h-4" />
          </Button>
        )}
      </div>

      {/* Filtri */}
      {mode === "list" && (
        <div className="flex gap-2 items-center flex-wrap">
          <Filter className="w-4 h-4 text-gray-500" />
          {[
            { key: "all", label: "Tutti" },
            { key: "no_email", label: "Senza email" },
            { key: "no_phone", label: "Senza telefono" },
            { key: "incomplete", label: "Dati incompleti" },
          ].map((f) => (
            <Button
              key={f.key}
              variant={filter === f.key ? "default" : "outline"}
              size="sm"
              onClick={() => handleFilter(f.key)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      )}

      {/* Lista */}
      <Card>
        <div className="p-3 border-b flex justify-between items-center">
          <span className="text-sm text-gray-500">
            {/* Su errore non si dichiarano conteggi: sarebbero inventati. */}
            {error
              ? "Dati non disponibili"
              : mode === "search"
              ? `${customers.length} risultati per "${query}"`
              : `${total} clienti — Pagina ${page}/${totalPages}`}
          </span>
          {mode === "list" && totalPages > 1 && (
            <div className="flex gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => handlePage(page - 1)}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => handlePage(page + 1)}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>
        <div className="divide-y">
          {loading ? (
            <div className="p-8 text-center">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-gray-400" />
            </div>
          ) : error ? (
            <div className="p-8 text-center">
              <AlertCircle className="w-6 h-6 mx-auto text-red-400 mb-2" />
              <p className="text-red-600 font-medium">Impossibile caricare i clienti</p>
              <p className="text-sm text-gray-500 mt-1">Usa &quot;Riprova&quot; qui sopra.</p>
            </div>
          ) : customers.length === 0 ? (
            <p className="p-8 text-center text-gray-500">Nessun cliente trovato</p>
          ) : (
            customers.map((c) => (
              <div key={c.id} className="p-4">
                {editingId === c.id ? (
                  // Modalita modifica
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs text-gray-500">Ragione sociale</label>
                        <Input
                          value={editData?.company_name || ""}
                          onChange={(e) => setEditData({ ...editData, company_name: e.target.value })}
                          className="h-8 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">P.IVA</label>
                        <Input
                          value={editData?.vat_number || ""}
                          onChange={(e) => setEditData({ ...editData, vat_number: e.target.value })}
                          className="h-8 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Codice Fiscale</label>
                        <Input
                          value={editData?.tax_id || ""}
                          onChange={(e) => setEditData({ ...editData, tax_id: e.target.value })}
                          className="h-8 text-sm"
                          placeholder="Se diverso dalla P.IVA"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Codice SDI</label>
                        <Input
                          value={editData?.sdi_code || ""}
                          onChange={(e) => setEditData({ ...editData, sdi_code: e.target.value.toUpperCase() })}
                          className="h-8 text-sm font-mono"
                          placeholder="7 caratteri (es. WP7SE2Q)"
                          maxLength={7}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">PEC</label>
                        <Input
                          value={editData?.pec || ""}
                          onChange={(e) => setEditData({ ...editData, pec: e.target.value })}
                          className="h-8 text-sm"
                          placeholder="esempio@pec.it"
                          type="email"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Indirizzo</label>
                        <Input
                          value={editData?.address || ""}
                          onChange={(e) => setEditData({ ...editData, address: e.target.value })}
                          className="h-8 text-sm"
                        />
                      </div>
                      <div className="flex gap-2">
                        <div className="w-24">
                          <label className="text-xs text-gray-500">CAP</label>
                          <Input
                            value={editData?.zip_code || ""}
                            onChange={(e) => setEditData({ ...editData, zip_code: e.target.value })}
                            className="h-8 text-sm"
                          />
                        </div>
                        <div className="flex-1">
                          <label className="text-xs text-gray-500">Citta</label>
                          <Input
                            value={editData?.city || ""}
                            onChange={(e) => setEditData({ ...editData, city: e.target.value })}
                            className="h-8 text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Email</label>
                        <Input
                          value={editData?.email || ""}
                          onChange={(e) => setEditData({ ...editData, email: e.target.value })}
                          className="h-8 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Cellulare</label>
                        <Input
                          value={editData?.mobile || ""}
                          onChange={(e) => setEditData({ ...editData, mobile: e.target.value })}
                          className="h-8 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Telefono</label>
                        <Input
                          value={editData?.phone1 || ""}
                          onChange={(e) => setEditData({ ...editData, phone1: e.target.value })}
                          className="h-8 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">WhatsApp</label>
                        <Input
                          value={editData?.whatsapp_phone || ""}
                          onChange={(e) => setEditData({ ...editData, whatsapp_phone: e.target.value })}
                          className="h-8 text-sm"
                        />
                      </div>
                    </div>
                    {/* Scansione dei rapporti firmati (08/10/2026, migr. 107): email vuota = email del cliente */}
                    <div className="grid grid-cols-1 gap-2 rounded-md border border-fuchsia-200 bg-fuchsia-50/50 p-2 sm:grid-cols-2">
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-fuchsia-900 sm:col-span-2">
                        <input type="checkbox" className="size-4" checked={!!editData?.scansione_rapporti}
                          onChange={(e) => setEditData({ ...editData, scansione_rapporti: e.target.checked })} />
                        📄 Scansione rapporti richiesta (inviare i PDF firmati via email)
                      </label>
                      <div>
                        <label className="text-xs text-gray-500">Email per i PDF (vuota = email cliente)</label>
                        <Input value={editData?.scansione_rapporti_email || ""} className="h-8 text-sm"
                          onChange={(e) => setEditData({ ...editData, scansione_rapporti_email: e.target.value })} />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Nota</label>
                        <Input value={editData?.scansione_rapporti_note || ""} className="h-8 text-sm"
                          onChange={(e) => setEditData({ ...editData, scansione_rapporti_note: e.target.value })} />
                      </div>
                    </div>
                    {/* Rapporti intestati al cliente finale del cliente (22/12/2026, migr. 261): fattura sempre al cliente */}
                    <div className="grid grid-cols-1 gap-2 rounded-md border border-red-200 bg-red-50/50 p-2">
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-red-900">
                        <input type="checkbox" className="size-4" checked={!!editData?.rapporti_destinatario_terzo}
                          onChange={(e) => setEditData({ ...editData, rapporti_destinatario_terzo: e.target.checked })} />
                        🏷️ Rapporti intestati al cliente finale (chiedere sempre il destinatario)
                      </label>
                      <div>
                        <label className="text-xs text-gray-500">Nota (es. clienti finali abituali)</label>
                        <Input value={editData?.rapporti_destinatario_note || ""} className="h-8 text-sm"
                          onChange={(e) => setEditData({ ...editData, rapporti_destinatario_note: e.target.value })} />
                      </div>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <Button variant="outline" size="sm" onClick={cancelEdit}>
                        <X className="w-4 h-4 mr-1" /> Annulla
                      </Button>
                      <Button size="sm" onClick={saveEdit} disabled={saving}>
                        {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Save className="w-4 h-4 mr-1" />}
                        Salva
                      </Button>
                    </div>
                  </div>
                ) : (
                  // Modalita visualizzazione
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-gray-900">{c.company_name}</p>
                        {c.scansione_rapporti && (
                          <Badge className="bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300 text-xs"
                            title={`PDF firmati a ${c.scansione_rapporti_email || c.email || "—"}${c.scansione_rapporti_note ? " · " + c.scansione_rapporti_note : ""}`}>
                            📄 Vuole la scansione dei rapporti
                          </Badge>
                        )}
                        {c.rapporti_destinatario_terzo && (
                          <Badge className="bg-red-100 text-red-800 border-red-300 text-xs"
                            title={`Rapporti intestati al cliente finale${c.rapporti_destinatario_note ? " · " + c.rapporti_destinatario_note : ""}`}>
                            🏷️ Rapporti al cliente finale
                          </Badge>
                        )}
                        {c.do_not_contact && (
                          <Badge className="bg-red-100 text-red-800 border-red-300 text-xs">
                            <Ban className="w-3 h-3 mr-1" />
                            NON CONTATTARE
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-gray-500">
                        Cod. {c.legacy_code} | P.IVA: {c.vat_number || "N/D"}
                      </p>
                      {c.do_not_contact && c.do_not_contact_reason && (
                        <p className="text-xs text-red-600 mt-0.5">
                          Motivo opt-out: {c.do_not_contact_reason}
                          {c.do_not_contact_at && ` · ${new Date(c.do_not_contact_at).toLocaleDateString("it-IT")}`}
                        </p>
                      )}
                      <div className="flex gap-4 mt-1 text-sm text-gray-600 flex-wrap">
                        {c.address && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {c.address}, {c.zip_code} {c.city}
                          </span>
                        )}
                        {(c.mobile || c.phone1) && (
                          <span className="flex items-center gap-1">
                            <Phone className="w-3.5 h-3.5" />
                            {c.mobile || c.phone1}
                          </span>
                        )}
                        {c.email && (
                          <span className="flex items-center gap-1">
                            <Mail className="w-3.5 h-3.5" />
                            {c.email}
                          </span>
                        )}
                        {!c.email && (
                          <Badge variant="outline" className="text-red-500 border-red-300 text-xs">
                            No email
                          </Badge>
                        )}
                        {!c.mobile && !c.phone1 && (
                          <Badge variant="outline" className="text-orange-500 border-orange-300 text-xs">
                            No telefono
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => startEdit(c)}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <button
                        onClick={async () => {
                          const enable = !c.do_not_contact;
                          const reason = enable
                            ? prompt(`Motivo opt-out per "${c.company_name}":\n(es. "risposta email", "telefonata", "spam complaint")`, "")
                            : null;
                          if (enable && reason === null) return; // user cancelled
                          try {
                            await markCustomerDoNotContact(c.id, enable, reason || "");
                            setCustomers((prev) => prev.map((x) =>
                              x.id === c.id
                                ? {
                                    ...x,
                                    do_not_contact: enable,
                                    do_not_contact_reason: enable ? (reason || "") : null,
                                    do_not_contact_at: enable ? new Date().toISOString() : null,
                                  }
                                : x
                            ));
                            toast.success(enable ? "Cliente marcato NON CONTATTARE" : "Cliente riabilitato ai contatti");
                          } catch (e: unknown) {
                            const err = e as { message?: string };
                            toast.error(err?.message || "Errore aggiornamento blacklist");
                          }
                        }}
                        className={
                          c.do_not_contact
                            ? "text-emerald-500 hover:text-emerald-700 p-1.5 rounded hover:bg-emerald-50 transition-colors"
                            : "text-orange-400 hover:text-orange-600 p-1.5 rounded hover:bg-orange-50 transition-colors"
                        }
                        title={c.do_not_contact ? "Riabilita contatti" : "Marca NON CONTATTARE"}
                      >
                        {c.do_not_contact ? <UserCheck className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                      </button>
                      {admin && <button
                        onClick={async () => {
                          if (!confirm(`Eliminare il cliente "${c.company_name}"?\nQuesta azione non puo essere annullata.`)) return;
                          try {
                            await deleteCustomer(c.id);
                            setCustomers((prev) => prev.filter((x) => x.id !== c.id));
                            toast.success("Cliente eliminato");
                          } catch (e: unknown) {
                            const err = e as { message?: string };
                            toast.error(err?.message || "Errore eliminazione cliente");
                          }
                        }}
                        className="text-red-400 hover:text-red-600 p-1.5 rounded hover:bg-red-50 transition-colors"
                        title="Elimina cliente"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
