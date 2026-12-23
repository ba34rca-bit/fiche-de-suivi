import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Eye,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Search,
  Users,
} from 'lucide-react';
import { getStatusLabel } from '../lib/i18n';
import {
  buildMapsHref,
  buildTelHref,
  buildWhatsAppUrl,
  compareTicketsNewestFirst,
  formatMoney,
} from '../lib/validation';
import type { CurrencyCode, ServiceTicketRecord, UiLang } from '../types';

export interface ClientPrefill {
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  clientAddress: string;
  clientMapUrl?: string;
}

interface ClientsViewProps {
  tickets: ServiceTicketRecord[];
  uiLang: UiLang;
  defaultCurrency: CurrencyCode;
  onViewTicket: (ticket: ServiceTicketRecord) => void;
  onPrintTicket: (ticket: ServiceTicketRecord) => void;
  onAddDeviceForClient: (prefill: ClientPrefill) => void;
  onScheduleForClient?: (prefill: ClientPrefill) => void;
}

interface ClientGroup {
  key: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  clientAddress: string;
  clientMapUrl: string;
  tickets: ServiceTicketRecord[];
  totalBilled: number;
  balanceDue: number;
  lastDate: string;
}

export function ClientsView({
  tickets,
  uiLang,
  defaultCurrency,
  onViewTicket,
  onPrintTicket,
  onAddDeviceForClient,
  onScheduleForClient,
}: ClientsViewProps) {
  const isFr = uiLang === 'fr';
  const [search, setSearch] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const clients = useMemo<ClientGroup[]>(() => {
    const map = new Map<string, ClientGroup>();
    for (const item of tickets) {
      const cleanPhone = (item.clientPhone || '').replace(/[^0-9]/g, '');
      const key = cleanPhone.length >= 6 ? `tel:${cleanPhone}` : `name:${item.clientName.trim().toLowerCase()}`;
      const existing = map.get(key);
      const due = Math.max(0, (item.estimatedCost || 0) - (item.depositPaid || 0));
      if (existing) {
        existing.tickets.push(item);
        existing.totalBilled += item.estimatedCost || 0;
        existing.balanceDue += due;
        if ((item.receivedDate || '') > existing.lastDate) existing.lastDate = item.receivedDate;
        if (!existing.clientAddress && item.clientAddress) existing.clientAddress = item.clientAddress;
        if (!existing.clientMapUrl && item.clientMapUrl) existing.clientMapUrl = item.clientMapUrl;
        if (!existing.clientEmail && item.clientEmail) existing.clientEmail = item.clientEmail;
      } else {
        map.set(key, {
          key,
          clientName: item.clientName,
          clientPhone: item.clientPhone,
          clientEmail: item.clientEmail,
          clientAddress: item.clientAddress,
          clientMapUrl: item.clientMapUrl ?? '',
          tickets: [item],
          totalBilled: item.estimatedCost || 0,
          balanceDue: due,
          lastDate: item.receivedDate || '',
        });
      }
    }
    const list = Array.from(map.values());
    for (const c of list) {
      c.tickets.sort(compareTicketsNewestFirst);
    }
    return list.sort((a, b) => {
      const dateCmp = b.lastDate.localeCompare(a.lastDate);
      if (dateCmp !== 0) return dateCmp;
      return a.clientName.localeCompare(b.clientName);
    });
  }, [tickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      [c.clientName, c.clientPhone, c.clientAddress, ...c.tickets.map((t) => t.ticketNumber)]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [clients, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isFr ? 'Clients & Parcs installés' : 'ملفات الزبائن والمواقع'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isFr
              ? `${clients.length} client(s) regroupés automatiquement depuis vos fiches — ajoutez un nouvel appareil sans ressaisir ses coordonnées.`
              : `${clients.length} زبون مجمّعين تلقائياً — أضف جهازاً جديداً لنفس الموقع دون إعادة إدخال البيانات.`}
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isFr ? 'Chercher client, tél., ville...' : 'بحث عن زبون، هاتف، مدينة...'}
            className="w-full ps-9 pe-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
          <Users className="w-6 h-6 text-slate-400" />
          {isFr ? 'Aucun client trouvé.' : 'لا يوجد زبائن مطابقون للبحث.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((client) => {
            const expanded = expandedKey === client.key;
            const mapsHref = buildMapsHref(client.clientMapUrl, client.clientAddress);
            return (
              <div key={client.key} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedKey(expanded ? null : client.key)}
                    className="flex-1 min-w-[200px] text-start flex items-center gap-3"
                  >
                    <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center shrink-0">
                      {client.clientName.slice(0, 1).toUpperCase() || '?'}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate flex items-center gap-2">
                        <span>{client.clientName}</span>
                        <span className="text-[11px] font-mono font-semibold text-blue-700 tabular-nums">
                          {client.tickets.length} {isFr ? 'appareil(s)' : 'جهاز'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 mt-0.5">
                        {client.clientPhone && (
                          <span dir="ltr" className="font-mono tabular-nums">
                            {client.clientPhone}
                          </span>
                        )}
                        {client.clientAddress && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{client.clientAddress}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {client.balanceDue > 0 && (
                      <span dir="ltr" className="text-xs font-mono font-bold text-blue-700 tabular-nums me-1">
                        {formatMoney(client.balanceDue, defaultCurrency)}
                      </span>
                    )}
                    {client.clientPhone && (
                      <>
                        <a
                          href={buildTelHref(client.clientPhone) || undefined}
                          className="p-2 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                          aria-label="Call"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={buildWhatsAppUrl(
                            client.clientPhone,
                            isFr
                              ? `Bonjour ${client.clientName}, concernant vos équipements (${client.tickets.length}) :`
                              : `مرحباً ${client.clientName}، بخصوص أجهزتكم (${client.tickets.length}):`,
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 text-emerald-700 border border-emerald-200 bg-emerald-50 rounded-lg hover:bg-emerald-100"
                          aria-label="WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      </>
                    )}
                    {mapsHref && (
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 text-blue-700 border border-blue-200 bg-blue-50 rounded-lg hover:bg-blue-100"
                        title="Google Maps"
                        aria-label="Google Maps"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {onScheduleForClient && (
                      <button
                        type="button"
                        onClick={() =>
                          onScheduleForClient({
                            clientName: client.clientName,
                            clientPhone: client.clientPhone,
                            clientEmail: client.clientEmail,
                            clientAddress: client.clientAddress,
                            clientMapUrl: client.clientMapUrl,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        {isFr ? 'RDV' : 'موعد'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onAddDeviceForClient({
                          clientName: client.clientName,
                          clientPhone: client.clientPhone,
                          clientEmail: client.clientEmail,
                          clientAddress: client.clientAddress,
                          clientMapUrl: client.clientMapUrl,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {isFr ? 'Appareil' : 'إضافة جهاز'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedKey(expanded ? null : client.key)}
                      className="p-2 text-slate-500 hover:text-slate-900 rounded-lg"
                      aria-label="Toggle"
                    >
                      {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-slate-200 bg-slate-50 divide-y divide-slate-200">
                    {client.tickets.map((ticket) => (
                      <div key={ticket.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span dir="ltr" className="font-mono font-bold text-blue-700 me-2 tabular-nums">
                            {ticket.ticketNumber}
                          </span>
                          <span className="font-semibold text-slate-900">
                            {[ticket.deviceType, ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          <span className="text-slate-500 ms-2">
                            {getStatusLabel(ticket.status, uiLang)} · {ticket.receivedDate}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPrintTicket(ticket)}
                            className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-100"
                            aria-label="Print"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onViewTicket(ticket)}
                            className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-100"
                            aria-label="View"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
