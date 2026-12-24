import type { ServiceTicketRecord } from '../types';
import { stripPriceSplitTagFromNotes } from './validation';

function escapeCsvCell(value: string | number): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function exportTicketsToCsv(tickets: ServiceTicketRecord[], filename: string): void {
  const sorted = [...tickets].sort((a, b) => a.ticketNumber.localeCompare(b.ticketNumber));

  const headers = [
    'N° Fiche',
    'Statut',
    'Priorité',
    'Client',
    'Téléphone',
    'Email',
    'Adresse',
    'Catégorie',
    'Type d’appareil',
    'Marque',
    'Modèle',
    'Puissance',
    'Fluide frigorigène',
    'N° Série',
    'Accessoires',
    'Intervention demandée',
    'Constat / Diagnostic',
    'Travaux réalisés',
    'Technicien',
    'Date réception',
    'Date prévue',
    'Prochain entretien',
    'Garantie (jours)',
    'Total',
    'Avance',
    'Reste à payer',
    'Devise',
    'Notes',
  ];

  const rows = sorted.map((ticket) => {
    const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
    return [
      ticket.ticketNumber,
      ticket.status,
      ticket.priority,
      ticket.clientName,
      ticket.clientPhone,
      ticket.clientEmail,
      ticket.clientAddress,
      ticket.equipmentCategory,
      ticket.deviceType,
      ticket.deviceBrand,
      ticket.deviceModel,
      ticket.capacity,
      ticket.refrigerantGas,
      ticket.serialNumber,
      ticket.accessories.join(' | '),
      ticket.reportedIssue,
      ticket.constat ?? '',
      ticket.servicePerformed,
      ticket.technicianName,
      ticket.receivedDate,
      ticket.dueDate,
      ticket.nextMaintenanceDate,
      ticket.warrantyDays,
      ticket.estimatedCost,
      ticket.depositPaid,
      balance,
      ticket.currency,
      stripPriceSplitTagFromNotes(ticket.notes),
    ].map(escapeCsvCell);
  });

  const csvContent =
    '\uFEFF' + [headers.map(escapeCsvCell).join(';'), ...rows.map((r) => r.join(';'))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
